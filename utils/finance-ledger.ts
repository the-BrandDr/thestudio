export type FinancePeriodKey =
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "6_months"
  | "this_year"
  | "prev_year"
  | "all"
  | "custom";

export interface UnifiedLedgerEntry {
  id: string;
  isFromInvoice?: boolean;
  isFromReceipt?: boolean;
  project_code: string;
  project_name: string;
  client_name: string;
  client_company: string;
  client_email: string;
  service_category: string;
  sale_type: string;
  contract_value: number;
  amount_paid: number;
  status: string;
  created_at?: string;
  raw?: any;
}

function toNum(v: any): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = Number(v.replace(/[^0-9.-]+/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

/**
 * Single Source of Truth for zero-duplication revenue & pipeline merging
 * across studio_projects, client_invoices, and standalone payment_receipts.
 */
export function buildUnifiedLedgerEntries(
  projects: any[] = [],
  invoices: any[] = [],
  receipts: any[] = []
): UnifiedLedgerEntry[] {
  const list: UnifiedLedgerEntry[] = (projects || []).map((p) => {
    const contractVal = toNum(p.contract_value ?? p.total_amount ?? p.amount);
    const paidAmt = toNum(p.amount_paid ?? p.paid_amount ?? (String(p.status || "").toLowerCase() === "paid" ? contractVal : 0));
    return {
      ...p,
      id: String(p.id || p.project_code || Math.random()),
      project_code: String(p.project_code || p.code || ""),
      project_name: String(p.project_name || p.project_title || p.title || ""),
      client_name: String(p.client_name || ""),
      client_company: String(p.client_company || p.organization || ""),
      client_email: String(p.client_email || ""),
      service_category: String(p.service_category || "Studio Project"),
      sale_type: String(p.sale_type || "Project"),
      contract_value: contractVal,
      amount_paid: paidAmt,
      status: String(p.status || "ongoing"),
      created_at: p.created_at || p.issue_date || p.date,
    };
  });

  const existingCodes = new Set(
    list.map((p) => String(p.project_code || "").trim().toUpperCase()).filter(Boolean)
  );
  const existingIds = new Set(list.map((p) => String(p.id || "").trim()).filter(Boolean));

  (invoices || []).forEach((inv) => {
    const invProjectId = inv.project_id ? String(inv.project_id).trim() : "";
    const invCode = String(inv.invoice_no || "").trim().toUpperCase();

    if ((!invProjectId || !existingIds.has(invProjectId)) && (!invCode || !existingCodes.has(invCode))) {
      const totalAmt = toNum(inv.total_amount ?? inv.amount);
      const paidAmt = toNum(
        inv.amount_paid !== undefined && inv.amount_paid !== null
          ? inv.amount_paid
          : String(inv.status || "").toLowerCase() === "paid"
          ? totalAmt
          : 0
      );
      if (invCode) existingCodes.add(invCode);
      if (inv.id) existingIds.add(String(inv.id));

      list.push({
        id: String(inv.id || invCode),
        isFromInvoice: true,
        project_code: String(inv.invoice_no || ""),
        project_name: String(inv.project_title || ""),
        client_name: String(inv.client_name || ""),
        client_company: String(inv.client_company || inv.organization || ""),
        client_email: String(inv.client_email || ""),
        service_category: "Invoiced Project",
        sale_type: "Invoice",
        contract_value: totalAmt,
        amount_paid: paidAmt,
        status: paidAmt >= totalAmt && totalAmt > 0 ? "completed" : paidAmt > 0 ? "in_progress" : "lead",
        created_at: inv.created_at || inv.issue_date,
        raw: inv,
      });
    }
  });

  // Include standalone manual receipts (no project_id and no invoice_id)
  (receipts || []).forEach((rct) => {
    const rctCode = String(rct.receipt_no || "").trim().toUpperCase();
    if (!rct.project_id && !rct.invoice_id && (!rctCode || !existingCodes.has(rctCode))) {
      if (rctCode) existingCodes.add(rctCode);
      const received = toNum(rct.amount_received ?? rct.amount_paid ?? rct.amount);
      const contractVal = toNum(rct.total_contract_amount) || received;
      list.push({
        id: String(rct.id || rctCode),
        isFromReceipt: true,
        project_code: String(rct.receipt_no || ""),
        project_name: String(rct.project_title || ""),
        client_name: String(rct.client_name || ""),
        client_company: String(rct.client_company || ""),
        client_email: String(rct.client_email || ""),
        service_category: "Direct Receipt",
        sale_type: "Manual Receipt",
        contract_value: contractVal,
        amount_paid: received,
        status: toNum(rct.balance_remaining) <= 0 ? "completed" : "in_progress",
        created_at: rct.created_at || rct.issue_date,
        raw: rct,
      });
    }
  });

  return list;
}

export function computeLedgerTotals(entries: UnifiedLedgerEntry[]) {
  const totalInflow = entries.reduce((sum, p) => sum + toNum(p.amount_paid), 0);
  const salesPipelineTotal = entries.reduce((sum, p) => sum + toNum(p.contract_value), 0);
  const unpaidBalance = Math.max(0, salesPipelineTotal - totalInflow);
  return { totalInflow, salesPipelineTotal, unpaidBalance };
}

export function matchesFinancePeriod(
  rawDate: any,
  period: FinancePeriodKey,
  customStart?: string,
  customEnd?: string
): boolean {
  if (period === "all") return true;
  if (!rawDate) return false;
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return false;

  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();

  if (period === "this_month") {
    return d.getFullYear() === y && d.getMonth() === m;
  }
  if (period === "last_month") {
    const lm = new Date(y, m - 1, 1);
    return d.getFullYear() === lm.getFullYear() && d.getMonth() === lm.getMonth();
  }
  if (period === "this_quarter") {
    const qStart = Math.floor(m / 3) * 3;
    return d.getFullYear() === y && d.getMonth() >= qStart && d.getMonth() <= qStart + 2;
  }
  if (period === "6_months") {
    const cutoff = new Date(y, m - 5, 1);
    return d >= cutoff && d <= new Date(y, m + 1, 0, 23, 59, 59);
  }
  if (period === "this_year") {
    return d.getFullYear() === y;
  }
  if (period === "prev_year") {
    return d.getFullYear() === y - 1;
  }
  if (period === "custom") {
    if (customStart) {
      const s = new Date(customStart);
      s.setHours(0, 0, 0, 0);
      if (d < s) return false;
    }
    if (customEnd) {
      const e = new Date(customEnd);
      e.setHours(23, 59, 59, 999);
      if (d > e) return false;
    }
    return true;
  }
  return true;
}
