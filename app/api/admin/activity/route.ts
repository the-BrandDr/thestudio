import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function getDb() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function safeFetch(supabase: any, table: string, limit = 300) {
  try {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch (_) {
    return [];
  }
}

export async function GET() {
  try {
    const supabase = getDb();

    const [
      explicitLogs,
      studioProjects,
      clientInvoices,
      paymentReceipts,
      vouchers,
      payrollRuns,
      quotes,
      leaves,
      caseStudies,
      portfolio,
    ] = await Promise.all([
      safeFetch(supabase, "staff_activity_logs", 400),
      safeFetch(supabase, "studio_projects", 300),
      safeFetch(supabase, "client_invoices", 300),
      safeFetch(supabase, "payment_receipts", 300),
      safeFetch(supabase, "expense_vouchers", 300),
      safeFetch(supabase, "payroll_runs", 300),
      safeFetch(supabase, "client_quotes", 200),
      safeFetch(supabase, "leave_requests", 200),
      safeFetch(supabase, "case_studies", 200),
      safeFetch(supabase, "portfolio_projects", 200),
    ]);

    const unifiedFeed: any[] = [];
    const seenIds = new Set<string>();

    const pushItem = (item: any) => {
      if (!item || !item.id) return;
      const key = String(item.id);
      if (seenIds.has(key)) return;
      seenIds.add(key);
      unifiedFeed.push(item);
    };

    // 1. Explicit activity log rows
    for (const row of explicitLogs) {
      pushItem({
        id: `log-${row.id}`,
        staff_name: row.staff_name || row.actor_name || row.user_name || "Studio Staff",
        staff_code: row.staff_code || row.staff_id || "LS-STAFF",
        department: row.department || "Operations",
        action_type: row.action_type || row.action || "PORTAL_ACTION",
        module: row.module || row.category || "Workspace",
        description: row.description || row.details || row.title || "Performed portal activity",
        reference_code: row.reference_code || row.ref_code || "",
        created_at: row.created_at || new Date().toISOString(),
      });
    }

    // 2. Recorded Projects & Sales (canonical studio_projects)
    for (const p of studioProjects) {
      const code = p.project_code || "";
      const leadRaw = String(p.lead_staff || "Finance Desk");
      const codeMatch = leadRaw.match(/\(([^)]+)\)/);
      pushItem({
        id: `sale-${p.id || code}`,
        staff_name: leadRaw.replace(/\s*\([^)]+\)/, "").trim() || "Finance Desk",
        staff_code: codeMatch ? codeMatch[1] : "LS-FIN",
        department: "Projects & Sales",
        action_type: "RECORDED_SALE",
        module: "Projects & Sales",
        description: `Recorded project "${p.project_name || p.project_title || "Studio Project"}" (${p.service_category || "Studio Service"}) for ${p.client_company || p.client_name || "Client"} — Value: ₦${Number(p.contract_value || 0).toLocaleString()}, Paid: ₦${Number(p.amount_paid || 0).toLocaleString()}`,
        reference_code: code,
        created_at: p.created_at || new Date().toISOString(),
      });
    }

    // 3. Generated Invoices (canonical client_invoices)
    for (const inv of clientInvoices) {
      const code = inv.invoice_no || "";
      pushItem({
        id: `inv-${inv.id || code}`,
        staff_name: inv.issued_by || inv.created_by || "Billing Desk",
        staff_code: inv.staff_code || "LS-BIL",
        department: "Finance, Accounting & Treasury",
        action_type: "GENERATED_INVOICE",
        module: "Billing",
        description: `Generated invoice ${code} for ${inv.client_company || inv.client_name || "Client"} — Total: ₦${Number(inv.total_amount || 0).toLocaleString()} (${String(inv.status || "unpaid").toUpperCase()})`,
        reference_code: code,
        created_at: inv.created_at || new Date().toISOString(),
      });
    }

    // 4. Issued Receipts (canonical payment_receipts)
    for (const r of paymentReceipts) {
      const code = r.receipt_no || "";
      const issuerRaw = String(r.issued_by || "Treasury Desk");
      const codeMatch = issuerRaw.match(/\(([^)]+)\)/);
      pushItem({
        id: `rct-${r.id || code}`,
        staff_name: issuerRaw.replace(/\s*\([^)]+\)/, "").trim() || "Treasury Desk",
        staff_code: codeMatch ? codeMatch[1] : "LS-FIN",
        department: "Finance, Accounting & Treasury",
        action_type: "ISSUED_RECEIPT",
        module: "Receipts",
        description: `Issued receipt ${code} to ${r.client_company || r.client_name || "Client"} for "${r.project_title || "Project"}" — Received: ₦${Number(r.amount_received || 0).toLocaleString()}`,
        reference_code: code,
        created_at: r.created_at || new Date().toISOString(),
      });
    }

    // 5. Payroll Runs (canonical payroll_runs)
    for (const pr of payrollRuns) {
      const statusStr = String(pr.status || "pending").toUpperCase();
      pushItem({
        id: `pay-${pr.id}`,
        staff_name: pr.staff_name || "Staff Member",
        staff_code: pr.staff_code || "LS-STAFF",
        department: pr.department || "Finance, Accounting & Treasury",
        action_type: `PAYROLL_${statusStr}`,
        module: "Payroll",
        description: `Payroll (${pr.pay_period || "Period"}) for ${pr.staff_name || "Staff"} — Net Pay: ₦${Number(pr.net_pay || 0).toLocaleString()} (${statusStr})`,
        reference_code: pr.pay_period || "",
        created_at: pr.created_at || new Date().toISOString(),
      });
    }

    // 6. Client Commercial Quotes
    for (const q of quotes) {
      const code = q.quote_no || q.quote_code || "";
      pushItem({
        id: `quo-${q.id || code}`,
        staff_name: q.prepared_by || q.staff_name || "Client Relations Desk",
        staff_code: q.staff_code || "LS-CRM",
        department: "Client Services & Growth",
        action_type: "GENERATED_QUOTE",
        module: "Quotes",
        description: `Generated commercial quote ${code} for ${q.client_name || q.organization || "Client"} (₦${Number(q.total_amount || q.amount || 0).toLocaleString()})`,
        reference_code: code,
        created_at: q.created_at || new Date().toISOString(),
      });
    }

    // 7. Expense Vouchers & Direct Expenses
    for (const v of vouchers) {
      const code = v.voucher_no || v.voucher_code || "";
      const isDirect = String(v.staff_code || "") === "FIN-DIRECT" || String(code).startsWith("LV-EXP");
      pushItem({
        id: `vch-${v.id || code}`,
        staff_name: String(v.staff_name || "Staff Member").replace(/^\[DIRECT\]\s*/, ""),
        staff_code: v.staff_code === "FIN-DIRECT" ? "LS-FIN" : v.staff_code || "LS-STAFF",
        department: v.department || (isDirect ? "Finance, Accounting & Treasury" : "Operations"),
        action_type: isDirect ? "RECORDED_EXPENSE" : `VOUCHER_${String(v.status || "SUBMITTED").toUpperCase()}`,
        module: "Expenses & Vouchers",
        description: isDirect
          ? `Recorded direct expense "${v.title}" (₦${Number(v.amount || 0).toLocaleString()}) under ${v.category}`
          : `Expense voucher "${v.title}" (₦${Number(v.amount || 0).toLocaleString()}) — Status: ${String(v.status || "pending").toUpperCase()}`,
        reference_code: code,
        created_at: v.created_at || new Date().toISOString(),
      });
    }

    // 8. Staff Leave Requests
    for (const lv of leaves) {
      pushItem({
        id: `leave-${lv.id}`,
        staff_name: lv.staff_name || "Staff Member",
        staff_code: lv.staff_code || "LS-STAFF",
        department: lv.department || "Human Resources & People Operations",
        action_type: `LEAVE_${String(lv.status || "REQUESTED").toUpperCase()}`,
        module: "HR Desk",
        description: `${lv.leave_type || "Leave"} request (${lv.start_date || ""} to ${lv.end_date || ""}) — Status: ${String(lv.status || "pending").toUpperCase()}`,
        reference_code: "",
        created_at: lv.created_at || new Date().toISOString(),
      });
    }

    // 9. Portfolio / Case Studies Published
    for (const pf of [...caseStudies, ...portfolio]) {
      pushItem({
        id: `port-${pf.id}`,
        staff_name: pf.created_by || "Brand & Media Team",
        staff_code: "LS-CMS",
        department: "Design & Creative",
        action_type: "PUBLISHED_PORTFOLIO",
        module: "Portfolio",
        description: `Published case study "${pf.title || "Project"}" (${pf.category || "Branding"})`,
        reference_code: pf.slug || "",
        created_at: pf.created_at || new Date().toISOString(),
      });
    }

    unifiedFeed.sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );

    return NextResponse.json({ data: unifiedFeed });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to load activity", data: [] }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const supabase = getDb();

    let payload: Record<string, any> = {
      staff_name: body.staff_name || "Studio Staff",
      staff_code: body.staff_code || "LS-STAFF",
      department: body.department || "Operations",
      action_type: body.action_type || body.action || "PORTAL_ACTION",
      module: body.module || "Workspace",
      description: body.description || body.details || "",
      reference_code: body.reference_code || "",
    };

    for (let attempt = 0; attempt < 5; attempt++) {
      const { data, error } = await supabase
        .from("staff_activity_logs")
        .insert(payload)
        .select("*")
        .single();
      if (!error && data) return NextResponse.json({ data });
      const msg = String(error?.message || "");
      const colMatch =
        msg.match(/Could not find the '([^']+)' column/i) ||
        msg.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
      if (colMatch && colMatch[1] && colMatch[1] in payload) {
        delete payload[colMatch[1]];
        continue;
      }
      break;
    }

    return NextResponse.json({
      data: { id: `local-${Date.now()}`, ...payload, created_at: new Date().toISOString() },
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to log activity" }, { status: 500 });
  }
}
