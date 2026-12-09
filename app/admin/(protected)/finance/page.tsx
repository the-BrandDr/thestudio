"use client";

import { AdminPagination } from "@/components/admin/admin-pagination";
import {
  VoucherSummaryAndFilterBar,
  FinanceVouchersApprovalPanel,
  VoucherRowActionsMenu,
  VoucherLevelActionButtons,
  VoucherActionModals,
  filterVouchersList,
  cleanVoucherNotes,
} from "@/components/admin/voucher-suite-enhancements";
import { resolveAuthenticatedStaff, isExecutiveDirector, STUDIO_SERVICE_CATEGORIES, VOUCHER_CATEGORIES, getVoucherStageMeta } from "@/utils/resolve-current-staff";
import * as React from "react";
import { createClient } from "@/utils/supabase/client";
import { triggerPushNotification } from "@/utils/push-notifications";
import TaxComplianceSuite from "@/components/admin/tax-compliance-suite";
import OfficialDocumentModal from "@/components/admin/official-document-modal";
import { 
  Landmark, Briefcase, FileSpreadsheet, Users, ShieldAlert, Plus, Trash2, 
  ArrowUpRight, ArrowDownRight, Calculator, RefreshCw, Printer, Receipt, Link2, FileCheck
, TrendingDown } from "lucide-react";

const STUDIO_SERVICES = [
  "Brand Strategy & Positioning",
  "Visual Identity & Logo Systems",
  "Event Branding & Experiential",
  "Out-of-Home (OOH) & Advertising",
  "Digital Product & UI/UX Design",
  "Web & Software Engineering",
  "Motion Graphics & Video Production",
  "Print Media & Packaging",
  "Design Training & Consultancy",
];

function computePayeWithRelief(monthlyGross: number, monthlyRelief: number = 0): { paye: number; net: number } {
  if (monthlyGross <= 0) return { paye: 0, net: 0 };
  const taxableMonthly = Math.max(0, monthlyGross - monthlyRelief);
  const annualTaxable = taxableMonthly * 12;

  let annualTax = 0;
  let rem = annualTaxable;

  const b1 = Math.min(rem, 800000);
  rem -= b1;
  if (rem > 0) { const b2 = Math.min(rem, 2200000); annualTax += b2 * 0.15; rem -= b2; }
  if (rem > 0) { const b3 = Math.min(rem, 9000000); annualTax += b3 * 0.18; rem -= b3; }
  if (rem > 0) { const b4 = Math.min(rem, 13000000); annualTax += b4 * 0.21; rem -= b4; }
  if (rem > 0) { const b5 = Math.min(rem, 25000000); annualTax += b5 * 0.23; rem -= b5; }
  if (rem > 0) { annualTax += rem * 0.25; }

  const paye = Math.round(annualTax / 12);
  const net = Math.max(0, monthlyGross - paye);
  return { paye, net };
}

export default function EnterpriseFinanceSuite() {
  const [expCategoryFilter, setExpCategoryFilter] = React.useState<string>("All");
  const scopedMode = false;
  const supabase = createClient();
  const [execViewOnly, setExecViewOnly] = React.useState(false);
  React.useEffect(() => {
    supabase.auth.getUser().then(async ({ data }) => {
      const email = data?.user?.email?.toLowerCase();
      if (!email || email === "hipheholluhayegboyin@gmail.com") return;
      const { data: prof } = await supabase.from("staff_profiles").select("*").eq("email", email).maybeSingle();
      if (prof) {
        const perms: string[] = prof.permissions || [prof.role];
        const hasFinanceWrite =
          prof.staff_id === "LS-01" ||
          prof.role === "super_admin" ||
          prof.role === "finance" ||
          perms.includes("super_admin") ||
          perms.includes("chief_strategist") ||
          perms.includes("head_of_finance") ||
          perms.includes("finance");
        if (!hasFinanceWrite) setExecViewOnly(true);
      }
    });
  }, [supabase]);
  const [activeTab, setActiveTab] = React.useState<any>("overview");

  // Pagination states for Finance lists
  const [projectsPage, setProjectsPage] = React.useState(1);
  const [invoicesPage, setInvoicesPage] = React.useState(1);
  const [receiptsPage, setReceiptsPage] = React.useState(1);
  const [expensesPage, setExpensesPage] = React.useState(1);
  const [voucherFilters, setVoucherFilters] = React.useState({
    category: "ALL",
    status: "ALL",
    startDate: "",
    endDate: "",
    search: "",
  });
  const [activeVoucherModal, setActiveVoucherModal] = React.useState<any | null>(null);
  const [voucherModalMode, setVoucherModalMode] = React.useState<"comments" | "edit" | null>(null);
  const [payrollPage, setPayrollPage] = React.useState(1);
  const [newProjectStatus, setNewProjectStatus] = React.useState<"ongoing" | "pending" | "completed">("ongoing");

  // Support ?tab=expenses deep link
  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const t = params.get("tab");
      if (t && ["overview", "projects", "billing", "receipts", "expenses", "vouchers", "payroll", "tax"].includes(t)) {
        setActiveTab(t as any);
      }
      const handleDeepLink = (ev: Event) => {
        const href = (ev as CustomEvent)?.detail?.href || "";
        if (href.includes("tab=vouchers")) setActiveTab("vouchers" as any);
        else if (href.includes("tab=expenses")) setActiveTab("expenses" as any);
      };
      window.addEventListener("lavie:deep-link", handleDeepLink);
      return () => window.removeEventListener("lavie:deep-link", handleDeepLink);
    }
  }, []);

        const [projectStatusOverrides, setProjectStatusOverrides] = React.useState<Record<string, string>>(() => {
    if (typeof window !== "undefined") {
      try {
        return JSON.parse(window.localStorage.getItem("lavie_project_status_overrides") || "{}");
      } catch (_) {}
    }
    return {};
  });

  const handleUpdateProjectStatus = async (rowItem: any, nextStatus: "ongoing" | "pending" | "completed") => {
    const supabaseClient = createClient();
    const targetId = String(rowItem?.id || "");
    const targetCode = String(rowItem?.project_code || rowItem?.code || rowItem?.invoice_no || "");
    const overrideKey = targetId || targetCode;

    if (overrideKey) {
      setProjectStatusOverrides((prev) => {
        const next = { ...prev, [overrideKey]: nextStatus };
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem("lavie_project_status_overrides", JSON.stringify(next));
          } catch (_) {}
        }
        return next;
      });
    }

    // Update all possible state hooks in finance/page.tsx
    const updater = (prev: any[]) =>
      (prev || []).map((x: any) =>
        String(x.id || "") === targetId ||
        (targetCode && String(x.project_code || x.code || x.invoice_no || "") === targetCode)
          ? { ...x, status: nextStatus, project_status: nextStatus }
          : x
      );

    try {
      setProjectsSales(updater);
      
      setProjects(updater);
      
      
    } catch (_) {}

    // Persist to Supabase across all project/sales tables
    const tablesToUpdate = ["finance_projects", "projects", "sales_records", "client_projects", "client_invoices", "invoices"];
    for (const tbl of tablesToUpdate) {
      try {
        if (targetId && !targetId.startsWith("inv-")) {
          await supabaseClient.from(tbl).update({ status: nextStatus }).eq("id", targetId);
        }
      } catch (_) {}
    }
  };


  // Accountable Service Category Dropdown + Custom Entry states
  const [projectServiceCategory, setProjectServiceCategory] = React.useState<string>(STUDIO_SERVICE_CATEGORIES[0]);
  const [projectCustomService, setProjectCustomService] = React.useState<string>("");
  const [projectServiceFilter, setProjectServiceFilter] = React.useState<string>("All Services");

  const [invoiceServiceCategory, setInvoiceServiceCategory] = React.useState<string>(STUDIO_SERVICE_CATEGORIES[0]);
  const [invoiceCustomService, setInvoiceCustomService] = React.useState<string>("");

  const [receiptServiceCategory, setReceiptServiceCategory] = React.useState<string>(STUDIO_SERVICE_CATEGORIES[0]);
  const [receiptCustomService, setReceiptCustomService] = React.useState<string>("");

  // Direct Studio Expense Recording (Aside from Staff Vouchers)
  const [directExpenseForm, setDirectExpenseForm] = React.useState({
    title: "",
    vendor_name: "",
    category: "Marketing & Advertising",
    custom_category: "",
    amount: "",
    payment_method: "Bank Transfer",
    expense_date: new Date().toISOString().slice(0, 10),
    project_ref: "",
    notes: "",
  });
  const [expenseFilterCategory, setExpenseFilterCategory] = React.useState("All Categories");
  const [expenseNotice, setExpenseNotice] = React.useState("");

      const handleDisburseVoucherInFinance = async (
    voucher: any,
    action: "approve_ops" | "approve_fin" | "approve_exec" | "disbursed" | "pending"
  ) => {
    try {
      let updates: Record<string, any> = {};
      if (action === "approve_ops") updates = { ops_status: "approved" };
      else if (action === "approve_fin") updates = { finance_status: "approved" };
      else if (action === "approve_exec") updates = { strategist_status: "approved" };
      else if (action === "disbursed") {
        const allApproved =
          String(voucher.ops_status || "").toLowerCase() === "approved" &&
          String(voucher.finance_status || "").toLowerCase() === "approved" &&
          String(voucher.strategist_status || "").toLowerCase() === "approved";
        if (!allApproved) return;
        updates = { status: "disbursed" };
      } else if (action === "pending") {
        updates = {
          ops_status: "pending",
          finance_status: "pending",
          strategist_status: "pending",
          status: "pending",
        };
      }

      const nextOps = updates.ops_status || voucher.ops_status || "pending";
      const nextFin = updates.finance_status || voucher.finance_status || "pending";
      const nextExec = updates.strategist_status || voucher.strategist_status || "pending";
      if (action !== "disbursed" && action !== "pending") {
        updates.status =
          nextOps === "approved" && nextFin === "approved" && nextExec === "approved"
            ? "approved"
            : "pending";
      }

      const res = await fetch("/api/admin/vouchers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: voucher.id, ...updates }),
      });
      const json = await res.json();
      if (res.ok && json.data && typeof setVouchers === "function") {
        setVouchers((prev: any[]) => prev.map((v: any) => (v.id === voucher.id ? json.data : v)));
      }
    } catch (_) {}
  };

  // Sync vouchers from /api/admin/vouchers on mount so Direct Expenses & Staff Vouchers are always loaded
  React.useEffect(() => {
    fetch("/api/admin/vouchers", { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (json?.data && Array.isArray(json.data) && typeof setVouchers === "function") {
          setVouchers((prev: any[]) => {
            const map = new Map<string, any>();
            for (const row of [...json.data, ...(prev || [])]) {
              if (row && row.id && !map.has(String(row.id))) map.set(String(row.id), row);
            }
            return Array.from(map.values());
          });
        }
      })
      .catch(() => {});
  }, [activeTab]);


    const handleRecordDirectExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!directExpenseForm.title || !directExpenseForm.amount) return;
    setSaving(true);
    setExpenseNotice("");
    const finalCategory =
      directExpenseForm.category === "__custom__"
        ? directExpenseForm.custom_category.trim() || "General Expense"
        : directExpenseForm.category;
    const expNo = `LV-EXP-${Date.now().toString().slice(-5)}`;

    const payload = {
      voucher_no: expNo,
      staff_id: currentUser?.id || null,
      staff_name: directExpenseForm.vendor_name
        ? `[DIRECT] ${directExpenseForm.vendor_name}`
        : "[DIRECT] Finance Desk",
      staff_code: "FIN-DIRECT",
      department: "Finance, Accounting & Treasury",
      title: directExpenseForm.title,
      project_ref: directExpenseForm.project_ref || null,
      category: finalCategory,
      payment_method: directExpenseForm.payment_method,
      description:
        directExpenseForm.notes ||
        `Direct studio expense paid to ${directExpenseForm.vendor_name || "Vendor"}`,
      amount: Number(directExpenseForm.amount || 0),
      status: "disbursed",
      ops_status: "approved",
      finance_status: "approved",
      strategist_status: "approved",
      expense_date: directExpenseForm.expense_date || new Date().toISOString().slice(0, 10),
      created_at: directExpenseForm.expense_date
        ? new Date(directExpenseForm.expense_date).toISOString()
        : new Date().toISOString(),
    };

    try {
      const res = await fetch("/api/admin/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();

      if (!res.ok || json.error) {
        setExpenseNotice(`❌ Failed to record expense: ${json.error || "Database error"}`);
        setSaving(false);
        return;
      }

      if (json.data && typeof setVouchers === "function") {
        setVouchers((prev: any[]) => [json.data, ...prev]);
      }

      setExpenseNotice(`✅ Direct Expense (${expNo}) saved to database!`);
      setDirectExpenseForm({
        title: "",
        vendor_name: "",
        category: "Marketing & Advertising",
        custom_category: "",
        amount: "",
        payment_method: "Bank Transfer",
        expense_date: new Date().toISOString().slice(0, 10),
        project_ref: "",
        notes: "",
      });
      setTimeout(() => setExpenseNotice(""), 5000);
    } catch (err: any) {
      setExpenseNotice(`❌ Network error: ${err?.message || "Failed to reach server"}`);
    } finally {
      setSaving(false);
    }
  };


  const [isExecDirector, setIsExecDirector] = React.useState<boolean>(true);

  React.useEffect(() => {
    async function checkExecClearance() {
      const supabaseClient = createClient();
      const { data: authData } = await supabaseClient.auth.getUser();
      const { data: staffRows } = await supabaseClient.from("staff_profiles").select("*");
      const resolved = resolveAuthenticatedStaff(authData?.user, staffRows || []);
      const execAllowed = isExecutiveDirector(resolved);
      setIsExecDirector(execAllowed);
      if (!execAllowed) {
        setActiveTab((prev: string) => (prev === "overview" ? "projects" : prev));
      }
    }
    checkExecClearance();
  }, []);
  const [projectFilter, setProjectFilter] = React.useState<"all" | "ongoing" | "pending" | "completed">("all");
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState("");

  const [currentUser, setCurrentUser] = React.useState<any>(null);
  const [projectsSales, setProjectsSales] = React.useState<any[]>([]);
  const [invoices, setInvoices] = React.useState<any[]>([]);
  const [receipts, setReceipts] = React.useState<any[]>([]);
  const [vouchers, setVouchers] = React.useState<any[]>([]);
  const [payrollList, setPayrollList] = React.useState<any[]>([]);
  const [taxList, setTaxList] = React.useState<any[]>([]);
  const [reliefList, setReliefList] = React.useState<any[]>([]);
  const [staffList, setStaffList] = React.useState<any[]>([]);

  const [printDoc, setPrintDoc] = React.useState<{ type: "invoice" | "receipt" | "payslip"; data: any } | null>(null);

  const [receiptModal, setReceiptModal] = React.useState<{
    sourceType: "invoice" | "sale";
    record: any;
    amountToReceive: number;
    paymentMethod: string;
  } | null>(null);

  // Manual Receipt Form (From Receipts Panel)
  const [manualRct, setManualRct] = React.useState({
    linked_invoice_id: "",
    client_name: "",
    client_company: "",
    client_email: "",
    through_person: "",
    project_title: "",
    total_contract_amount: "",
    amount_received: "",
    payment_method: "Bank Transfer",
  });

  const [saleForm, setSaleForm] = React.useState({
    project_name: "",
    client_name: "",
    client_company: "",
    client_email: "",
    service_category: STUDIO_SERVICES[0],
    sale_type: "Project Contract",
    contract_value: "",
    amount_paid: "",
    vat_applicable: true,
    delivery_date: "",
    status: "in_progress",
  });

  const [editingInvoiceId, setEditingInvoiceId] = React.useState<string | null>(null);
  const [invForm, setInvForm] = React.useState({
    project_id: "",
    client_name: "",
    client_email: "",
    client_company: "",
    through_person: "",
    project_title: "",
    due_date: "",
    discount_percent: 0,
    upfront_percent: 70,
    vat_rate: 7.5,
    payment_link: "",
    notes: "",
  });
  const [invItems, setInvItems] = React.useState<Array<{ service: string; description: string; qty: number; unitPrice: number }>>([
    { service: "", description: "", qty: 1, unitPrice: 0 },
  ]);

  const [payPeriod, setPayPeriod] = React.useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });

  const [taxPeriod, setTaxPeriod] = React.useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [companyTier, setCompanyTier] = React.useState<"small" | "standard">("small");
  const [reliefForm, setReliefForm] = React.useState({
    relief_type: "Annual Rent Relief",
    annual_expense_declared: "",
    proof_document: "",
    proof_name: "",
  });

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3200);
  };

  const loadFinanceData = React.useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();

    const [
      { data: staffData },
      { data: salesData },
      { data: invData },
      { data: recData },
      { data: vcData },
      { data: payData },
      { data: txData },
      { data: relData }
    ] = await Promise.all([
      supabase.from("staff_profiles").select("*").order("staff_id", { ascending: true }),
      supabase.from("studio_projects").select("*").order("created_at", { ascending: false }),
      supabase.from("client_invoices").select("*").order("created_at", { ascending: false }),
      supabase.from("payment_receipts").select("*").order("created_at", { ascending: false }),
      supabase.from("expense_vouchers").select("*").order("created_at", { ascending: false }),
      supabase.from("payroll_runs").select("*").order("created_at", { ascending: false }),
      supabase.from("tax_records").select("*").order("created_at", { ascending: false }),
      supabase.from("staff_tax_reliefs").select("*").order("created_at", { ascending: false }),
    ]);

    if (staffData) {
      setStaffList(staffData);
      const me = staffData.find((s) => s.id === user?.id) || staffData[0];
      setCurrentUser(me);
    }
    if (salesData) setProjectsSales(salesData);
    if (invData) setInvoices(invData);
    if (recData) setReceipts(recData);
    if (vcData) setVouchers(vcData);
    if (payData) setPayrollList(payData);
    if (txData) setTaxList(txData);
    if (relData) setReliefList(relData);
  }, [supabase]);

  React.useEffect(() => {
    loadFinanceData();
  }, [loadFinanceData]);

  // STRICT ROLE ISOLATION (Super Admin cannot approve on behalf of HR or Finance unless they hold that specific role/designation)
  const myPerms: string[] = currentUser?.permissions || [];
  const isStrictlyHR = currentUser?.role === "hr" || (myPerms.includes("hr") && currentUser?.staff_id !== "LS-01");
  const isStrictlyChiefStrategist =
    currentUser?.staff_id === "LS-01" ||
    currentUser?.job_title?.toLowerCase().includes("chief strategist") ||
    currentUser?.role === "chief_strategist";
  const isStrictlyFinance =
    currentUser?.role === "finance" ||
    currentUser?.job_title?.toLowerCase().includes("finance") ||
    myPerms.includes("head_of_finance");

  // ============================================================================
  // UNIFIED PROJECTS & PAID INVOICES LIST + ZERO-DUPLICATION FINANCIAL MATH
  // ============================================================================
  // Any invoice not already linked to a studio_project is merged into the unified Projects view
  const unifiedProjects = React.useMemo(() => {
    const list = [...projectsSales];
    const existingCodes = new Set(list.map((p) => p.project_code));
    const existingIds = new Set(list.map((p) => p.id));

    invoices.forEach((inv) => {
      if (!inv.project_id || !existingIds.has(inv.project_id)) {
        if (!existingCodes.has(inv.invoice_no)) {
          const paidAmt = Number(inv.amount_paid || (inv.status === "paid" ? inv.total_amount : 0));
          const totalAmt = Number(inv.total_amount || 0);
          list.push({
            id: inv.id,
            isFromInvoice: true,
            project_code: inv.invoice_no,
            project_name: inv.project_title,
            client_name: inv.client_name,
            client_company: inv.client_company,
            client_email: inv.client_email,
            service_category: "Invoiced Project",
            sale_type: "Invoice",
            contract_value: totalAmt,
            amount_paid: paidAmt,
            status: paidAmt >= totalAmt && totalAmt > 0 ? "completed" : paidAmt > 0 ? "in_progress" : "lead",
            created_at: inv.created_at,
          });
        }
      }
    });

    // Also include standalone manual receipts (that had no project_id and no invoice_id)
    receipts.forEach((rct) => {
      if (!rct.project_id && !rct.invoice_id && !existingCodes.has(rct.receipt_no)) {
        list.push({
          id: rct.id,
          isFromReceipt: true,
          project_code: rct.receipt_no,
          project_name: rct.project_title,
          client_name: rct.client_name,
          client_company: rct.client_company,
          client_email: rct.client_email,
          service_category: "Direct Receipt",
          sale_type: "Manual Receipt",
          contract_value: Number(rct.total_contract_amount || rct.amount_received || 0),
          amount_paid: Number(rct.amount_received || 0),
          status: Number(rct.balance_remaining || 0) <= 0 ? "completed" : "in_progress",
          created_at: rct.created_at,
        });
      }
    });

    return list;
  }, [projectsSales, invoices, receipts]);

  const filteredProjects = (projectsSales || []).filter((sale: any) => {
    if (projectFilter === "all") return true;
    const bal = Math.max(0, Number(sale.contract_value || 0) - Number(sale.amount_paid || 0));
    const overrideKey = String(sale.id || sale.project_code || sale.code || "");
    const rawExplicit = String(
      projectStatusOverrides[overrideKey] || sale.project_status || sale.status || ""
    ).toLowerCase();
    const effectiveStatus =
      rawExplicit === "ongoing" || rawExplicit === "pending" || rawExplicit === "completed"
        ? rawExplicit
        : bal <= 0 && Number(sale.contract_value) > 0
        ? "completed"
        : Number(sale.amount_paid) > 0
        ? "ongoing"
        : "pending";
    return effectiveStatus === projectFilter.toLowerCase();
  });

  // Non-duplicated Total Inflow, Sales Pipeline, and Unpaid Balance:
  const totalInflow = unifiedProjects.reduce((sum, p) => sum + Number(p.amount_paid || 0), 0);
  const salesPipelineTotal = unifiedProjects.reduce((sum, p) => sum + Number(p.contract_value || 0), 0);
  const unpaidProjectBalance = Math.max(0, salesPipelineTotal - totalInflow);
  const paidVouchersTotal = vouchers.filter((v) => v.status === "paid").reduce((a, b) => a + Number(b.amount || 0), 0);

  // --- RECORD PROJECT / SALE ---
  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const code = "LS/PRJ/" + Math.floor(1000 + Math.random() * 9000);
    const paidAmt = Number(saleForm.amount_paid || 0);
    const contractVal = Number(saleForm.contract_value || 0);

    const { data: inserted, error } = await supabase.from("studio_projects").insert({
      project_code: code,
      project_name: saleForm.project_name,
      client_name: saleForm.client_name,
      client_company: saleForm.client_company,
      client_email: saleForm.client_email,
      service_category: saleForm.service_category,
      sale_type: saleForm.sale_type,
      contract_value: contractVal,
      amount_paid: paidAmt,
      vat_applicable: saleForm.vat_applicable,
      lead_staff: currentUser ? `${currentUser.first_name} (${currentUser.staff_id})` : "LS-01",
      delivery_date: saleForm.delivery_date || null,
      status: paidAmt >= contractVal && contractVal > 0 ? "completed" : saleForm.status,
    }).select().single();

    if (!error && inserted && paidAmt > 0) {
      await supabase.from("payment_receipts").insert({
        receipt_no: "LS/RCT/" + Math.floor(1000 + Math.random() * 9000),
        project_id: inserted.id,
        reference_code: code,
        client_name: saleForm.client_name,
        client_company: saleForm.client_company,
        client_email: saleForm.client_email,
        project_title: saleForm.project_name,
        total_contract_amount: contractVal,
        previous_paid: 0,
        amount_received: paidAmt,
        balance_remaining: Math.max(0, contractVal - paidAmt),
        payment_method: "Bank Transfer",
        issued_by: currentUser ? `${currentUser.first_name} (${currentUser.staff_id})` : "Finance",
      });
    }

    setSaving(false);
    showToast("Project saved");
    setSaleForm({ ...saleForm, project_name: "", client_name: "", client_company: "", client_email: "", contract_value: "", amount_paid: "" });
    loadFinanceData();
  };

  const raiseBalanceInvoice = (sale: any) => {
    const remaining = Math.max(0, Number(sale.contract_value || 0) - Number(sale.amount_paid || 0));
    setInvForm({
      ...invForm,
      project_id: sale.isFromInvoice ? "" : sale.id,
      client_name: sale.client_name,
      client_company: sale.client_company || "",
      client_email: sale.client_email || "",
      through_person: sale.client_name,
      project_title: sale.project_name,
      discount_percent: 0,
      vat_rate: 7.5,
    });
    setInvItems([
      {
        service: sale.service_category?.split(" ")[0]?.toUpperCase() || "SERVICE",
        description: `Balance settlement for ${sale.project_name} (Contract: ₦${Number(sale.contract_value).toLocaleString()} | Paid: ₦${Number(sale.amount_paid).toLocaleString()})`,
        qty: 1,
        unitPrice: remaining > 0 ? remaining : Number(sale.contract_value || 0),
      },
    ]);
    setActiveTab("billing");
  };

  // --- BILLING & INVOICE CREATION ---
  const invSubtotal = invItems.reduce((acc, r) => acc + Number(r.qty || 0) * Number(r.unitPrice || 0), 0);
  const discountPct = Math.min(100, Math.max(0, Number(invForm.discount_percent || 0)));
  const computedDiscountAmount = Math.round((invSubtotal * discountPct) / 100);
  const netAfterDiscount = Math.max(0, invSubtotal - computedDiscountAmount);
  const computedVat = Math.round((netAfterDiscount * Number(invForm.vat_rate || 0)) / 100);
  const computedInvoiceTotal = netAfterDiscount + computedVat;

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invSubtotal <= 0) return;
    setSaving(true);
    const d = new Date();
    const mmYY = `${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getFullYear()).slice(-2)}`;
    const seq = String(invoices.length + 1).padStart(2, "0");
    const invNo = `LS/BRANDS/${mmYY}/${seq}`;
    const payUrl = invForm.payment_link.trim() || `https://paystack.com/pay/laviestudios-${Date.now().toString().slice(-5)}`;

    const upfrontPct = Math.min(100, Math.max(0, Number((invForm as any).upfront_percent ?? 70)));
    const commonFields = {
      project_id: invForm.project_id || null,
      client_name: invForm.client_name,
      client_email: invForm.client_email,
      client_company: invForm.client_company,
      through_person: invForm.through_person || invForm.client_name,
      project_title: invForm.project_title,
      due_date: invForm.due_date || null,
      line_items: invItems,
      subtotal: invSubtotal,
      discount_percent: discountPct,
      discount_amount: computedDiscountAmount,
      vat_rate: Number(invForm.vat_rate),
      vat_amount: computedVat,
      total_amount: computedInvoiceTotal,
      upfront_percent: upfrontPct,
      payment_link: payUrl,
      notes: invForm.notes,
    };

    let error: any = null;
    if (editingInvoiceId) {
      const res = await supabase.from("client_invoices").update(commonFields).eq("id", editingInvoiceId);
      error = res.error;
    } else {
      const res = await supabase.from("client_invoices").insert({
        ...commonFields,
        invoice_no: invNo,
        amount_paid: 0,
        status: "unpaid",
        bank_name: "United Bank for Africa (UBA)",
        bank_account_name: "Lavie Studios",
        bank_account_no: "1028396685",
        created_by: currentUser ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : "Finance Desk",
      });
      error = res.error;
    }

    setSaving(false);
    if (!error) {
      showToast(editingInvoiceId ? "Invoice updated" : `Invoice ${invNo} created`);
      setEditingInvoiceId(null);
      setInvForm({ ...invForm, project_id: "", client_name: "", client_email: "", client_company: "", through_person: "", project_title: "", discount_percent: 0, upfront_percent: 70, payment_link: "", notes: "" } as any);
      setInvItems([{ service: "", description: "", qty: 1, unitPrice: 0 }]);
      loadFinanceData();
    }
  };

  // --- GENERATE RECEIPT FROM INVOICE OR PROJECT (NON-DUPLICATING) ---
  const handleConfirmPaymentAndReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptModal) return;
    setSaving(true);

    const { sourceType, record, amountToReceive, paymentMethod } = receiptModal;
    const rctNo = `LS/RCT/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
    const actor = currentUser ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : "Finance Desk";

    if (sourceType === "invoice") {
      const totalAmt = Number(record.total_amount || 0);
      const prevPaid = Number(record.amount_paid || 0);
      const newPaid = prevPaid + Number(amountToReceive || 0);
      const bal = Math.max(0, totalAmt - newPaid);
      const nextStatus = bal <= 0 ? "paid" : "partial";

      await supabase.from("client_invoices").update({
        amount_paid: newPaid,
        status: nextStatus,
      }).eq("id", record.id);

      // Sync with linked studio_project (or create/update matching project row without double counting)
      if (record.project_id) {
        const linkedSale = projectsSales.find((p) => p.id === record.project_id);
        if (linkedSale) {
          const updatedSalePaid = Number(linkedSale.amount_paid || 0) + Number(amountToReceive || 0);
          await supabase.from("studio_projects").update({
            amount_paid: updatedSalePaid,
            status: updatedSalePaid >= Number(linkedSale.contract_value) ? "completed" : "in_progress",
          }).eq("id", linkedSale.id);
        }
      } else {
        const existingByCode = projectsSales.find((p) => p.project_code === record.invoice_no);
        if (existingByCode) {
          await supabase.from("studio_projects").update({
            amount_paid: newPaid,
            status: bal <= 0 ? "completed" : "in_progress",
          }).eq("id", existingByCode.id);
        } else {
          const { data: createdPrj } = await supabase.from("studio_projects").insert({
            project_code: record.invoice_no,
            project_name: record.project_title,
            client_name: record.client_name,
            client_company: record.client_company,
            client_email: record.client_email,
            service_category: "Invoiced Project",
            sale_type: "Invoice",
            contract_value: totalAmt,
            amount_paid: newPaid,
            status: bal <= 0 ? "completed" : "in_progress",
            lead_staff: actor,
          }).select().single();
          if (createdPrj) {
            await supabase.from("client_invoices").update({ project_id: createdPrj.id }).eq("id", record.id);
          }
        }
      }

      const { data: newReceipt } = await supabase.from("payment_receipts").insert({
        receipt_no: rctNo,
        invoice_id: record.id,
        project_id: record.project_id || null,
        reference_code: record.invoice_no,
        client_name: record.client_name,
        client_company: record.client_company,
        client_email: record.client_email,
        through_person: record.through_person || record.client_name,
        project_title: record.project_title,
        total_contract_amount: totalAmt,
        previous_paid: prevPaid,
        amount_received: Number(amountToReceive),
        balance_remaining: bal,
        payment_method: paymentMethod,
        issued_by: actor,
      }).select().single();

      setReceiptModal(null);
      await loadFinanceData();
      if (newReceipt) setPrintDoc({ type: "receipt", data: newReceipt });
    } else {
      const totalAmt = Number(record.contract_value || 0);
      const prevPaid = Number(record.amount_paid || 0);
      const newPaid = prevPaid + Number(amountToReceive || 0);
      const bal = Math.max(0, totalAmt - newPaid);

      await supabase.from("studio_projects").update({
        amount_paid: newPaid,
        status: bal <= 0 ? "completed" : "in_progress",
      }).eq("id", record.id);

      const { data: newReceipt } = await supabase.from("payment_receipts").insert({
        receipt_no: rctNo,
        project_id: record.id,
        reference_code: record.project_code,
        client_name: record.client_name,
        client_company: record.client_company,
        client_email: record.client_email,
        through_person: record.client_name,
        project_title: record.project_name,
        total_contract_amount: totalAmt,
        previous_paid: prevPaid,
        amount_received: Number(amountToReceive),
        balance_remaining: bal,
        payment_method: paymentMethod,
        issued_by: actor,
      }).select().single();

      setReceiptModal(null);
      await loadFinanceData();
      if (newReceipt) setPrintDoc({ type: "receipt", data: newReceipt });
    }
    setSaving(false);
  };

  // --- CONFIRM / VERIFY PAYSTACK PAYMENT VIA CUSTOM STUDIO MODAL ---
  const buildPayPortalPath = (inv: any) => {
    try {
      const payload = {
        id: inv.id,
        invoice_no: inv.invoice_no,
        client_name: inv.client_name,
        client_company: inv.client_company || inv.client_name,
        client_email: inv.client_email || "",
        project_title: inv.project_title,
        service_category: inv.service_category || "",
        subtotal: Number(inv.subtotal || inv.total_amount || 0),
        vat_amount: Number(inv.vat_amount || 0),
        total_amount: Number(inv.total_amount || 0),
        amount_paid: Number(inv.amount_paid || 0),
        status: inv.status || "unpaid",
      };
      const b64 = typeof window !== "undefined"
        ? window.btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
        : "";
      return "/pay/" + inv.id + (b64 ? "?d=" + encodeURIComponent(b64) : "");
    } catch (_) {
      return "/pay/" + inv.id;
    }
  };

  const [paystackModal, setPaystackModal] = React.useState<{
    invoice: any;
    reference: string;
    amountNaira: number;
    tier: "deposit_70" | "full_100";
  } | null>(null);

  const handleVerifyPaystackReferenceOnInvoice = (inv: any) => {
    const totalAmt = Number(inv.total_amount || 0);
    const paidSoFar = Number(inv.amount_paid || 0);
    const bal = Math.max(0, totalAmt - paidSoFar);
    const seventyAmt = Math.round(totalAmt * 0.7);
    const defaultTier = paidSoFar === 0 ? "deposit_70" : "full_100";

    setPaystackModal({
      invoice: inv,
      reference: "PS-" + (inv.invoice_no?.replace(/[^A-Z0-9]/gi, "") || "INV") + "-" + Date.now().toString().slice(-5),
      amountNaira: defaultTier === "deposit_70" ? seventyAmt : bal,
      tier: defaultTier,
    });
  };

  const handleConfirmPaystackModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paystackModal || !paystackModal.invoice) return;
    const { invoice: inv, reference, amountNaira, tier } = paystackModal;
    if (!reference.trim() || Number(amountNaira) <= 0) return;

    setSaving(true);
    try {
      const actor = currentUser
        ? (currentUser.first_name + " " + currentUser.last_name + " (" + currentUser.staff_id + ")").trim()
        : "Finance Desk";
      const res = await fetch("/api/paystack/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: inv.id,
          reference: reference.trim(),
          amountNaira: Number(amountNaira),
          paymentOption: tier,
          actorName: actor,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        showToast(json?.error || "Could not verify Paystack payment.");
      } else {
        setPaystackModal(null);
        await loadFinanceData();
        showToast(
          "Confirmed ₦" + Number(amountNaira).toLocaleString() + "! Balance Due: ₦" + Number(json.balanceRemaining || 0).toLocaleString()
        );
        if (json.receipt) setPrintDoc({ type: "receipt", data: json.receipt });
      }
    } finally {
      setSaving(false);
    }
  };

  // --- MANUAL RECEIPT CREATION FROM RECEIPTS PANEL ---
  const handleCreateManualReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const rctNo = `LS/RCT/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
    const actor = currentUser ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : "Finance Desk";

    // If linked to an existing invoice, settle that invoice without duplicating revenue!
    if (manualRct.linked_invoice_id) {
      const inv = invoices.find((i) => i.id === manualRct.linked_invoice_id);
      if (inv) {
        setSaving(false);
        setReceiptModal({
          sourceType: "invoice",
          record: inv,
          amountToReceive: Number(manualRct.amount_received || inv.total_amount),
          paymentMethod: manualRct.payment_method,
        });
        return;
      }
    }

    const contractAmt = Number(manualRct.total_contract_amount || manualRct.amount_received || 0);
    const receivedAmt = Number(manualRct.amount_received || 0);
    const bal = Math.max(0, contractAmt - receivedAmt);

    // Also record as a studio_project so it appears in Projects & Sales without double counting
    const { data: newPrj } = await supabase.from("studio_projects").insert({
      project_code: rctNo,
      project_name: manualRct.project_title,
      client_name: manualRct.client_name,
      client_company: manualRct.client_company,
      client_email: manualRct.client_email,
      service_category: "Direct Receipt",
      sale_type: "Direct Payment",
      contract_value: contractAmt,
      amount_paid: receivedAmt,
      status: bal <= 0 ? "completed" : "in_progress",
      lead_staff: actor,
    }).select().single();

    const { data: createdRct } = await supabase.from("payment_receipts").insert({
      receipt_no: rctNo,
      project_id: newPrj?.id || null,
      reference_code: rctNo,
      client_name: manualRct.client_name,
      client_company: manualRct.client_company,
      client_email: manualRct.client_email,
      through_person: manualRct.through_person || manualRct.client_name,
      project_title: manualRct.project_title,
      total_contract_amount: contractAmt,
      previous_paid: 0,
      amount_received: receivedAmt,
      balance_remaining: bal,
      payment_method: manualRct.payment_method,
      issued_by: actor,
    }).select().single();

    setSaving(false);
    setManualRct({
      linked_invoice_id: "",
      client_name: "",
      client_company: "",
      client_email: "",
      through_person: "",
      project_title: "",
      total_contract_amount: "",
      amount_received: "",
      payment_method: "Bank Transfer",
    });
    await loadFinanceData();
    if (createdRct) setPrintDoc({ type: "receipt", data: createdRct });
  };

  // --- PAYROLL: SINGLE UNIFIED "SYNC & GENERATE UNAPPROVED" PULLING EXACT ONBOARDED SALARY ---
  const getStaffApprovedRelief = (staffCode: string) => {
    return reliefList
      .filter((r) => r.staff_code === staffCode && r.status === "approved")
      .reduce((a, b) => a + Number(b.approved_monthly_relief || 0), 0);
  };

  const handleSyncAndGeneratePayroll = async () => {
    setSaving(true);
    try {
      // 1. Fetch fresh rows for this payPeriod directly from DB to prevent race conditions or stale state
      const { data: existingPeriodRows } = await supabase
        .from("payroll_runs")
        .select("*")
        .eq("pay_period", payPeriod)
        .order("created_at", { ascending: true });

      const periodRows = Array.isArray(existingPeriodRows) ? existingPeriodRows : [];

      // 2. Deduplicate if multiple rows already exist for the same staff_code in this payPeriod
      //    Keep the most progressed row (disbursed > approved > pending)
      const rankRow = (r: any) =>
        r.status === "disbursed"
          ? 3
          : r.status === "approved" || (r.hr_status === "approved" && r.strategist_status === "approved")
          ? 2
          : 1;

      const keptByCode = new Map<string, any>();
      const duplicateIdsToDelete: string[] = [];

      for (const row of periodRows) {
        const key = String(row.staff_code || row.staff_id || "").toUpperCase().trim();
        if (!key) continue;
        const existing = keptByCode.get(key);
        if (!existing) {
          keptByCode.set(key, row);
        } else {
          if (rankRow(row) > rankRow(existing)) {
            duplicateIdsToDelete.push(existing.id);
            keptByCode.set(key, row);
          } else {
            duplicateIdsToDelete.push(row.id);
          }
        }
      }

      if (duplicateIdsToDelete.length > 0) {
        await supabase.from("payroll_runs").delete().in("id", duplicateIdsToDelete);
      }

      // 3. Compare eligible active staff against keptByCode:
      //    - If staff is NOT in keptByCode -> insert new row
      //    - If staff IS in keptByCode and still "pending" -> update their row in-place with latest onboarding salary & bank info
      //    - If staff IS in keptByCode and already "approved" or "disbursed" -> leave untouched
      const eligibleStaff = staffList.filter(
        (s) => s.status !== "terminated" && s.status !== "suspended"
      );

      const newEntriesToInsert: any[] = [];
      let updatedCount = 0;

      for (const s of eligibleStaff) {
        const codeKey = String(s.staff_id || "").toUpperCase().trim();
        if (!codeKey) continue;

        const onboardedSalary = Number(s.salary_amount || 0);
        const relief = getStaffApprovedRelief(s.staff_id);
        const existingRow = keptByCode.get(codeKey);

        if (!existingRow) {
          const { paye, net } = computePayeWithRelief(onboardedSalary, relief);
          newEntriesToInsert.push({
            pay_period: payPeriod,
            staff_id: s.id,
            staff_code: s.staff_id,
            staff_name: `${s.first_name} ${s.last_name}`,
            department: s.department || "Executive",
            hierarchy_level: (s.hierarchy_level || "L3").split(" - ")[0],
            basic_salary: onboardedSalary,
            bonuses: 0,
            tax_relief_applied: relief,
            paye_tax: paye,
            pension_deduction: 0,
            net_pay: net,
            bank_name: s.bank_name || "Not Set",
            bank_account_name: s.bank_account_name || `${s.first_name} ${s.last_name}`,
            bank_account_no: s.bank_account_no || "Not Set",
            hr_status: "pending",
            strategist_status: "pending",
            status: "pending",
            processed_by: currentUser ? `${currentUser.first_name} (${currentUser.staff_id})` : "Finance",
          });
        } else {
          const isLocked =
            existingRow.status === "approved" ||
            existingRow.status === "disbursed" ||
            (existingRow.hr_status === "approved" && existingRow.strategist_status === "approved");

          if (!isLocked) {
            const currentBonus = Number(existingRow.bonuses || 0);
            const gross = onboardedSalary + currentBonus;
            const { paye, net } = computePayeWithRelief(gross, relief);

            await supabase
              .from("payroll_runs")
              .update({
                staff_name: `${s.first_name} ${s.last_name}`,
                department: s.department || existingRow.department || "Executive",
                basic_salary: onboardedSalary,
                tax_relief_applied: relief,
                paye_tax: paye,
                net_pay: net,
                bank_name: s.bank_name || existingRow.bank_name || "Not Set",
                bank_account_name:
                  s.bank_account_name || existingRow.bank_account_name || `${s.first_name} ${s.last_name}`,
                bank_account_no: s.bank_account_no || existingRow.bank_account_no || "Not Set",
              })
              .eq("id", existingRow.id);
            updatedCount += 1;
          }
        }
      }

      if (newEntriesToInsert.length > 0) {
        await supabase.from("payroll_runs").insert(newEntriesToInsert);
      }

      await loadFinanceData();
      showToast(
        newEntriesToInsert.length > 0 || updatedCount > 0
          ? `Synced ${payPeriod}: ${newEntriesToInsert.length} added, ${updatedCount} updated${
              duplicateIdsToDelete.length > 0 ? `, ${duplicateIdsToDelete.length} duplicates cleaned` : ""
            }`
          : `${payPeriod} payroll is already up to date (no missing staff)`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRecalculatePayrollRow = async (pr: any, newBasic: number, newBonus: number) => {
    const gross = Number(newBasic || 0) + Number(newBonus || 0);
    const relief = getStaffApprovedRelief(pr.staff_code);
    const { paye, net } = computePayeWithRelief(gross, relief);
    await supabase.from("payroll_runs").update({
      basic_salary: newBasic,
      bonuses: newBonus,
      tax_relief_applied: relief,
      pension_deduction: 0,
      paye_tax: paye,
      net_pay: net,
    }).eq("id", pr.id);
    if (pr.staff_id) {
      await supabase.from("staff_profiles").update({ salary_amount: newBasic }).eq("id", pr.staff_id);
    }
    loadFinanceData();
  };

  const handleApproveMonthPayroll = async () => {
    const rowsToApprove = payrollList.filter(
      (p) => p.pay_period === payPeriod && p.status !== "approved" && p.status !== "disbursed"
    );
    if (rowsToApprove.length === 0) {
      showToast(`All payroll entries for ${payPeriod} are already approved.`);
      return;
    }
    setSaving(true);
    const actor = currentUser ? `${currentUser.first_name} (${currentUser.staff_id})` : "Executive";
    const ids = rowsToApprove.map((r) => r.id);
    await supabase
      .from("payroll_runs")
      .update({
        hr_status: "approved",
        hr_by: actor,
        strategist_status: "approved",
        strategist_by: actor,
        status: "approved",
      })
      .in("id", ids);
    await loadFinanceData();
    setSaving(false);
    showToast(`Approved ${payPeriod} payroll (${ids.length} staff)`);
  };

  const handleDisburseMonthPayroll = async () => {
    const rowsToDisburse = payrollList.filter(
      (p) =>
        p.pay_period === payPeriod &&
        p.status !== "disbursed" &&
        (p.status === "approved" || (p.hr_status === "approved" && p.strategist_status === "approved"))
    );
    if (rowsToDisburse.length === 0) {
      showToast(`Approve the ${payPeriod} payroll first before disbursing salaries.`);
      return;
    }
    setSaving(true);
    const ids = rowsToDisburse.map((r) => r.id);
    await supabase
      .from("payroll_runs")
      .update({
        status: "disbursed",
      })
      .in("id", ids);
    await loadFinanceData();
    setSaving(false);
    showToast(`Disbursed ${payPeriod} salaries for ${ids.length} staff`);
  };

  const handleApproveSinglePayrollRow = async (pr: any) => {
    const actor = currentUser ? `${currentUser.first_name} (${currentUser.staff_id})` : "Executive";
    await supabase
      .from("payroll_runs")
      .update({
        hr_status: "approved",
        hr_by: actor,
        strategist_status: "approved",
        strategist_by: actor,
        status: "approved",
      })
      .eq("id", pr.id);
    loadFinanceData();
    showToast(`Approved salary for ${pr.staff_name}`);
  };

  const handleDisbursePayrollRow = async (id: string) => {
    await supabase
      .from("payroll_runs")
      .update({ status: "disbursed" })
      .eq("id", id);
    showToast("Salary marked as disbursed");
    loadFinanceData();
  };

  // --- TAX & RELIEF ---
  const handleReliefProofSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setReliefForm((prev) => ({
        ...prev,
        proof_document: ev.target?.result as string,
        proof_name: file.name,
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleFileTaxRelief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setSaving(true);
    const annualExp = Number(reliefForm.annual_expense_declared || 0);
    const annualRelief = Math.min(500000, Math.round(annualExp * 0.2));
    const monthlyRelief = Math.round(annualRelief / 12);

    await supabase.from("staff_tax_reliefs").insert({
      staff_id: currentUser.id,
      staff_code: currentUser.staff_id,
      staff_name: `${currentUser.first_name} ${currentUser.last_name}`,
      relief_type: reliefForm.relief_type,
      annual_expense_declared: annualExp,
      approved_monthly_relief: monthlyRelief,
      proof_document: reliefForm.proof_document || null,
      proof_name: reliefForm.proof_name || null,
      status: "pending",
    });

    setReliefForm({ relief_type: "Annual Rent Relief", annual_expense_declared: "", proof_document: "", proof_name: "" });
    setSaving(false);
    showToast("Tax relief filed");
    loadFinanceData();
  };

  const handleApproveTaxRelief = async (rel: any, status: "approved" | "rejected") => {
    const actor = `${currentUser?.first_name} (${currentUser?.staff_id})`;
    await supabase.from("staff_tax_reliefs").update({ status, approved_by: actor }).eq("id", rel.id);

    if (status === "approved") {
      const staffPayrolls = payrollList.filter((p) => p.staff_code === rel.staff_code);
      for (const pr of staffPayrolls) {
        const gross = Number(pr.basic_salary || 0) + Number(pr.bonuses || 0);
        const { paye, net } = computePayeWithRelief(gross, Number(rel.approved_monthly_relief || 0));
        await supabase.from("payroll_runs").update({
          tax_relief_applied: Number(rel.approved_monthly_relief || 0),
          paye_tax: paye,
          net_pay: net,
        }).eq("id", pr.id);
      }
    }
    loadFinanceData();
  };

  const outputVat = invoices.filter((i) => i.status !== "draft").reduce((a, b) => a + Number(b.vat_amount || 0), 0);
  const inputVatCredit = Math.round(paidVouchersTotal * 0.075);
  const netVatPayable = Math.max(0, outputVat - inputVatCredit);
  const periodPayeTotal = payrollList
    .filter((p) => p.pay_period === taxPeriod && String(p.status || "").toLowerCase() === "disbursed")
    .reduce((a, b) => a + Number(b.paye_tax || 0), 0);
  const totalPayrollCost = payrollList
    .filter((p) => String(p.status || "").toLowerCase() === "disbursed")
    .reduce((a, b) => a + Number(b.basic_salary || 0) + Number(b.bonuses || 0), 0);
  const assessableProfit = Math.max(0, totalInflow - paidVouchersTotal - totalPayrollCost);
  const computedCit = companyTier === "small" ? 0 : Math.round(assessableProfit * 0.25);
  const computedDevLevy = companyTier === "small" ? 0 : Math.round(assessableProfit * 0.04);

  const handleAutoComputeTax = async () => {
    setSaving(true);
    const actor = currentUser ? `${currentUser.first_name} ${currentUser.last_name}`.trim() : "Finance Desk";
    const due = `${taxPeriod}-21`;
    await supabase.from("tax_records").delete().eq("tax_period", taxPeriod).neq("status", "remitted");
    await supabase.from("tax_records").insert([
      { tax_period: taxPeriod, tax_type: "VAT (7.5%)", taxable_base: totalInflow, input_vat_credit: inputVatCredit, tax_amount: netVatPayable, filing_reference: `VAT-${taxPeriod}`, status: "computed", due_date: due, filed_by: actor },
      { tax_period: taxPeriod, tax_type: "PAYE Tax", taxable_base: totalPayrollCost, tax_amount: periodPayeTotal, filing_reference: `PAYE-${taxPeriod}`, status: "computed", due_date: due, filed_by: actor },
      { tax_period: taxPeriod, tax_type: companyTier === "small" ? "Company Tax (Exempt)" : "CIT (25%) + Levy (4%)", taxable_base: assessableProfit, dev_levy: computedDevLevy, tax_amount: computedCit + computedDevLevy, filing_reference: `CIT-${taxPeriod}`, status: companyTier === "small" ? "filed" : "computed", due_date: due, filed_by: actor },
    ]);
    setSaving(false);
    showToast(`Computed ${taxPeriod}`);
    loadFinanceData();
  };

  
  const handleApproveAllPayroll = async () => {
    if (execViewOnly) {
      alert("View-Only Mode: Approving payroll requires Finance or Chief Strategist clearance.");
      return;
    }
    const pendingForPeriod = payrollList.filter(
      (p) =>
        (!payPeriod || String(p.pay_period || p.period || "").startsWith(payPeriod)) &&
        String(p.status || "").toLowerCase() !== "approved" &&
        String(p.status || "").toLowerCase() !== "paid"
    );
    const targets = pendingForPeriod.length > 0 ? pendingForPeriod : payrollList.filter((p) => String(p.status || "").toLowerCase() !== "approved" && String(p.status || "").toLowerCase() !== "paid");
    if (targets.length === 0) {
      alert("All payroll records for this period are already approved!");
      return;
    }
    setSaving(true);
    const ids = targets.map((t) => t.id);
    await supabase
      .from("payroll_runs")
      .update({
        status: "approved",
        ops_status: "approved",
        finance_status: "approved",
        strategist_status: "approved",
      })
      .in("id", ids);
    setSaving(false);
    setNotice(`✅ Approved all ${ids.length} payroll record(s)!`);
    const approvedStaffCodes = targets.map((t: any) => t.staff_code || t.staff_id).filter(Boolean);
    if (approvedStaffCodes.length > 0) {
      triggerPushNotification({
        title: "💳 Monthly Payslip Approved & Disbursed",
        message: `Your payslip for ${payPeriod} is now available to view and print in your profile.`,
        url: "https://studioslavie.com/admin/settings",
        targetType: "staff_codes",
        staffCodes: approvedStaffCodes,
      });
    }
    if (typeof loadFinanceData === "function") loadFinanceData();
  };

  return (
    <div data-scoped-mode={scopedMode || ""} className={scopedMode ? "scoped-finance-embed" : ""}>
      {scopedMode && (
        <style>{`
          .scoped-finance-embed > div > header,
          .scoped-finance-embed > div > nav,
          .scoped-finance-embed [data-finance-header="true"],
          .scoped-finance-embed [data-finance-nav="true"] {
            display: none !important;
          }
        `}</style>
      )}
    <div className="space-y-5">
      <div className="bg-[var(--bg-card)] px-3 py-2 rounded-2xl border border-[var(--border-subtle)]/60 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap items-center gap-1">
          {[
            ...(isExecDirector ? [{ id: "overview", label: "Overview", icon: Landmark }] : []),
            { id: "sales", label: "Projects & Sales", icon: Briefcase, badge: unifiedProjects.length },
            { id: "billing", label: "Billing", icon: FileSpreadsheet, badge: invoices.length },
            { id: "receipts", label: "Receipts", icon: Receipt, badge: receipts.length },
          { id: "expenses", label: `Direct Expenses (${(vouchers || []).filter((v: any) => getVoucherStageMeta(v).isDirectExpense).length})`, icon: TrendingDown },
            { id: "vouchers", label: `Staff Vouchers (${(vouchers || []).filter((v: any) => !getVoucherStageMeta(v).isDirectExpense).length})`, icon: Receipt },
            { id: "payroll", label: "Payroll", icon: Users, badge: payrollList.length },
            { id: "tax", label: "Tax", icon: ShieldAlert, badge: taxList.filter(t => t.status !== "remitted").length },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "bg-[var(--text-primary)] text-[var(--bg-main)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-main)]/60"
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {tab.badge ? (
                  <span className={`text-[10px] font-mono px-1.5 rounded-full ${active ? "bg-black/20 text-[var(--bg-main)]" : "bg-[#c7cb2d]/20 text-[#c7cb2d]"}`}>
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        {notice && <span className="text-xs font-mono font-bold text-[#c7cb2d] px-2">{notice}</span>}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && isExecDirector && (
        <div className="space-y-5 print:hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/50 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Total Inflow</span>
                <ArrowUpRight className="w-4 h-4 text-[#c7cb2d]" />
              </div>
              <p className="text-2xl font-display font-bold text-[#c7cb2d]">₦{totalInflow.toLocaleString()}</p>
              <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-dim)] pt-1">
                <span>Sales Pipeline: ₦{salesPipelineTotal.toLocaleString()}</span>
                <span className="text-amber-400">Unpaid: ₦{unpaidProjectBalance.toLocaleString()}</span>
              </div>
            </div>

            <div className="p-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/50 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Expenses Paid</span>
                <ArrowDownRight className="w-4 h-4 text-red-400" />
              </div>
              <p className="text-2xl font-display font-bold">₦{(
                  (vouchers || [])
                    .filter((v: any) => getVoucherStageMeta(v).isDisbursedOutflow)
                    .reduce((s: number, v: any) => s + Number(String(v.amount || 0).replace(/[^0-9.-]+/g, "")), 0) +
                  (payrollList || [])
                    .filter((p: any) => ["disbursed", "paid", "completed"].includes(String(p.status || p.payment_status || "").toLowerCase()))
                    .reduce((s: number, p: any) => s + Number(String(p.net_pay ?? p.amount_paid ?? p.salary ?? p.gross_pay ?? 0).replace(/[^0-9.-]+/g, "")), 0)
                ).toLocaleString()}</p>
              <p className="text-[10px] font-mono text-[var(--text-dim)] pt-1">
                Expenses: ₦{(vouchers || []).filter((v: any) => getVoucherStageMeta(v).isDirectExpense).reduce((s: number, v: any) => s + Number(String(v.amount || 0).replace(/[^0-9.-]+/g, "")), 0).toLocaleString()} • Vouchers: ₦{(vouchers || []).filter((v: any) => getVoucherStageMeta(v).isDisbursedVoucher).reduce((s: number, v: any) => s + Number(String(v.amount || 0).replace(/[^0-9.-]+/g, "")), 0).toLocaleString()} • Salary Paid: ₦{(payrollList || []).filter((p: any) => ["disbursed", "paid", "completed"].includes(String(p.status || p.payment_status || "").toLowerCase())).reduce((s: number, p: any) => s + Number(String(p.net_pay ?? p.amount_paid ?? p.salary ?? p.gross_pay ?? 0).replace(/[^0-9.-]+/g, "")), 0).toLocaleString()}
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/50 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Net Balance</span>
                <Landmark className="w-4 h-4 text-[#c7cb2d]" />
              </div>
              <p className="text-2xl font-display font-bold text-[#c7cb2d]">
                ₦{(
                  Number(totalInflow || 0) -
                  (
                    (vouchers || [])
                      .filter((v: any) => getVoucherStageMeta(v).isDisbursedOutflow)
                      .reduce((s: number, v: any) => s + Number(String(v.amount || 0).replace(/[^0-9.-]+/g, "")), 0) +
                    (payrollList || [])
                      .filter((p: any) => ["disbursed", "paid", "completed"].includes(String(p.status || p.payment_status || "").toLowerCase()))
                      .reduce((s: number, p: any) => s + Number(String(p.net_pay ?? p.amount_paid ?? p.salary ?? p.gross_pay ?? 0).replace(/[^0-9.-]+/g, "")), 0)
                  )
                ).toLocaleString()}
              </p>
              <p className="text-[10px] font-mono text-[var(--text-dim)] pt-1">Available operating cash</p>
            </div>

            <div className="p-5 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/50 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                <span>Tax Due</span>
                <ShieldAlert className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-2xl font-display font-bold text-amber-400">
                ₦{(netVatPayable + periodPayeTotal + computedCit + computedDevLevy).toLocaleString()}
              </p>
              <p className="text-[10px] font-mono text-[var(--text-dim)] pt-1">
                VAT: ₦{netVatPayable.toLocaleString()} • PAYE: ₦{periodPayeTotal.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[var(--bg-card)] p-5 rounded-3xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Projects & Sales (Including Paid Invoices)</h3>
                <button onClick={() => setActiveTab("sales")} className="text-xs text-[#c7cb2d] cursor-pointer">View All →</button>
              </div>
              <div className="space-y-2">
                {unifiedProjects.slice(0, 6).map((pr) => {
                  const bal = Math.max(0, Number(pr.contract_value || 0) - Number(pr.amount_paid || 0));
                  return (
                    <div key={pr.id} className="p-3 rounded-2xl bg-[var(--bg-main)] flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold">{pr.project_name}</p>
                        <p className="text-[10px] font-mono text-[var(--text-muted)]">{pr.project_code} • {pr.client_company || pr.client_name}</p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="text-xs font-bold text-[#c7cb2d]">Paid: ₦{Number(pr.amount_paid).toLocaleString()}</p>
                        <span className="text-[10px] text-[var(--text-dim)]">Unpaid: ₦{bal.toLocaleString()}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-[var(--bg-card)] p-5 rounded-3xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold">Recent Invoices</h3>
                <button onClick={() => setActiveTab("billing")} className="text-xs text-[#c7cb2d] cursor-pointer">View All →</button>
              </div>
              <div className="space-y-2">
                {invoices.slice(0, 6).map((inv) => (
                  <div key={inv.id} className="p-3 rounded-2xl bg-[var(--bg-main)] flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold">{inv.client_company || inv.client_name}</p>
                      <p className="text-[10px] font-mono text-[var(--text-muted)]">{inv.invoice_no} • {inv.project_title}</p>
                    </div>
                    <div className="text-right font-mono">
                      <p className="text-xs font-bold text-[#c7cb2d]">₦{Number(inv.total_amount).toLocaleString()}</p>
                      <span className="text-[9px] uppercase text-[var(--text-dim)]">{inv.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: UNIFIED PROJECTS & SALES (ONGOING, PENDING, COMPLETED + PAID INVOICES) */}
      {activeTab === "sales" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print:hidden">
          <form onSubmit={(e) => { if (execViewOnly) { e.preventDefault(); alert("Executive Oversight Mode (View-Only): You have full visibility into Finance operations, but modifying financial records requires Finance clearance."); return; } return handleRecordSale(e); }} className="lg:col-span-4 bg-[var(--bg-card)] p-5 rounded-3xl space-y-3.5 h-fit border border-[var(--border-subtle)]/60">
            <h2 className="font-display text-base font-bold">Record Project</h2>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Project Title</label>
              <input type="text" required value={saleForm.project_name} onChange={(e) => setSaleForm({ ...saleForm, project_name: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
                <div className="pt-2">
                  <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                    SERVICE CATEGORY *
                  </label>
                  <select
                    value={projectServiceCategory}
                    onChange={(e) => setProjectServiceCategory(e.target.value)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
                  >
                    {STUDIO_SERVICE_CATEGORIES.map((srv) => (
                      <option key={srv} value={srv}>
                        {srv}
                      </option>
                    ))}
                    <option value="__custom__">+ Other / Custom Service (Type below...)</option>
                  </select>
                  {projectServiceCategory === "__custom__" && (
                    <input
                      required
                      value={projectCustomService}
                      onChange={(e) => setProjectCustomService(e.target.value)}
                      placeholder="Type custom service category (e.g. Drone Cinematography, Truss Rental)..."
                      className="mt-2 w-full bg-[var(--bg-main)] border border-[#c7cb2d]/60 rounded-xl px-3.5 py-2 text-xs text-[var(--text-primary)]"
                    />
                  )}
                </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Client Name</label>
                <input type="text" required value={saleForm.client_name} onChange={(e) => setSaleForm({ ...saleForm, client_name: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Organization</label>
                <input type="text" value={saleForm.client_company} onChange={(e) => setSaleForm({ ...saleForm, client_company: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Client Email</label>
              <input type="email" value={saleForm.client_email} onChange={(e) => setSaleForm({ ...saleForm, client_email: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Project Value (₦)</label>
                <input type="number" required value={saleForm.contract_value} onChange={(e) => setSaleForm({ ...saleForm, contract_value: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Amount Paid (₦)</label>
                <input type="number" value={saleForm.amount_paid} onChange={(e) => setSaleForm({ ...saleForm, amount_paid: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
            </div>
            <div>
                  <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                    PROJECT STATUS *
                  </label>
                  <select
                    value={newProjectStatus}
                    onChange={(e) => setNewProjectStatus(e.target.value as any)}
                    className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs font-mono uppercase text-[#c7cb2d] font-bold"
                  >
                    <option value="ongoing">Ongoing</option>
                    <option value="pending">Pending</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
                <button type="submit" disabled={saving} className="w-full py-2.5 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-bold cursor-pointer">
              Save Project
            </button>
          </form>

          <div className="lg:col-span-8 bg-[var(--bg-card)] p-5 rounded-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">All Projects & Paid Invoices</h2>
              <div className="flex items-center gap-1">
                {(["all", "ongoing", "pending", "completed"] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setProjectFilter(f)}
                    className={`px-3 py-1 rounded-full text-[10px] font-mono uppercase cursor-pointer ${
                      projectFilter === f ? "bg-[#c7cb2d] text-black font-bold" : "bg-[var(--bg-main)] text-[var(--text-muted)]"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {filteredProjects.slice((projectsPage - 1) * 6, projectsPage * 6).map((sale) => {
                const bal = Math.max(0, Number(sale.contract_value || 0) - Number(sale.amount_paid || 0));
                const overrideKey = String(sale.id || sale.project_code || sale.code || "");
                const rawExplicitStatus = String(
                  projectStatusOverrides[overrideKey] || sale.project_status || sale.status || ""
                ).toLowerCase();
                const badgeLabel =
                  rawExplicitStatus === "ongoing"
                    ? "Ongoing"
                    : rawExplicitStatus === "pending"
                    ? "Pending"
                    : rawExplicitStatus === "completed"
                    ? "Completed"
                    : bal <= 0 && Number(sale.contract_value) > 0
                    ? "Completed"
                    : Number(sale.amount_paid) > 0
                    ? "Ongoing"
                    : "Pending";

                return (
                  <div key={sale.id} className="p-4 rounded-2xl bg-[var(--bg-main)] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] text-[#c7cb2d] font-bold">
                            {sale.project_code}
                          </span>
                          <span className="text-xs font-bold">{sale.project_name}</span>
                          <select
                          value={badgeLabel.toLowerCase()}
                          onChange={(e) => {
                            e.stopPropagation();
                            handleUpdateProjectStatus(sale, e.target.value as "ongoing" | "pending" | "completed");
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className={`px-2.5 py-0.5 rounded-md text-[10px] font-mono uppercase font-bold border cursor-pointer transition focus:outline-none ${
                            badgeLabel === "Completed"
                              ? "bg-[#c7cb2d]/20 text-[#c7cb2d] border-[#c7cb2d]/40"
                              : badgeLabel === "Ongoing"
                              ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                              : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          }`}
                        >
                          <option value="ongoing" className="bg-[#141414] text-white">ONGOING</option>
                          <option value="pending" className="bg-[#141414] text-white">PENDING</option>
                          <option value="completed" className="bg-[#141414] text-white">COMPLETED</option>
                        </select>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {sale.client_company || sale.client_name} • {sale.sale_type}
                        </p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="text-sm font-bold text-[#c7cb2d]">
                          Total Value: ₦{Number(sale.contract_value).toLocaleString()}
                        </p>
                        <p className="text-[10px] text-[var(--text-dim)]">
                          Amount Paid: ₦{Number(sale.amount_paid).toLocaleString()} • Remaining Balance: ₦{bal.toLocaleString()}
                        </p>
                      </div>
                    </div>

                    {bal > 0 && (
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]/50">
                        {!sale.isFromInvoice && (
                          <button
                            onClick={() =>
                              setReceiptModal({
                                sourceType: "sale",
                                record: sale,
                                amountToReceive: bal,
                                paymentMethod: "Bank Transfer",
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-[#c7cb2d] text-black font-bold text-[10px] font-mono uppercase cursor-pointer"
                          >
                            Issue Receipt
                          </button>
                        )}
                        <button
                          onClick={() => raiseBalanceInvoice(sale)}
                          className="px-2.5 py-1 rounded-lg bg-[#c7cb2d]/20 text-[#c7cb2d] text-[10px] font-mono uppercase font-bold cursor-pointer"
                        >
                          Invoice Remaining Balance (₦{bal.toLocaleString()}) →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {(activeTab === "sales" || activeTab === "projects" || activeTab === "sales") && (
                <AdminPagination currentPage={projectsPage} totalItems={filteredProjects.length} pageSize={6} onPageChange={setProjectsPage} itemLabel="projects" />
              )}
              {filteredProjects.length === 0 && <p className="text-xs text-[var(--text-muted)] py-8 text-center">No projects in this filter.</p>}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BILLING */}
      {activeTab === "billing" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print:hidden">
          <form onSubmit={(e) => { if (execViewOnly) { e.preventDefault(); alert("Executive Oversight Mode (View-Only): You have full visibility into Finance operations, but modifying financial records requires Finance clearance."); return; } return handleCreateInvoice(e); }} className="lg:col-span-5 bg-[var(--bg-card)] p-5 rounded-3xl space-y-3.5 h-fit">
            <h2 className="font-display text-base font-bold">Create Invoice</h2>
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1">
                  INVOICE SERVICE CATEGORY *
                </label>
                <select
                  value={invoiceServiceCategory}
                  onChange={(e) => setInvoiceServiceCategory(e.target.value)}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
                >
                  {STUDIO_SERVICE_CATEGORIES.map((srv) => (
                    <option key={srv} value={srv}>
                      {srv}
                    </option>
                  ))}
                  <option value="__custom__">+ Other / Custom Service (Type below...)</option>
                </select>
                {invoiceServiceCategory === "__custom__" && (
                  <input
                    required
                    value={invoiceCustomService}
                    onChange={(e) => setInvoiceCustomService(e.target.value)}
                    placeholder="Enter custom service name..."
                    className="mt-2 w-full bg-[var(--bg-main)] border border-[#c7cb2d]/60 rounded-xl px-3.5 py-2 text-xs"
                  />
                )}
              </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Organization (FOR)</label>
                <input type="text" required value={invForm.client_company} onChange={(e) => setInvForm({ ...invForm, client_company: e.target.value, client_name: invForm.client_name || e.target.value })} placeholder="Client or Organization Name" className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Through (Contact Person)</label>
                <input type="text" required value={invForm.through_person} onChange={(e) => setInvForm({ ...invForm, through_person: e.target.value, client_name: e.target.value })} placeholder="Client Representative Name" className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Project Title</label>
                <input type="text" required value={invForm.project_title} onChange={(e) => setInvForm({ ...invForm, project_title: e.target.value })} placeholder="Project or Campaign Title" className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Client Email</label>
                <input type="email" value={invForm.client_email} onChange={(e) => setInvForm({ ...invForm, client_email: e.target.value })} placeholder="client@email.com" className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--bg-main)] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase text-[var(--text-dim)] font-bold">Invoice Line Items</span>
                <button
                  type="button"
                  onClick={() => setInvItems([...invItems, { service: "BRANDING", description: "", qty: 1, unitPrice: 0 }])}
                  className="text-[10px] font-mono text-[#c7cb2d] flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Row
                </button>
              </div>

              {invItems.map((row, idx) => (
                <div key={idx} className="space-y-1.5 pb-2 border-b border-[var(--border-subtle)]/40">
                  <div className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      type="text"
                      required
                      placeholder="Service Category"
                      value={row.service}
                      onChange={(e) => {
                        const copy = [...invItems];
                        copy[idx].service = e.target.value;
                        setInvItems(copy);
                      }}
                      className="col-span-5 bg-[var(--bg-card)] rounded-lg px-2 py-1.5 text-xs font-bold uppercase"
                    />
                    <input
                      type="number"
                      min="1"
                      value={row.qty}
                      onChange={(e) => {
                        const copy = [...invItems];
                        copy[idx].qty = Number(e.target.value);
                        setInvItems(copy);
                      }}
                      className="col-span-2 bg-[var(--bg-card)] rounded-lg px-2 py-1.5 text-xs text-center"
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="Cost ₦"
                      value={row.unitPrice || ""}
                      onChange={(e) => {
                        const copy = [...invItems];
                        copy[idx].unitPrice = Number(e.target.value);
                        setInvItems(copy);
                      }}
                      className="col-span-4 bg-[var(--bg-card)] rounded-lg px-2 py-1.5 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setInvItems(invItems.filter((_, i) => i !== idx))}
                      disabled={invItems.length === 1}
                      className="col-span-1 text-[var(--text-dim)] hover:text-red-400 flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Detailed description..."
                    value={row.description}
                    onChange={(e) => {
                      const copy = [...invItems];
                      copy[idx].description = e.target.value;
                      setInvItems(copy);
                    }}
                    className="w-full bg-[var(--bg-card)] rounded-lg px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[9px] font-mono uppercase text-[var(--text-dim)] mb-1">Discount (%)</label>
                <input type="number" min="0" max="100" step="0.5" value={invForm.discount_percent || ""} onChange={(e) => setInvForm({ ...invForm, discount_percent: Number(e.target.value) })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9px] font-mono uppercase text-[var(--text-dim)] mb-1">VAT (%)</label>
                <input type="number" step="0.5" value={invForm.vat_rate} onChange={(e) => setInvForm({ ...invForm, vat_rate: Number(e.target.value) })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[9px] font-mono uppercase text-[var(--text-dim)] mb-1">Upfront Terms (%)</label>
                <input type="number" min="0" max="100" value={(invForm as any).upfront_percent ?? 70} onChange={(e) => setInvForm({ ...invForm, upfront_percent: Math.min(100, Math.max(0, Number(e.target.value || 0))) } as any)} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--bg-main)] space-y-1 text-xs font-mono">
              <div className="flex justify-between text-[var(--text-muted)]">
                <span>Subtotal:</span>
                <span>₦{invSubtotal.toLocaleString()}</span>
              </div>
              {discountPct > 0 && (
                <div className="flex justify-between text-amber-400">
                  <span>Discount ({discountPct}%):</span>
                  <span>-₦{computedDiscountAmount.toLocaleString()}</span>
                </div>
              )}
              {Number(invForm.vat_rate) > 0 && (
                <div className="flex justify-between text-[#c7cb2d]">
                  <span>VAT ({invForm.vat_rate}%):</span>
                  <span>+₦{computedVat.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-[#c7cb2d] pt-1 border-t border-[var(--border-subtle)]">
                <span>Total Due:</span>
                <span>₦{computedInvoiceTotal.toLocaleString()}</span>
              </div>
            </div>

            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="flex-1 py-2.5 rounded-full bg-[var(--text-primary)] text-[var(--bg-main)] text-xs font-bold cursor-pointer">
                {editingInvoiceId ? "Save Invoice Changes" : "Generate Invoice"}
              </button>
              {editingInvoiceId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingInvoiceId(null);
                    setInvForm({ ...invForm, project_id: "", client_name: "", client_email: "", client_company: "", through_person: "", project_title: "", discount_percent: 0, upfront_percent: 70, payment_link: "", notes: "" } as any);
                    setInvItems([{ service: "", description: "", qty: 1, unitPrice: 0 }]);
                  }}
                  className="px-4 py-2.5 rounded-full bg-zinc-800 text-zinc-200 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 bg-[var(--bg-card)] p-5 rounded-3xl space-y-3">
            <h2 className="font-display text-base font-bold">Invoices</h2>
            <div className="space-y-3">
              {invoices.slice((invoicesPage - 1) * 6, invoicesPage * 6).map((inv) => {
                      const paid = Number(inv.amount_paid || (inv.status === "paid" ? inv.total_amount : 0));
                      const bal = Math.max(0, Number(inv.total_amount || 0) - paid);
                      return (
                        <div key={inv.id} className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/50 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-start">
                            <div className="sm:col-span-7 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] text-[#c7cb2d] font-bold shrink-0">
                                  {inv.invoice_no}
                                </span>
                                <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] break-words">
                                  {inv.client_company || inv.client_name}
                                </span>
                              </div>
                              <p className="text-xs text-[var(--text-muted)] leading-relaxed break-words">
                                {inv.project_title}
                              </p>
                            </div>

                            <div className="sm:col-span-5 sm:text-right font-mono shrink-0 space-y-0.5 bg-[var(--bg-card)]/50 sm:bg-transparent p-2.5 sm:p-0 rounded-xl">
                              <p className="text-sm font-bold text-[#c7cb2d]">
                                Total: ₦{Number(inv.total_amount || 0).toLocaleString()}
                              </p>
                              <p className="text-[10px] text-[var(--text-dim)]">
                                Subtotal: ₦{Number(inv.subtotal || 0).toLocaleString()} • VAT: ₦{Number(inv.vat_amount || 0).toLocaleString()}
                              </p>
                              <p className="text-[10px] text-[#c7cb2d] font-semibold">
                                Amount Paid: ₦{paid.toLocaleString()} • Balance Due: ₦{bal.toLocaleString()}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--border-subtle)]/50">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={
                                  "px-2 py-0.5 rounded text-[9px] font-mono uppercase font-bold " +
                                  (bal <= 0
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : paid > 0
                                    ? "bg-amber-500/20 text-amber-300"
                                    : "bg-[var(--bg-card)] text-[#c7cb2d]")
                                }
                              >
                                {bal <= 0 ? "PAID" : paid > 0 ? "PARTIALLY PAID" : inv.status || "UNPAID"}
                              </span>

                              <button
                                type="button"
                                onClick={() => {
                                  const origin = typeof window !== "undefined" ? window.location.origin : "https://studioslavie.com";
                                  const payUrl = origin + buildPayPortalPath(inv);
                                  navigator.clipboard.writeText(payUrl);
                                  showToast("Paystack Payment Link (70% / 100%) copied!");
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] hover:border-[#c7cb2d]/50 border border-transparent text-[10px] font-mono flex items-center gap-1 cursor-pointer transition"
                              >
                                <Link2 className="w-3 h-3 text-[#c7cb2d]" /> Payment Link
                              </button>

                              <a
                                href={buildPayPortalPath(inv)}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-1 rounded-lg bg-[var(--bg-card)] text-[10px] font-mono text-[var(--text-muted)] hover:text-[#c7cb2d] transition"
                              >
                                Open Portal ↗
                              </a>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {bal > 0 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleVerifyPaystackReferenceOnInvoice(inv)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px] font-mono uppercase cursor-pointer hover:bg-emerald-500 hover:text-black transition"
                                  >
                                    Confirm Paystack
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setReceiptModal({
                                        sourceType: "invoice",
                                        record: inv,
                                        amountToReceive: bal,
                                        paymentMethod: "Bank Transfer",
                                      })
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-[#c7cb2d] text-black font-bold text-[10px] font-mono uppercase cursor-pointer"
                                  >
                                    Receive Payment / Receipt
                                  </button>
                                </>
                              )}
                              {inv.status === "unpaid" && Number(inv.amount_paid || 0) <= 0 && !execViewOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingInvoiceId(inv.id);
                                    setInvForm({
                                      ...invForm,
                                      project_id: inv.project_id || "",
                                      client_name: inv.client_name || "",
                                      client_email: inv.client_email || "",
                                      client_company: inv.client_company || "",
                                      through_person: inv.through_person || inv.client_name || "",
                                      project_title: inv.project_title || "",
                                      due_date: inv.due_date ? String(inv.due_date).slice(0, 10) : "",
                                      discount_percent: Number(inv.discount_percent || 0),
                                      vat_rate: Number(inv.vat_rate || 0),
                                      upfront_percent: inv.upfront_percent !== undefined && inv.upfront_percent !== null ? Number(inv.upfront_percent) : 70,
                                      payment_link: inv.payment_link || "",
                                      notes: inv.notes || "",
                                    } as any);
                                    setInvItems(
                                      Array.isArray(inv.line_items) && inv.line_items.length > 0
                                        ? inv.line_items.map((it: any) => ({
                                            service: it.service || "",
                                            description: it.description || "",
                                            qty: Number(it.qty ?? it.quantity ?? 1),
                                            unitPrice: Number(it.unitPrice ?? it.unit_price ?? 0),
                                          }))
                                        : [{ service: "", description: "", qty: 1, unitPrice: 0 }]
                                    );
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[#c7cb2d] text-[10px] font-mono uppercase cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setPrintDoc({ type: "invoice", data: inv })}
                                className="px-2.5 py-1 rounded-lg bg-[var(--bg-card)] text-[10px] font-mono uppercase flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" /> Official PDF
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    {(activeTab === "billing" || activeTab === "invoices") && (<AdminPagination currentPage={invoicesPage} totalItems={invoices.length} pageSize={6} onPageChange={setInvoicesPage} itemLabel="invoices" />)}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: RECEIPTS PANEL (GENERATE FROM INVOICE OR MANUALLY) */}
      {activeTab === "receipts" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 print:hidden">
          <form onSubmit={(e) => { if (execViewOnly) { e.preventDefault(); alert("Executive Oversight Mode (View-Only): You have full visibility into Finance operations, but modifying financial records requires Finance clearance."); return; } return handleCreateManualReceipt(e); }} className="lg:col-span-4 bg-[var(--bg-card)] p-5 rounded-3xl space-y-3 h-fit border border-[var(--border-subtle)]/60">
            <h2 className="font-display text-base font-bold">Issue Official Receipt</h2>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Link to Invoice (Optional)</label>
              <select
                value={manualRct.linked_invoice_id}
                onChange={(e) => {
                  const id = e.target.value;
                  const inv = invoices.find((i) => i.id === id);
                  if (inv) {
                    const bal = Math.max(0, Number(inv.total_amount) - Number(inv.amount_paid || 0));
                    setManualRct({
                      ...manualRct,
                      linked_invoice_id: id,
                      client_name: inv.client_name,
                      client_company: inv.client_company || inv.client_name,
                      client_email: inv.client_email || "",
                      through_person: inv.through_person || inv.client_name,
                      project_title: inv.project_title,
                      total_contract_amount: String(inv.total_amount),
                      amount_received: String(bal > 0 ? bal : inv.total_amount),
                    });
                  } else {
                    setManualRct({ ...manualRct, linked_invoice_id: "" });
                  }
                }}
                className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs"
              >
                <option value="">-- Standalone / Manual Receipt --</option>
                {invoices.slice((invoicesPage - 1) * 6, invoicesPage * 6).map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_no} — {inv.client_company || inv.client_name} (₦{Number(inv.total_amount).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Organization (FOR)</label>
                <input type="text" required value={manualRct.client_company} onChange={(e) => setManualRct({ ...manualRct, client_company: e.target.value, client_name: manualRct.client_name || e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Through</label>
                <input type="text" required value={manualRct.through_person} onChange={(e) => setManualRct({ ...manualRct, through_person: e.target.value, client_name: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Project / Service Description</label>
              <input type="text" required value={manualRct.project_title} onChange={(e) => setManualRct({ ...manualRct, project_title: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs" />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Contract Total (₦)</label>
                <input type="number" required value={manualRct.total_contract_amount} onChange={(e) => setManualRct({ ...manualRct, total_contract_amount: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Amount Received (₦)</label>
                <input type="number" required value={manualRct.amount_received} onChange={(e) => setManualRct({ ...manualRct, amount_received: e.target.value })} className="w-full bg-[var(--bg-main)] rounded-xl px-3 py-2 text-xs font-mono" />
              </div>
            </div>

            <button type="submit" disabled={saving} className="w-full py-2.5 rounded-full bg-[#c7cb2d] text-black text-xs font-bold cursor-pointer">
              Generate & Print Receipt
            </button>
          </form>

          <div className="lg:col-span-8 bg-[var(--bg-card)] p-5 rounded-3xl space-y-3">
            <h2 className="font-display text-base font-bold">Issued Receipts</h2>
            <div className="space-y-2.5">
              {receipts.slice((receiptsPage - 1) * 6, receiptsPage * 6).map((rct) => (
                <div key={rct.id} className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/40 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-center">
                        <div className="sm:col-span-7 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--bg-card)] text-[#c7cb2d] font-bold shrink-0">
                              {rct.receipt_no}
                            </span>
                            <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] break-words">
                              {rct.client_company || rct.client_name}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-muted)] leading-relaxed break-words">
                            {rct.project_title}
                          </p>
                        </div>

                        <div className="sm:col-span-5 flex flex-wrap sm:justify-end items-center gap-3 shrink-0">
                          <div className="sm:text-right font-mono space-y-0.5">
                            <p className="text-sm font-bold text-[#c7cb2d]">
                              Received: ₦{Number(rct.amount_received || 0).toLocaleString()}
                            </p>
                            <p className="text-[10px] text-[var(--text-dim)]">
                              Contract: ₦{Number(rct.total_contract_amount || 0).toLocaleString()} • Balance Due: ₦{Number(rct.balance_remaining || 0).toLocaleString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setPrintDoc({ type: "receipt", data: rct })}
                            className="px-3 py-1.5 rounded-xl bg-[var(--bg-card)] text-xs font-mono uppercase flex items-center gap-1.5 cursor-pointer hover:bg-[#c7cb2d] hover:text-black font-bold shrink-0 transition"
                          >
                            <Printer className="w-3.5 h-3.5" /> Official PDF
                          </button>
                        </div>
                      </div>
                    ))}
                    {activeTab === "receipts" && (<AdminPagination currentPage={receiptsPage} totalItems={receipts.length} pageSize={6} onPageChange={setReceiptsPage} itemLabel="receipts" />)}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PAYROLL (SINGLE UNIFIED SYNC & GENERATE BUTTON + STRICT ROLE APPROVALS) */}
      
      {/* DIRECT EXPENSES LEDGER TAB */}
      {activeTab === "expenses" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleRecordDirectExpense}
            className="lg:col-span-5 p-6 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/60 space-y-4"
          >
            <h2 className="font-display text-lg font-bold">Record Expense</h2>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                EXPENSE TITLE
              </label>
              <input
                required
                value={directExpenseForm.title}
                onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, title: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                EXPENSE CATEGORY
              </label>
              <select
                value={directExpenseForm.category}
                onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, category: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
              >
                {VOUCHER_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__custom__">+ Custom Category</option>
              </select>
              {directExpenseForm.category === "__custom__" && (
                <input
                  required
                  value={directExpenseForm.custom_category}
                  onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, custom_category: e.target.value })}
                  placeholder="Custom category"
                  className="mt-2 w-full bg-[var(--bg-main)] border border-[#c7cb2d]/60 rounded-xl px-3.5 py-2 text-xs text-[var(--text-primary)]"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                  AMOUNT PAID (₦)
                </label>
                <input
                  type="number"
                  required
                  value={directExpenseForm.amount}
                  onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, amount: e.target.value })}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs font-mono font-bold text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                  DATE
                </label>
                <input
                  type="date"
                  required
                  value={directExpenseForm.expense_date}
                  onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, expense_date: e.target.value })}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs font-mono text-[var(--text-primary)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                  VENDOR / PAYEE
                </label>
                <input
                  value={directExpenseForm.vendor_name}
                  onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, vendor_name: e.target.value })}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                  PAYMENT METHOD
                </label>
                <select
                  value={directExpenseForm.payment_method}
                  onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, payment_method: e.target.value })}
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Corporate Card">Corporate Card</option>
                  <option value="POS / Cash">POS / Cash</option>
                  <option value="Direct Debit">Direct Debit</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                PROJECT REF
              </label>
              <input
                value={directExpenseForm.project_ref}
                onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, project_ref: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[var(--text-dim)] mb-1.5">
                NOTES
              </label>
              <textarea
                rows={2}
                value={directExpenseForm.notes}
                onChange={(e) => setDirectExpenseForm({ ...directExpenseForm, notes: e.target.value })}
                className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>

            {expenseNotice && <p className="text-xs font-mono text-[#c7cb2d] font-bold">{expenseNotice}</p>}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-full bg-white text-black hover:bg-[#c7cb2d] font-bold text-xs uppercase transition cursor-pointer"
            >
              {saving ? "Saving..." : "Save Expense"}
            </button>
          </form>

          {/* OUTFLOW LEDGER */}
          <div className="lg:col-span-7 p-6 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/60 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border-subtle)]/40 pb-3">
              <h3 className="font-display text-base font-bold">Recorded Direct Expenses</h3>
              <select
                value={expenseFilterCategory}
                onChange={(e) => {
                  setExpenseFilterCategory(e.target.value);
                  if (typeof setExpensesPage === "function") setExpensesPage(1);
                }}
                className="bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3 py-1.5 text-xs"
              >
                <option value="All Categories">All Categories</option>
                {VOUCHER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

                  {(() => {
              const allDirectExpensesOnly = (vouchers || []).filter((v: any) =>
                getVoucherStageMeta(v).isDirectExpense
              );
              const activeCatFilter = String(expenseFilterCategory || "All").trim();
              const filteredExp = allDirectExpensesOnly.filter((v: any) => {
                if (
                  !activeCatFilter ||
                  activeCatFilter === "All" ||
                  activeCatFilter === "ALL" ||
                  activeCatFilter === "All Categories"
                ) {
                  return true;
                }
                return String(v.category || "").trim().toLowerCase() === activeCatFilter.toLowerCase();
              });
              const totalDirectExpensesAll = allDirectExpensesOnly.reduce(
                (sum: number, item: any) =>
                  sum + (Number(String(item.amount || 0).replace(/[^0-9.-]+/g, "")) || 0),
                0
              );
              const totalDirectExpensesFiltered = filteredExp.reduce(
                (sum: number, item: any) =>
                  sum + (Number(String(item.amount || 0).replace(/[^0-9.-]+/g, "")) || 0),
                0
              );
              const pageIdx = typeof expensesPage === "number" ? expensesPage : 1;
              const pagedExp = filteredExp.slice((pageIdx - 1) * 6, pageIdx * 6);
                    return (
                      <>
                        {/* Direct Expenses Summary Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-1">
                          <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/50">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                              Total Direct Outflow (All)
                            </p>
                            <p className="font-mono text-base font-bold text-amber-300 mt-0.5">
                              ₦{totalDirectExpensesAll.toLocaleString()}.00
                            </p>
                            <p className="text-[10px] font-mono text-[var(--text-dim)]">
                              {allDirectExpensesOnly.length} total direct {allDirectExpensesOnly.length === 1 ? "entry" : "entries"}
                            </p>
                          </div>

                          <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[#c7cb2d]/30">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)] truncate">
                              {activeCatFilter === "All" || activeCatFilter === "ALL" || activeCatFilter === "All Categories"
                                ? "Filtered Category Spend (All)"
                                : activeCatFilter}
                            </p>
                            <p className="font-mono text-base font-bold text-[#c7cb2d] mt-0.5">
                              ₦{totalDirectExpensesFiltered.toLocaleString()}.00
                            </p>
                            <p className="text-[10px] font-mono text-[var(--text-dim)]">
                              {filteredExp.length} matching {filteredExp.length === 1 ? "entry" : "entries"}
                            </p>
                          </div>

                          <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/50">
                            <p className="text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                              Share of Direct Spend
                            </p>
                            <p className="font-display text-base font-bold text-[var(--text-primary)] mt-0.5">
                              {totalDirectExpensesAll > 0
                                ? Math.round((totalDirectExpensesFiltered / totalDirectExpensesAll) * 100)
                                : 0}%
                            </p>
                            <p className="text-[10px] font-mono text-[var(--text-dim)]">
                              Of total direct expenses
                            </p>
                          </div>
                        </div>
                  <div className="space-y-2.5">
                    {pagedExp.map((v: any) => {
                      const codeStr = v.voucher_no || v.voucher_code || "";
                      const isDirect =
                        String(v.staff_code || "") === "FIN-DIRECT" || String(codeStr).startsWith("LV-EXP");
                      const stageMeta = getVoucherStageMeta(v);
                      return (
                        <div
                          key={v.id}
                          className="p-4 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                              <span className={`px-2 py-0.5 rounded-full font-bold ${stageMeta.badgeClass}`}>
                                {stageMeta.label}
                              </span>
                              {!isDirect && codeStr && (
                                <span className="text-[var(--text-dim)]">{codeStr}</span>
                              )}
                              <span className="text-[var(--text-muted)]">{v.category}</span>
                            </div>
                            <h4 className="font-display text-sm font-bold truncate">{v.title}</h4>
                            <p className="text-xs text-[var(--text-muted)] truncate">
                              {v.staff_name} • {v.payment_method || "Bank Transfer"}
                            </p>
                            
                          </div>
                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[var(--text-primary)] block">
                              -₦{Number(v.amount || 0).toLocaleString()}
                            </span>
                              
                            </div>
                            
                          </div>
                        </div>
                      );
                    })}
                    {filteredExp.length === 0 && (
                      <p className="text-xs text-[var(--text-muted)] py-10 text-center">
                        No expenses recorded in this filter yet.
                      </p>
                    )}
                  </div>
                  {activeTab === "expenses" && (<AdminPagination currentPage={expensesPage} totalItems={filteredExp.length} pageSize={6} onPageChange={setExpensesPage} itemLabel="expenses" />)}
                </>
              );
            })()}
          </div>
        </div>
      )}

      {activeTab === "vouchers" && (
          <div className="p-6 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/60">
            <FinanceVouchersApprovalPanel
              vouchers={vouchers || []}
              currentUser={typeof currentStaff !== "undefined" ? currentStaff : null}
              onUpdateVoucher={(updated) => {
                setVouchers((prev: any[]) =>
                  prev.map((item: any) => (item.id === updated.id ? { ...item, ...updated } : item))
                );
              }}
              onReuseAsExpense={(item) => {
                setDirectExpForm({
                  title: item.title || "",
                  category: item.category || VOUCHER_CATEGORIES[0],
                  amount: String(item.amount || ""),
                  date: new Date().toISOString().slice(0, 10),
                  vendor: String(item.staff_name || "").replace(/^\[DIRECT\]\s*/, ""),
                  payment_method: item.payment_method || "Bank Transfer",
                  project_ref: "",
                  notes: cleanVoucherNotes(item),
                });
                setActiveTab("expenses" as any);
              }}
            />
          </div>
        )}

        {activeTab === "payroll" && (() => {
          // Deduplicate display list per staff_code for the selected month as a visual safeguard
          const rawMonthRows = payrollList.filter((p) => p.pay_period === payPeriod);
          const monthMap = new Map<string, any>();
          for (const r of rawMonthRows) {
            const key = String(r.staff_code || r.staff_id || r.id).toUpperCase().trim();
            const prev = monthMap.get(key);
            if (!prev || r.status === "disbursed" || (r.status === "approved" && prev.status !== "disbursed")) {
              monthMap.set(key, r);
            }
          }
          const monthRows = Array.from(monthMap.values());

          const pendingMonthRows = monthRows.filter(
            (p) =>
              p.status !== "approved" &&
              p.status !== "disbursed" &&
              !(p.hr_status === "approved" && p.strategist_status === "approved")
          );
          const approvedWaitingDisburseRows = monthRows.filter(
            (p) =>
              p.status !== "disbursed" &&
              (p.status === "approved" || (p.hr_status === "approved" && p.strategist_status === "approved"))
          );
          const disbursedMonthRows = monthRows.filter((p) => p.status === "disbursed");

          // Summary financial calculations for selected month
          const monthBasicTotal = monthRows.reduce((s, r) => s + Number(r.basic_salary || 0), 0);
          const monthBonusTotal = monthRows.reduce((s, r) => s + Number(r.bonuses || 0), 0);
          const monthGrossRaised = monthBasicTotal + monthBonusTotal;
          const monthReliefTotal = monthRows.reduce((s, r) => s + Number(r.tax_relief_applied || 0), 0);
          const monthNetTotal = monthRows.reduce((s, r) => s + Number(r.net_pay || 0), 0);

          const totalNetToBeDisbursed = monthRows
            .filter((r) => r.status !== "disbursed")
            .reduce((s, r) => s + Number(r.net_pay || 0), 0);

          const approvedNetReadyNow = approvedWaitingDisburseRows.reduce(
            (s, r) => s + Number(r.net_pay || 0),
            0
          );

          const totalNetDisbursed = disbursedMonthRows.reduce(
            (s, r) => s + Number(r.net_pay || 0),
            0
          );

          const disbursedPayeTotal = disbursedMonthRows.reduce(
            (s, r) => s + Number(r.paye_tax || 0),
            0
          );
          const projectedPayeTotal = monthRows.reduce(
            (s, r) => s + Number(r.paye_tax || 0),
            0
          );

          // All-time cumulative payroll raised across all months
          const allTimePayrollRaised = payrollList.reduce(
            (s, r) => s + Number(r.basic_salary || 0) + Number(r.bonuses || 0),
            0
          );

          return (
            <div className="space-y-4 print:hidden">
              {/* TOP HEADER & ACTION BAR */}
              <div className="bg-[var(--bg-card)] px-5 py-4 rounded-3xl flex flex-wrap items-center justify-between gap-4 border border-[var(--border-subtle)]/50">
                <div>
                  <h2 className="font-display text-base font-bold">Monthly Payroll — {payPeriod}</h2>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {monthRows.length} Staff Listed • {disbursedMonthRows.length} Disbursed • {approvedWaitingDisburseRows.length} Approved (Awaiting Payout) • {pendingMonthRows.length} Pending Approval
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="month"
                    value={payPeriod}
                    onChange={(e) => setPayPeriod(e.target.value)}
                    className="bg-[var(--bg-main)] rounded-xl px-3 py-1.5 text-xs font-mono border border-[var(--border-subtle)]/60"
                  />
                  <button
                    type="button"
                    onClick={handleSyncAndGeneratePayroll}
                    disabled={saving}
                    className="px-3.5 py-2 rounded-full bg-[var(--bg-main)] border border-[var(--border-subtle)] hover:border-[#c7cb2d] text-[var(--text-primary)] text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    title="Adds any missing staff and updates unapproved rows without creating duplicates"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${saving ? "animate-spin" : ""}`} />
                    <span>{monthRows.length > 0 ? `Sync Missing / Update ${payPeriod}` : `Generate ${payPeriod} Payroll`}</span>
                  </button>

                  {pendingMonthRows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleApproveMonthPayroll}
                      disabled={saving}
                      className="px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-bold cursor-pointer hover:brightness-110 transition"
                    >
                      Approve Payroll ({pendingMonthRows.length})
                    </button>
                  )}

                  {approvedWaitingDisburseRows.length > 0 && (
                    <button
                      type="button"
                      onClick={handleDisburseMonthPayroll}
                      disabled={saving}
                      className="px-4 py-2 rounded-full bg-[#c7cb2d] text-black text-xs font-bold cursor-pointer hover:brightness-110 transition"
                    >
                      Disburse Salaries ({approvedWaitingDisburseRows.length})
                    </button>
                  )}
                </div>
              </div>

              {/* PAYROLL SUMMARY & TOTALS CARDS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="p-4 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/60 space-y-1">
                  <p className="text-[10px] font-mono uppercase text-[var(--text-dim)]">
                    Total Payroll Raised ({payPeriod})
                  </p>
                  <p className="font-mono text-xl font-bold text-[var(--text-primary)]">
                    ₦{monthGrossRaised.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-mono text-[var(--text-muted)]">
                    Net Payroll: ₦{monthNetTotal.toLocaleString()} • All-Time: ₦{allTimePayrollRaised.toLocaleString()}
                  </p>
                </div>

                <div className="p-4 rounded-3xl bg-[var(--bg-card)] border border-amber-500/30 space-y-1">
                  <p className="text-[10px] font-mono uppercase text-amber-300">
                    Total to be Disbursed ({payPeriod})
                  </p>
                  <p className="font-mono text-xl font-bold text-amber-300">
                    ₦{totalNetToBeDisbursed.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-mono text-[var(--text-muted)]">
                    Approved & Ready Now: ₦{approvedNetReadyNow.toLocaleString()} ({approvedWaitingDisburseRows.length} staff)
                  </p>
                </div>

                <div className="p-4 rounded-3xl bg-[var(--bg-card)] border border-[#c7cb2d]/40 space-y-1">
                  <p className="text-[10px] font-mono uppercase text-[#c7cb2d]">
                    Total Disbursed • Paid ({payPeriod})
                  </p>
                  <p className="font-mono text-xl font-bold text-[#c7cb2d]">
                    ₦{totalNetDisbursed.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-mono text-[var(--text-muted)]">
                    {disbursedMonthRows.length} of {monthRows.length} staff salaries paid
                  </p>
                </div>

                <div className="p-4 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-subtle)]/60 space-y-1">
                  <p className="text-[10px] font-mono uppercase text-[var(--text-dim)]">
                    PAYE Tax ({payPeriod})
                  </p>
                  <p className="font-mono text-xl font-bold text-emerald-400">
                    ₦{disbursedPayeTotal.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-mono text-[var(--text-muted)]">
                    Active after payout • Projected Full Month: ₦{projectedPayeTotal.toLocaleString()}
                  </p>
                </div>
              </div>

              {/* PAYROLL TABLE + FOOTER SUM TOTALS */}
              <div className="bg-[var(--bg-card)] p-5 rounded-3xl overflow-x-auto border border-[var(--border-subtle)]/50">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[10px] font-mono uppercase text-[var(--text-dim)]">
                      <th className="py-2.5 px-2">Staff</th>
                      <th className="py-2.5 px-2">Bank</th>
                      <th className="py-2.5 px-2">Onboarded Salary (₦)</th>
                      <th className="py-2.5 px-2">Bonus (₦)</th>
                      <th className="py-2.5 px-2">Tax Relief</th>
                      <th className="py-2.5 px-2">PAYE Tax</th>
                      <th className="py-2.5 px-2">Net Pay (₦)</th>
                      <th className="py-2.5 px-2">Status</th>
                      <th className="py-2.5 px-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]/40">
                    {monthRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-xs text-[var(--text-muted)]">
                          No payroll entries generated for {payPeriod} yet. Click "Generate {payPeriod} Payroll" above to load staff salaries.
                        </td>
                      </tr>
                    ) : (
                      monthRows.map((pr) => {
                        const isDisbursed = pr.status === "disbursed";
                        const isApproved =
                          isDisbursed ||
                          pr.status === "approved" ||
                          (pr.hr_status === "approved" && pr.strategist_status === "approved");

                        return (
                          <tr key={pr.id}>
                            <td className="py-3 px-2">
                              <p className="font-bold">{pr.staff_name}</p>
                              <p className="text-[10px] font-mono text-[#c7cb2d]">
                                {pr.staff_code} • {pr.pay_period}
                              </p>
                            </td>
                            <td className="py-3 px-2 text-[11px]">
                              <p className="font-medium">{pr.bank_account_name}</p>
                              <p className="text-[10px] font-mono text-[var(--text-muted)]">
                                {pr.bank_name} • {pr.bank_account_no}
                              </p>
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                defaultValue={pr.basic_salary}
                                disabled={isApproved}
                                onBlur={(e) =>
                                  handleRecalculatePayrollRow(
                                    pr,
                                    Number(e.target.value),
                                    Number(pr.bonuses || 0)
                                  )
                                }
                                className="w-24 bg-[var(--bg-main)] rounded-lg px-2 py-1 text-xs font-mono border border-[var(--border-subtle)] disabled:opacity-60"
                              />
                            </td>
                            <td className="py-3 px-2">
                              <input
                                type="number"
                                defaultValue={pr.bonuses || 0}
                                disabled={isApproved}
                                onBlur={(e) =>
                                  handleRecalculatePayrollRow(
                                    pr,
                                    Number(pr.basic_salary),
                                    Number(e.target.value)
                                  )
                                }
                                className="w-20 bg-[var(--bg-main)] rounded-lg px-2 py-1 text-xs font-mono border border-[var(--border-subtle)] disabled:opacity-60"
                              />
                            </td>
                            <td className="py-3 px-2 font-mono text-[var(--text-muted)]">
                              {Number(pr.tax_relief_applied) > 0
                                ? `₦${Number(pr.tax_relief_applied).toLocaleString()}`
                                : "₦0"}
                            </td>
                            <td className="py-3 px-2 font-mono text-amber-400">
                              {!isDisbursed
                                ? "₦0 (Until Paid)"
                                : Number(pr.paye_tax) === 0
                                ? "₦0"
                                : `-₦${Number(pr.paye_tax).toLocaleString()}`}
                            </td>
                            <td className="py-3 px-2 font-mono font-bold text-[#c7cb2d]">
                              ₦{Number(pr.net_pay).toLocaleString()}
                            </td>
                            <td className="py-3 px-2">
                              {isDisbursed ? (
                                <span className="px-2 py-0.5 rounded-md bg-[#c7cb2d]/20 text-[#c7cb2d] border border-[#c7cb2d]/40 text-[9px] font-mono uppercase font-bold">
                                  Disbursed • Paid
                                </span>
                              ) : isApproved ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[9px] font-mono uppercase font-bold">
                                  Approved
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[9px] font-mono uppercase font-bold">
                                  Pending
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right">
                              <div className="flex flex-wrap items-center justify-end gap-1.5">
                                {!isApproved && (
                                  <button
                                    type="button"
                                    onClick={() => handleApproveSinglePayrollRow(pr)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold text-[9px] font-mono uppercase cursor-pointer hover:bg-emerald-500 hover:text-black transition"
                                  >
                                    Approve
                                  </button>
                                )}
                                {isApproved && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setPrintDoc({ type: "payslip", data: pr })}
                                      className="px-2 py-1 rounded-lg bg-[var(--bg-main)] text-[var(--text-primary)] text-[9px] font-mono uppercase flex items-center gap-1 cursor-pointer"
                                    >
                                      <FileCheck className="w-3 h-3 text-[#c7cb2d]" /> Payslip
                                    </button>
                                    {!isDisbursed && (
                                      <button
                                        type="button"
                                        onClick={() => handleDisbursePayrollRow(pr.id)}
                                        className="px-2.5 py-1 rounded-lg bg-[#c7cb2d] text-black font-bold text-[9px] font-mono uppercase cursor-pointer hover:brightness-110 transition"
                                      >
                                        Disburse
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {monthRows.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-[var(--border-subtle)] font-mono text-xs bg-[var(--bg-main)]/50">
                        <td colSpan={2} className="py-3 px-2 font-bold text-[var(--text-primary)]">
                          TOTAL ({monthRows.length} STAFF • {payPeriod})
                        </td>
                        <td className="py-3 px-2 font-bold text-[var(--text-primary)]">
                          ₦{monthBasicTotal.toLocaleString()}
                        </td>
                        <td className="py-3 px-2 font-bold text-[var(--text-primary)]">
                          ₦{monthBonusTotal.toLocaleString()}
                        </td>
                        <td className="py-3 px-2 font-bold text-[var(--text-muted)]">
                          ₦{monthReliefTotal.toLocaleString()}
                        </td>
                        <td className="py-3 px-2 font-bold text-amber-400">
                          -₦{disbursedPayeTotal.toLocaleString()}
                        </td>
                        <td className="py-3 px-2 font-bold text-[#c7cb2d] text-sm">
                          ₦{monthNetTotal.toLocaleString()}
                        </td>
                        <td colSpan={2} className="py-3 px-2 text-right text-[10px] text-[var(--text-muted)]">
                          To Disburse: <strong className="text-amber-300">₦{totalNetToBeDisbursed.toLocaleString()}</strong> • Paid: <strong className="text-[#c7cb2d]">₦{totalNetDisbursed.toLocaleString()}</strong>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          );
        })()}

        {/* TAB 6: TAX & STAFF TAX RELIEFS */}
      {activeTab === "tax" && (
        <TaxComplianceSuite execViewOnly={execViewOnly} />
      )}

      
      {/* MODAL: CUSTOM STUDIO PAYSTACK PAYMENT CONFIRMATION */}
      {paystackModal && (() => {
        const inv = paystackModal.invoice;
        const totalAmt = Number(inv.total_amount || 0);
        const paidSoFar = Number(inv.amount_paid || 0);
        const bal = Math.max(0, totalAmt - paidSoFar);
        const seventyAmt = Math.round(totalAmt * 0.7);
        const canPickSeventy = paidSoFar === 0 && bal > 0;
        const projectedBalance = Math.max(0, bal - Number(paystackModal.amountNaira || 0));

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 print:hidden">
            <form
              onSubmit={handleConfirmPaystackModalSubmit}
              className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-3xl p-6 w-full max-w-md space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#c7cb2d] font-bold">
                    Paystack Payment Confirmation
                  </span>
                  <h3 className="font-display text-base font-bold mt-0.5">
                    {inv.invoice_no} — {inv.client_company || inv.client_name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPaystackModal(null)}
                  className="p-1.5 rounded-full bg-[var(--bg-main)] text-[var(--text-muted)] hover:text-white cursor-pointer"
                >
                  <span className="text-xs font-bold leading-none">✕</span>
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-[var(--bg-main)] border border-[var(--border-subtle)]/50 grid grid-cols-3 gap-2 text-center font-mono text-xs">
                <div>
                  <p className="text-[9px] uppercase text-[var(--text-dim)]">Invoice Total</p>
                  <p className="font-bold text-white mt-0.5">₦{totalAmt.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-[var(--text-dim)]">Already Paid</p>
                  <p className="font-bold text-emerald-400 mt-0.5">₦{paidSoFar.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-[9px] uppercase text-[#c7cb2d]">Balance Due</p>
                  <p className="font-bold text-[#c7cb2d] mt-0.5">₦{bal.toLocaleString()}</p>
                </div>
              </div>

              {canPickSeventy && (
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)]">
                    Select Payment Tier
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPaystackModal({
                          ...paystackModal,
                          tier: "deposit_70",
                          amountNaira: seventyAmt,
                        })
                      }
                      className={
                        "p-3 rounded-2xl border text-left transition cursor-pointer " +
                        (paystackModal.tier === "deposit_70"
                          ? "bg-[#c7cb2d]/15 border-[#c7cb2d] text-white"
                          : "bg-[var(--bg-main)] border-[var(--border-subtle)]/60 text-[var(--text-muted)]")
                      }
                    >
                      <p className="text-[10px] font-mono uppercase font-bold text-[#c7cb2d]">
                        70% Advance
                      </p>
                      <p className="font-mono text-sm font-bold mt-1">
                        ₦{seventyAmt.toLocaleString()}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPaystackModal({
                          ...paystackModal,
                          tier: "full_100",
                          amountNaira: bal,
                        })
                      }
                      className={
                        "p-3 rounded-2xl border text-left transition cursor-pointer " +
                        (paystackModal.tier === "full_100"
                          ? "bg-emerald-500/15 border-emerald-500 text-white"
                          : "bg-[var(--bg-main)] border-[var(--border-subtle)]/60 text-[var(--text-muted)]")
                      }
                    >
                      <p className="text-[10px] font-mono uppercase font-bold text-emerald-400">
                        100% Full Payment
                      </p>
                      <p className="font-mono text-sm font-bold mt-1">
                        ₦{bal.toLocaleString()}
                      </p>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">
                  Paystack Transaction Reference *
                </label>
                <input
                  required
                  value={paystackModal.reference}
                  onChange={(e) =>
                    setPaystackModal({ ...paystackModal, reference: e.target.value })
                  }
                  placeholder="e.g. LV-LSBRANDS112602-..."
                  className="w-full bg-[var(--bg-main)] border border-[var(--border-subtle)]/60 rounded-xl px-3.5 py-2.5 text-xs font-mono text-[var(--text-primary)] focus:outline-none focus:border-[#c7cb2d]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-mono uppercase text-[#c7cb2d] mb-1">
                  Confirmed Amount Paid (₦) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={paystackModal.amountNaira || ""}
                  onChange={(e) =>
                    setPaystackModal({
                      ...paystackModal,
                      amountNaira: Number(e.target.value),
                    })
                  }
                  className="w-full bg-[var(--bg-main)] border border-[#c7cb2d]/50 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold text-[#c7cb2d] focus:outline-none"
                />
                <p className="text-[10px] font-mono text-[var(--text-muted)] mt-1">
                  Remaining Balance After Confirmation: <strong className="text-white">₦{projectedBalance.toLocaleString()}</strong>
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaystackModal(null)}
                  className="px-4 py-2 rounded-full bg-[var(--bg-main)] text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-full bg-[#c7cb2d] text-black text-xs font-bold cursor-pointer hover:brightness-110 transition"
                >
                  {saving ? "Confirming..." : "Confirm & Issue Receipt"}
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {receiptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 print:hidden">
          <form onSubmit={(e) => { if (execViewOnly) { e.preventDefault(); alert("Executive Oversight Mode (View-Only): You have full visibility into Finance operations, but modifying financial records requires Finance clearance."); return; } return handleConfirmPaymentAndReceipt(e); }} className="bg-[var(--bg-card)] border border-[var(--border-subtle)] rounded-3xl p-6 w-full max-w-md space-y-4">
            <h3 className="font-display text-base font-bold">Process Payment & Official Receipt</h3>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--text-dim)] mb-1">Amount Received Now (₦)</label>
              <input type="number" required min="1" value={receiptModal.amountToReceive} onChange={(e) => setReceiptModal({ ...receiptModal, amountToReceive: Number(e.target.value) })} className="w-full bg-[var(--bg-main)] rounded-xl px-3.5 py-2.5 text-sm font-mono" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReceiptModal(null)} className="px-4 py-2 rounded-full bg-[var(--bg-main)] text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-full bg-[#c7cb2d] text-black text-xs font-bold cursor-pointer">Issue Receipt</button>
            </div>
          </form>
        </div>
      )}

      {printDoc && (
        <OfficialDocumentModal type={printDoc.type} data={printDoc.data} onClose={() => setPrintDoc(null)} />
      )}
    </div>
      <VoucherActionModals
        activeVoucher={activeVoucherModal}
        modalMode={voucherModalMode}
        onClose={() => {
          setActiveVoucherModal(null);
          setVoucherModalMode(null);
        }}
        onVoucherUpdated={(updated) => {
          if (typeof setVouchers === "function") {
            setVouchers((prev: any[]) =>
              prev.map((v: any) => (v.id === updated.id ? { ...v, ...updated } : v))
            );
          }
        }}
      />
    </div>
  );
}