"use client";

import * as React from "react";
import { Printer, Download, ArrowLeft, X, Loader2 } from "lucide-react";

interface OfficialDocProps {
  type: "invoice" | "receipt" | "payslip" | "quote";
  data: any;
  onClose: () => void;
}

// Strip internal Staff IDs like "(LS-01)" so external clients never see staff codes
function stripStaffId(raw?: string | null): string {
  if (!raw) return "Authorized Signatory";
  return (
    raw
      .replace(/\s*\(\s*LS-[^)]+\)/gi, "")
      .replace(/\bLS-\d+\b/gi, "")
      .trim() || "Authorized Signatory"
  );
}

export default function OfficialDocumentModal({ type, data, onClose }: OfficialDocProps) {
  const pagesRef = React.useRef<HTMLDivElement>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = React.useState(false);
  const [isPrintingPdf, setIsPrintingPdf] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!data) return null;

  const formatDate = (d?: string) => {
    const dt = d ? new Date(d) : new Date();
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  };

  const docNo =
    type === "invoice"
      ? data.invoice_no || "LS/INV/2026/01"
      : type === "receipt"
      ? data.receipt_no || "LS/RCT/2026/01"
      : type === "quote"
      ? data.quote_no || "LS/QT/2026/01"
      : `PAY/${data.pay_period || "2026"}/${data.staff_code || "01"}`;

  const docDate = formatDate(data.issue_date || data.created_at);

  const combinedText = `${data.project_title || ""} ${data.service_category || ""} ${
    Array.isArray(data.line_items)
      ? data.line_items.map((i: any) => `${i.service || ""} ${i.description || ""}`).join(" ")
      : ""
  }`.toLowerCase();

  const isEventProject =
    combinedText.includes("event") ||
    combinedText.includes("stage") ||
    combinedText.includes("scenography") ||
    combinedText.includes("walkway") ||
    combinedText.includes("rigging") ||
    combinedText.includes("hall") ||
    combinedText.includes("summit") ||
    combinedText.includes("gala") ||
    combinedText.includes("conference");

  const totalAmount = Number(data.total_amount || 0);
  const subtotalAmount = Number(data.subtotal || totalAmount);
  const discountAmount = Number(data.discount_amount || 0);
  const vatAmount = Number(data.vat_amount || 0);
  const paidOnInvoice = Number(data.amount_paid || 0);
  const balanceOnInvoice = Math.max(0, totalAmount - paidOnInvoice);

  const rawUpfront = data.upfront_percent;
  const upfrontPercent =
    rawUpfront !== undefined && rawUpfront !== null && rawUpfront !== ""
      ? Math.min(100, Math.max(0, Number(rawUpfront)))
      : 70;
  const balancePercent = Math.max(0, 100 - upfrontPercent);
  const upfrontAmount = Math.round((totalAmount * upfrontPercent) / 100);
  const balanceMilestoneAmount = Math.max(0, totalAmount - upfrontAmount);

  const docBadgeTitle =
    type === "invoice"
      ? "COMMERCIAL INVOICE"
      : type === "receipt"
      ? "OFFICIAL PAYMENT RECEIPT"
      : type === "quote"
      ? "PROJECT QUOTATION"
      : "REMUNERATION PAYSLIP";

  // Paginate invoice/quote line items into clean A4 pages
  const lineItems: any[] = Array.isArray(data.line_items) ? data.line_items : [];
  type PageChunk = { items: any[]; showSummary: boolean };
  const invoicePages: PageChunk[] = [];

  if (type === "invoice" || type === "quote") {
    if (lineItems.length <= 6) {
      invoicePages.push({ items: lineItems, showSummary: true });
    } else {
      // Page 1 holds 9 items comfortably with clean bottom margin above footer
      invoicePages.push({ items: lineItems.slice(0, 9), showSummary: false });
      let cursor = 9;
      while (cursor < lineItems.length) {
        const remaining = lineItems.length - cursor;
        if (remaining <= 8) {
          // Fits items + summary + payment boxes on the final page
          invoicePages.push({ items: lineItems.slice(cursor), showSummary: true });
          cursor = lineItems.length;
        } else {
          // Full continuation page (up to 12 items)
          invoicePages.push({ items: lineItems.slice(cursor, cursor + 12), showSummary: false });
          cursor += 12;
        }
      }
      if (!invoicePages[invoicePages.length - 1].showSummary) {
        invoicePages.push({ items: [], showSummary: true });
      }
    }
  } else {
    invoicePages.push({ items: [], showSummary: true });
  }

  const totalPages = invoicePages.length;

  const buildPdfInstance = async () => {
    const container = pagesRef.current;
    if (!container) return null;

    const html2canvasMod = await import("html2canvas");
    const html2canvas = (html2canvasMod as any).default || html2canvasMod;
    const jsPdfMod = await import("jspdf");
    const JsPDF = (jsPdfMod as any).jsPDF || (jsPdfMod as any).default;

    const pageNodes = Array.from(
      container.querySelectorAll(".lavie-a4-page")
    ) as HTMLElement[];

    if (!pageNodes.length) return null;

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }

    const pdf = new JsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

    for (let i = 0; i < pageNodes.length; i++) {
      const canvas = await html2canvas(pageNodes[i], {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        width: 794,
        height: 1122,
        windowWidth: 794,
        windowHeight: 1122,
        scrollX: 0,
        scrollY: 0,
        onclone: (clonedDoc: Document) => {
          clonedDoc.querySelectorAll(".lavie-a4-page").forEach((el) => {
            const node = el as HTMLElement;
            node.style.boxShadow = "none";
            node.style.margin = "0";
          });
          clonedDoc.querySelectorAll('[data-pdf-badge="true"]').forEach((el) => {
            const node = el as HTMLElement;
            const style = clonedDoc.defaultView?.getComputedStyle(node);
            const pt = parseFloat(style?.paddingTop || "8");
            const pb = parseFloat(style?.paddingBottom || "8");
            node.style.lineHeight = "1";
            node.style.paddingTop = `${Math.max(1, pt - 3)}px`;
            node.style.paddingBottom = `${pb + 4}px`;
          });
        },
      });

      const imgData = canvas.toDataURL("image/jpeg", 0.98);
      if (i > 0) pdf.addPage("a4", "portrait");
      pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
    }

    return pdf;
  };

  const handleDownloadPdf = async () => {
    try {
      setIsDownloadingPdf(true);
      const pdf = await buildPdfInstance();
      if (!pdf) {
        window.print();
        return;
      }
      const safeName = String(docNo || "Lavie-Studios-Document").replace(/[^a-zA-Z0-9_-]+/g, "-");
      pdf.save(`${safeName}.pdf`);
    } catch (err) {
      console.error("Auto-PDF download failed, falling back to print:", err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrintPdf = async () => {
    try {
      setIsPrintingPdf(true);
      const pdf = await buildPdfInstance();
      if (!pdf) {
        window.print();
        return;
      }

      const blob = pdf.output("blob");
      const blobUrl = URL.createObjectURL(blob);

      const iframe = document.createElement("iframe");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.src = blobUrl;

      iframe.onload = () => {
        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            window.open(blobUrl, "_blank");
          }
          setTimeout(() => {
            if (document.body.contains(iframe)) document.body.removeChild(iframe);
            URL.revokeObjectURL(blobUrl);
          }, 60000);
        }, 250);
      };

      document.body.appendChild(iframe);
    } catch (err) {
      console.error("PDF print failed, falling back to browser print:", err);
      window.print();
    } finally {
      setIsPrintingPdf(false);
    }
  };

  const renderHeaderBanner = () => (
    <div className="w-full" style={{ backgroundColor: "#000000" }}>
      <svg
        viewBox="0 0 595.28 138.31"
        className="w-full h-auto block"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect width="595.28" height="138.31" fill="#000000" />
        <text x="56" y="66" fill="#ffffff" fontFamily="Inter, Arial, Helvetica, sans-serif">
          <tspan fontSize="17.5" fontWeight="800" letterSpacing="0.2">
            LAVIE STUDIOS LTD
          </tspan>
          <tspan dx="8" fontSize="10.5" fontWeight="400" letterSpacing="0.8" fill="#e4e4e7">
            (RC - 9210438)
          </tspan>
        </text>
        <text
          x="56"
          y="84"
          fill="#e4e4e7"
          fontFamily="Inter, Arial, Helvetica, sans-serif"
          fontSize="9"
          fontWeight="400"
          letterSpacing="0.15"
        >
          Along Old Ogbomoso-Ilorin Road, Yoaco Area,
        </text>
        <text
          x="56"
          y="96"
          fill="#e4e4e7"
          fontFamily="Inter, Arial, Helvetica, sans-serif"
          fontSize="9"
          fontWeight="400"
          letterSpacing="0.15"
        >
          Ogbomoso, Oyo State, Nigeria
        </text>
        <text x="56" y="114" fill="#ffffff" fontFamily="Inter, Arial, Helvetica, sans-serif" fontSize="8.8">
          <tspan fontWeight="700" letterSpacing="0.4">
            DIRECTORS:
          </tspan>
          <tspan dx="6" fontWeight="400" letterSpacing="0.35" fill="#e4e4e7">
            S. I. AYEGBOYIN, O. T. ADEGBOYE, B. O. ADEGBOYEGA
          </tspan>
        </text>

        {/* Exact 4-Polygon Geometric Emblem */}
        <g transform="translate(450, 46)">
          <polygon
            points="49.73,34.65 43.84,42.12 41.32,45.32 33.19,55.64 30.67,58.84 25.34,65.60 24.38,65.60 19.06,58.84 16.54,55.64 8.41,45.32 5.89,42.12 0.00,34.65"
            fill="#c7cc2e"
          />
          <polygon
            points="80.90,30.67 32.93,30.67 38.26,23.91 40.78,20.70 48.91,10.39 51.43,7.18 56.92,0.22 62.40,7.18 64.93,10.39 73.05,20.70 75.58,23.91"
            fill="#deb58c"
          />
          <polygon
            points="24.15,30.67 0.00,30.67 0.00,0.00 5.66,7.18 8.18,10.39 16.31,20.70 18.83,23.91"
            fill="#f5a10a"
          />
          <polygon
            points="54.52,34.64 80.90,34.64 80.90,42.12 63.20,42.12 63.20,45.32 80.90,45.32 80.90,55.64 63.20,55.64 63.20,58.84 80.90,58.84 80.90,65.60 30.46,65.60 35.78,58.84 38.31,55.64 46.44,45.32 48.96,42.12"
            fill="#e65230"
          />
        </g>
      </svg>
    </div>
  );

  const renderContinuationHeader = () => <div className="w-full pt-12" />;

  const renderFooter = (pageNum: number) => (
    <div className="w-full shrink-0 pt-4">
      
      <svg
        viewBox="0 0 595.28 94.63"
        className="w-full h-auto block"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect x="36" y="0" width="523.28" height="58.63" fill="#000000" />
        <text
          x="98.16"
          y="35.07"
          fill="#ffffff"
          fontFamily="Inter, Arial, Helvetica, sans-serif"
          fontSize="18"
          fontWeight="700"
        >
          +234 (0) 707 3725 374
        </text>
        <text
          x="328.96"
          y="30.68"
          fill="#ffffff"
          fontFamily="Inter, Arial, Helvetica, sans-serif"
          fontSize="18"
          fontWeight="700"
          letterSpacing="-0.5"
        >
          studioslavie.com
        </text>
        <text
          x="328.96"
          y="43.08"
          fill="#ffffff"
          fontFamily="Inter, Arial, Helvetica, sans-serif"
          fontSize="12"
          fontWeight="400"
        >
          info@studioslavie.com
        </text>
      </svg>
    </div>
  );

  const renderLineItemsTable = (items: any[]) => (
    <table className="w-full border-collapse text-[11.5px]">
      <thead>
        <tr
          className="font-bold uppercase tracking-wider text-[10.5px]"
          style={{
            borderTop: "1.5px solid #b8c810",
            borderBottom: "1.5px solid #b8c810",
            backgroundColor: "#fafafa",
            color: "#27272a",
          }}
        >
          <th className="py-2.5 px-3 text-left w-[20%]">Service</th>
          <th className="py-2.5 px-3 text-left w-[40%]">Deliverable & Scope</th>
          <th className="py-2.5 px-2 text-right w-[15%]">Unit Cost</th>
          <th className="py-2.5 px-2 text-center w-[10%]">Qty</th>
          <th className="py-2.5 px-3 text-right w-[15%]">Line Total</th>
        </tr>
      </thead>
      <tbody style={{ borderBottom: "1.5px solid #b8c810" }}>
        {items.map((item: any, idx: number) => {
          const rowTotal = Number(item.qty || 1) * Number(item.unitPrice || 0);
          return (
            <tr key={idx} style={{ borderBottom: "1px solid #e4e4e7" }}>
              <td
                className="py-2.5 px-3 font-extrabold uppercase align-top"
                style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
              >
                {item.service || data.project_title?.split(" ")[0] || "SERVICE"}
              </td>
              <td
                className="py-2.5 px-3 align-top leading-relaxed"
                style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
              >
                {item.description}
              </td>
              <td
                className="py-2.5 px-2 text-right font-mono align-top"
                style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
              >
                ₦{Number(item.unitPrice || 0).toLocaleString()}
              </td>
              <td
                className="py-2.5 px-2 text-center font-mono align-top"
                style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
              >
                x{item.qty}
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-bold align-top" style={{ color: "#18181b" }}>
                ₦{rowTotal.toLocaleString()}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  const renderInvoiceSummaryAndTerms = () => (
    <div className="space-y-5 pt-2">
      {/* Financial Summary & Payment Schedule */}
      <div className="grid grid-cols-12 gap-6 items-start">
        <div
          className="col-span-7 p-4 space-y-1.5 text-[11px]"
          style={{ backgroundColor: "#fafafa", border: "1px solid #e4e4e7" }}
        >
          <p className="font-bold uppercase tracking-wider text-[10px]" style={{ color: "#18181b" }}>
            Payment Settlement Terms
          </p>
          {upfrontPercent >= 100 ? (
            <div className="flex justify-between gap-2" style={{ color: "#3f3f46" }}>
              <span>100% Full Payment Due Upon Invoice Receipt:</span>
              <strong className="font-mono whitespace-nowrap" style={{ color: "#18181b" }}>
                ₦{totalAmount.toLocaleString()}
              </strong>
            </div>
          ) : (
            <>
              <div className="flex justify-between gap-2" style={{ color: "#3f3f46" }}>
                <span>{upfrontPercent}% Upfront Mobilization:</span>
                <strong className="font-mono whitespace-nowrap" style={{ color: "#18181b" }}>
                  ₦{upfrontAmount.toLocaleString()}
                </strong>
              </div>
              <div className="flex justify-between gap-2" style={{ color: "#3f3f46" }}>
                <span>{balancePercent}% Completion Settlement:</span>
                <strong className="font-mono whitespace-nowrap" style={{ color: "#18181b" }}>
                  ₦{balanceMilestoneAmount.toLocaleString()}
                </strong>
              </div>
            </>
          )}
          {paidOnInvoice > 0 && (
            <div
              className="flex justify-between pt-1.5 font-semibold"
              style={{ color: "#18181b", borderTop: "1px solid #e4e4e7" }}
            >
              <span>Paid to Date: ₦{paidOnInvoice.toLocaleString()}</span>
              <span>Balance Due: ₦{balanceOnInvoice.toLocaleString()}</span>
            </div>
          )}
        </div>

        <div className="col-span-5 space-y-1.5 text-[11.5px]">
          <div className="flex justify-between px-2" style={{ color: "#52525b" }}>
            <span>Subtotal:</span>
            <span className="font-mono">₦{subtotalAmount.toLocaleString()}</span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between px-2" style={{ color: "#52525b" }}>
              <span>Discount ({data.discount_percent}%):</span>
              <span className="font-mono">-₦{discountAmount.toLocaleString()}</span>
            </div>
          )}
          {vatAmount > 0 && (
            <div className="flex justify-between px-2" style={{ color: "#52525b" }}>
              <span>VAT ({data.vat_rate}%):</span>
              <span className="font-mono">+₦{vatAmount.toLocaleString()}</span>
            </div>
          )}
          <div
            data-pdf-badge="true" className="flex justify-between items-center px-3 py-2 font-bold text-[13.5px]"
            style={{ backgroundColor: "#18181b", color: "#ffffff" }}
          >
            <span>TOTAL DUE:</span>
            <span className="font-mono" style={{ color: "#c7cc2e" }}>
              ₦{totalAmount.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Two Signature Lime-Bordered Boxes */}
      <div className="grid grid-cols-2 gap-5">
        <div
          className="p-4 text-[11px] space-y-1 leading-relaxed"
          style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
        >
          <p className="text-[10px] font-mono uppercase tracking-wider font-bold mb-1" style={{ color: "#18181b" }}>
            Corporate Remittance Account
          </p>
          <p>
            <strong>Payment Method:</strong> Bank Transfer
          </p>
          <p>
            <strong>Account Name:</strong> Lavie Studios
          </p>
          <p>
            <strong>Account Number:</strong> 1028396685
          </p>
          <p>
            <strong>Bank:</strong> United Bank for Africa (UBA)
          </p>
        </div>

        <div
          className="p-4 text-[11px] flex flex-col justify-between leading-relaxed"
          style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
        >
          <div>
            <p className="text-[10px] font-mono uppercase tracking-wider font-bold mb-1" style={{ color: "#18181b" }}>
              Engagement & Payment Terms
            </p>
            {upfrontPercent >= 100 ? (
              <p>
                <strong>100% full payment</strong> is required prior to project commencement and production
                scheduling. All deliverables and execution timelines are confirmed upon receipt of payment.
              </p>
            ) : (
              <p>
                A <strong>{upfrontPercent}% upfront payment (₦{upfrontAmount.toLocaleString()})</strong> is
                required before commencement of the project, and the remaining{" "}
                <strong>{balancePercent}% balance (₦{balanceMilestoneAmount.toLocaleString()})</strong> is due{" "}
                {isEventProject
                  ? "upon approval of concepts before event day execution."
                  : "upon final completion before assets handoff."}
              </p>
            )}
          </div>
          <p
            className="text-[10px] pt-2 mt-2"
            style={{ color: "#71717a", borderTop: "1px solid #e4e4e7" }}
          >
            Issued By:{" "}
            <strong style={{ color: "#27272a" }}>
              {stripStaffId(
                data.created_by ||
                  data.prepared_by ||
                  (/\bLS-\d+\b/i.test(String(data.through_person || "")) ? data.through_person : "") ||
                  "Lavie Studios Billing Desk"
              )}
            </strong>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm print:static print:h-auto print:bg-white">
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @page {
              size: A4 portrait;
              margin: 0mm;
            }
            @media print {
              html, body {
                width: 210mm !important;
                height: auto !important;
                overflow: visible !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
              }
              body * {
                visibility: hidden !important;
              }
              #lavie-a4-pages, #lavie-a4-pages * {
                visibility: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              #lavie-a4-pages {
                display: block !important;
                position: absolute !important;
                left: 0 !important;
                top: 0 !important;
                width: 210mm !important;
                gap: 0 !important;
                padding: 0 !important;
                margin: 0 !important;
              }
              .lavie-a4-page {
                display: flex !important;
                flex-direction: column !important;
                justify-content: space-between !important;
                width: 210mm !important;
                height: 296mm !important;
                box-shadow: none !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: hidden !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }
              .lavie-page-break {
                page-break-after: always !important;
                break-after: page !important;
              }
              .lavie-a4-page:last-child {
                page-break-after: auto !important;
                break-after: auto !important;
              }
            }
          `,
        }}
      />

      {/* Top Action Bar */}
      <div className="w-full bg-zinc-950 border-b border-zinc-800 px-4 sm:px-8 py-3 flex items-center justify-between shrink-0 print:hidden">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition"
        >
          <ArrowLeft className="w-4 h-4 text-[#c7cb2d]" /> Back / Close
        </button>

        <span className="hidden sm:inline-block text-[11px] font-mono uppercase tracking-widest text-zinc-400">
          {docBadgeTitle} • {docNo} {totalPages > 1 ? `• ${totalPages} PAGES` : ""}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isDownloadingPdf}
            onClick={handleDownloadPdf}
            className="px-5 py-2 rounded-full bg-[#c7cb2d] text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-60 transition shadow-sm"
          >
            {isDownloadingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating PDF...
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" /> Download PDF
              </>
            )}
          </button>
          <button
            type="button"
            disabled={isPrintingPdf || isDownloadingPdf}
            onClick={handlePrintPdf}
            className="px-3.5 py-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
            title="Print Generated PDF"
          >
            {isPrintingPdf ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Preparing...
              </>
            ) : (
              <>
                <Printer className="w-3.5 h-3.5" /> Print
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white cursor-pointer transition"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Multi-Page Scrollable A4 Preview Container */}
      <div
        onClick={onClose}
        className="flex-1 overflow-y-auto py-8 px-3 sm:px-6 flex justify-center items-start print:p-0 print:overflow-visible"
      >
        <div
          id="lavie-a4-pages"
          ref={pagesRef}
          onClick={(e) => e.stopPropagation()}
          className="flex flex-col items-center gap-8 print:gap-0"
        >
          {invoicePages.map((page, pageIndex) => {
            const pageNum = pageIndex + 1;
            const isFirstPage = pageIndex === 0;
            const isLastPage = pageIndex === totalPages - 1;

            return (
              <div
                key={pageIndex}
                className={`lavie-a4-page flex flex-col justify-between box-border overflow-hidden font-sans ${
                  !isLastPage ? "lavie-page-break" : ""
                }`}
                style={{
                  width: "794px",
                  height: "1122px",
                  backgroundColor: "#ffffff",
                  color: "#18181b",
                  boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.45)",
                }}
              >
                <div>
                  {isFirstPage ? renderHeaderBanner() : renderContinuationHeader()}

                  <div className={`px-10 ${isFirstPage ? "pt-6" : "pt-7"} pb-4 space-y-5`}>
                    {/* PAGE 1 METADATA + SUBJECT STRIP */}
                    {isFirstPage && (
                      <>
                        <div
                          className="flex items-start justify-between pb-5"
                          style={{ borderBottom: "1px solid #e4e4e7" }}
                        >
                          <div className="space-y-1.5">
                            <span
                              data-pdf-badge="true" className="inline-block px-2.5 py-1 text-[10px] font-bold tracking-[0.2em] uppercase"
                              style={{ backgroundColor: "#18181b", color: "#c7cc2e" }}
                            >
                              {docBadgeTitle}
                            </span>
                            {type !== "payslip" ? (
                              <div className="pt-1">
                                <p
                                  className="text-[10px] uppercase tracking-wider font-semibold"
                                  style={{ color: "#a1a1aa" }}
                                >
                                  Client / Organization
                                </p>
                                <h2
                                  className="text-[16px] font-extrabold uppercase tracking-tight"
                                  style={{ color: "#18181b" }}
                                >
                                  {data.client_company || data.client_name}
                                </h2>
                                <p className="text-[12px] font-medium" style={{ color: "#52525b" }}>
                                  Attention:{" "}
                                  <strong style={{ color: "#18181b" }}>
                                    {(() => {
                                      const tp = String(data.through_person || "").trim();
                                      const looksLikeStaff =
                                        /\bLS-\d+\b/i.test(tp) || /ayegboyin|adegboye|omotayo/i.test(tp);
                                      return !tp || looksLikeStaff
                                        ? data.client_name || data.client_company || "Client Representative"
                                        : tp;
                                    })()}
                                  </strong>
                                </p>
                              </div>
                            ) : (
                              <div className="pt-1">
                                <p
                                  className="text-[10px] uppercase tracking-wider font-semibold"
                                  style={{ color: "#a1a1aa" }}
                                >
                                  Personnel Record
                                </p>
                                <h2
                                  className="text-[16px] font-extrabold uppercase tracking-tight"
                                  style={{ color: "#18181b" }}
                                >
                                  {data.staff_name}
                                </h2>
                                <p className="text-[12px] font-medium" style={{ color: "#52525b" }}>
                                  {data.department || "Studio Operations"} • Grade{" "}
                                  {data.hierarchy_level || "Staff"} ({data.staff_code})
                                </p>
                              </div>
                            )}
                          </div>

                          {/* Right Column: Reference Numbers & Highlighted Amount Box */}
                          <div className="text-right space-y-2">
                            <table
                              className="ml-auto text-[11.5px] text-left border-collapse"
                              style={{ backgroundColor: "#fafafa", border: "1px solid #e4e4e7" }}
                            >
                              <tbody>
                                <tr>
                                  <td className="pl-3.5 pr-4 pt-2 pb-0.5 font-medium whitespace-nowrap" style={{ color: "#71717a" }}>
                                    {type === "invoice"
                                      ? "Invoice No:"
                                      : type === "receipt"
                                      ? "Receipt No:"
                                      : type === "quote"
                                      ? "Quote No:"
                                      : "Payslip Ref:"}
                                  </td>
                                  <td className="pr-3.5 pt-2 pb-0.5 font-bold font-mono whitespace-nowrap" style={{ color: "#18181b" }}>
                                    {docNo}
                                  </td>
                                </tr>
                                <tr>
                                  <td className="pl-3.5 pr-4 pt-0.5 pb-2 font-medium whitespace-nowrap" style={{ color: "#71717a" }}>
                                    {type === "payslip" ? "Pay Period:" : "Issue Date:"}
                                  </td>
                                  <td className="pr-3.5 pt-0.5 pb-2 font-semibold font-mono whitespace-nowrap" style={{ color: "#27272a" }}>
                                    {type === "payslip" ? data.pay_period : docDate}
                                  </td>
                                </tr>
                              </tbody>
                            </table>

                            <div>
                              <div
                                data-pdf-badge="true" className="inline-block px-4 py-2 font-extrabold text-[12.5px] tracking-wider uppercase"
                                style={{ backgroundColor: "#b8c810", color: "#000000" }}
                              >
                                {(type === "invoice" || type === "quote") &&
                                  `TOTAL DUE: ₦${totalAmount.toLocaleString()}`}
                                {type === "receipt" &&
                                  `RECEIVED: ₦${Number(data.amount_received || 0).toLocaleString()}`}
                                {type === "payslip" &&
                                  `NET PAY: ₦${Number(data.net_pay || 0).toLocaleString()}`}
                              </div>
                            </div>
                          </div>
                        </div>

                        {type !== "payslip" && (
                          <div
                            className="px-4 py-2.5 flex items-center justify-between"
                            style={{ backgroundColor: "#18181b", color: "#ffffff" }}
                          >
                            <div>
                              <span
                                className="text-[9.5px] font-mono uppercase tracking-widest block"
                                style={{ color: "#c7cc2e" }}
                              >
                                Project / Commission Title
                              </span>
                              <p className="text-[13px] font-bold uppercase tracking-wide">
                                {data.project_title}
                              </p>
                            </div>
                            {data.reference_code && (
                              <span className="text-[11px] font-mono" style={{ color: "#d4d4d8" }}>
                                Ref: {data.reference_code}
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )}

                    {/* 1. INVOICE & QUOTE PAGES */}
                    {(type === "invoice" || type === "quote") && (
                      <div className="space-y-5">
                        {page.items.length > 0 && renderLineItemsTable(page.items)}
                        {page.showSummary && renderInvoiceSummaryAndTerms()}
                      </div>
                    )}

                    {/* 2. OFFICIAL PAYMENT RECEIPT BODY */}
                    {type === "receipt" && isFirstPage && (
                      <div className="space-y-5">
                        <table className="w-full border-collapse text-[11.5px]">
                          <thead>
                            <tr
                              className="font-bold uppercase tracking-wider text-[10.5px]"
                              style={{
                                borderTop: "1.5px solid #b8c810",
                                borderBottom: "1.5px solid #b8c810",
                                backgroundColor: "#fafafa",
                                color: "#27272a",
                              }}
                            >
                              <th className="py-2.5 px-3 text-left w-[20%]">Reference</th>
                              <th className="py-2.5 px-3 text-left w-[35%]">Payment Particulars</th>
                              <th className="py-2.5 px-2 text-right w-[15%]">Contract Sum</th>
                              <th className="py-2.5 px-2 text-right w-[15%]">Paid Now</th>
                              <th className="py-2.5 px-3 text-right w-[15%]">Balance Due</th>
                            </tr>
                          </thead>
                          <tbody style={{ borderBottom: "1.5px solid #b8c810" }}>
                            <tr>
                              <td
                                className="py-5 px-3 font-extrabold uppercase align-top font-mono"
                                style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
                              >
                                {data.reference_code || data.receipt_no}
                              </td>
                              <td
                                className="py-5 px-3 align-top leading-relaxed"
                                style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
                              >
                                Payment received in respect of <strong>{data.project_title}</strong> via{" "}
                                <strong>{data.payment_method || "Bank Transfer"}</strong>.
                                {Number(data.previous_paid) > 0 && (
                                  <span className="block text-[10.5px] mt-1" style={{ color: "#71717a" }}>
                                    Previously Acknowledged: ₦{Number(data.previous_paid).toLocaleString()}
                                  </span>
                                )}
                              </td>
                              <td
                                className="py-5 px-2 text-right font-mono align-top"
                                style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
                              >
                                ₦{Number(data.total_contract_amount || 0).toLocaleString()}
                              </td>
                              <td
                                className="py-5 px-2 text-right font-mono font-bold align-top"
                                style={{ color: "#18181b", borderRight: "1px solid #e4e4e7" }}
                              >
                                ₦{Number(data.amount_received || 0).toLocaleString()}
                              </td>
                              <td className="py-5 px-3 text-right font-mono font-bold align-top" style={{ color: "#18181b" }}>
                                ₦{Number(data.balance_remaining || 0).toLocaleString()}
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        <div className="flex justify-end">
                          <div className="w-72 space-y-1.5 text-[11.5px]">
                            <div className="flex justify-between px-2" style={{ color: "#52525b" }}>
                              <span>Total Contract Value:</span>
                              <span className="font-mono">
                                ₦{Number(data.total_contract_amount || 0).toLocaleString()}
                              </span>
                            </div>
                            <div
                              data-pdf-badge="true" className="flex justify-between items-center px-3 py-2 font-bold text-[13px]"
                              style={{ backgroundColor: "#18181b", color: "#ffffff" }}
                            >
                              <span>AMOUNT RECEIVED:</span>
                              <span className="font-mono" style={{ color: "#c7cc2e" }}>
                                ₦{Number(data.amount_received || 0).toLocaleString()}
                              </span>
                            </div>
                            <div className="flex justify-between px-2 font-bold pt-0.5" style={{ color: "#18181b" }}>
                              <span>REMAINING BALANCE:</span>
                              <span className="font-mono">
                                ₦{Number(data.balance_remaining || 0).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-5 pt-2">
                          <div
                            className="p-4 text-[11px] space-y-1 leading-relaxed"
                            style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
                          >
                            <p className="text-[10px] font-mono uppercase tracking-wider font-bold mb-1" style={{ color: "#18181b" }}>
                              Receipt Verification
                            </p>
                            <p>
                              <strong>Payment Channel:</strong> {data.payment_method || "Bank Transfer"}
                            </p>
                            <p>
                              <strong>Settlement Status:</strong>{" "}
                              {Number(data.balance_remaining || 0) <= 0
                                ? "Paid in Full (100%)"
                                : "Part-Payment Acknowledged"}
                            </p>
                            <p>
                              <strong>Acknowledged By:</strong>{" "}
                              {stripStaffId(data.issued_by || "Lavie Studios Finance")}
                            </p>
                          </div>

                          <div
                            className="p-4 text-[11px] flex items-center leading-relaxed"
                            style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
                          >
                            {Number(data.balance_remaining || 0) > 0 ? (
                              <p>
                                <strong>Outstanding Balance Terms:</strong> The remaining balance of{" "}
                                <strong>₦{Number(data.balance_remaining).toLocaleString()}</strong> is payable{" "}
                                {isEventProject
                                  ? "prior to event day execution."
                                  : "upon final completion before assets handoff."}
                              </p>
                            ) : (
                              <p>
                                <strong>Full Settlement Confirmation:</strong> Thank you. All financial
                                obligations for this commission have been fully settled.
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 3. STAFF PAYSLIP BODY */}
                    {type === "payslip" && isFirstPage && (
                      <div className="space-y-5">
                        <table className="w-full border-collapse text-[11.5px]">
                          <thead>
                            <tr
                              className="font-bold uppercase tracking-wider text-[10.5px]"
                              style={{
                                borderTop: "1.5px solid #b8c810",
                                borderBottom: "1.5px solid #b8c810",
                                backgroundColor: "#fafafa",
                                color: "#27272a",
                              }}
                            >
                              <th className="py-2.5 px-3 text-left w-[25%]">Component</th>
                              <th className="py-2.5 px-3 text-left w-[41%]">Particulars</th>
                              <th className="py-2.5 px-3 text-right w-[17%]">Earnings</th>
                              <th className="py-2.5 px-3 text-right w-[17%]">Deductions</th>
                            </tr>
                          </thead>
                          <tbody style={{ borderBottom: "1.5px solid #b8c810" }}>
                            <tr style={{ borderBottom: "1px solid #e4e4e7" }}>
                              <td
                                className="py-4 px-3 font-extrabold uppercase"
                                style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
                              >
                                Basic Salary
                              </td>
                              <td className="py-4 px-3" style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}>
                                Monthly Base Compensation ({data.pay_period})
                              </td>
                              <td
                                className="py-4 px-3 text-right font-mono font-bold"
                                style={{ color: "#18181b", borderRight: "1px solid #e4e4e7" }}
                              >
                                ₦{Number(data.basic_salary || 0).toLocaleString()}
                              </td>
                              <td className="py-4 px-3 text-right" style={{ color: "#a1a1aa" }}>
                                —
                              </td>
                            </tr>
                            {Number(data.bonuses) > 0 && (
                              <tr style={{ borderBottom: "1px solid #e4e4e7" }}>
                                <td
                                  className="py-4 px-3 font-extrabold uppercase"
                                  style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
                                >
                                  Performance Bonus
                                </td>
                                <td className="py-4 px-3" style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}>
                                  Project & Operational Allowance
                                </td>
                                <td
                                  className="py-4 px-3 text-right font-mono font-bold"
                                  style={{ color: "#18181b", borderRight: "1px solid #e4e4e7" }}
                                >
                                  ₦{Number(data.bonuses).toLocaleString()}
                                </td>
                                <td className="py-4 px-3 text-right" style={{ color: "#a1a1aa" }}>
                                  —
                                </td>
                              </tr>
                            )}
                            {Number(data.tax_relief_applied) > 0 && (
                              <tr style={{ borderBottom: "1px solid #e4e4e7" }}>
                                <td
                                  className="py-4 px-3 font-extrabold uppercase"
                                  style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
                                >
                                  Tax Relief
                                </td>
                                <td className="py-4 px-3" style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}>
                                  Approved Monthly Statutory Tax Relief Allowance
                                </td>
                                <td
                                  className="py-4 px-3 text-right font-mono"
                                  style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}
                                >
                                  ₦{Number(data.tax_relief_applied).toLocaleString()}
                                </td>
                                <td className="py-4 px-3 text-right" style={{ color: "#a1a1aa" }}>
                                  —
                                </td>
                              </tr>
                            )}
                            <tr>
                              <td
                                className="py-4 px-3 font-extrabold uppercase"
                                style={{ color: "#84871d", borderRight: "1px solid #e4e4e7" }}
                              >
                                PAYE Tax
                              </td>
                              <td className="py-4 px-3" style={{ color: "#3f3f46", borderRight: "1px solid #e4e4e7" }}>
                                Statutory PAYE Income Tax
                              </td>
                              <td
                                className="py-4 px-3 text-right"
                                style={{ color: "#a1a1aa", borderRight: "1px solid #e4e4e7" }}
                              >
                                —
                              </td>
                              <td className="py-4 px-3 text-right font-mono font-bold" style={{ color: "#18181b" }}>
                                -₦{Number(data.paye_tax || 0).toLocaleString()}
                              </td>
                            </tr>
                          </tbody>
                        </table>

                        <div className="flex justify-end">
                          <div className="w-72">
                            <div
                              data-pdf-badge="true" className="flex justify-between items-center px-4 py-2.5 font-bold text-[14px]"
                              style={{ backgroundColor: "#18181b", color: "#ffffff" }}
                            >
                              <span>NET TAKE-HOME PAY:</span>
                              <span className="font-mono" style={{ color: "#c7cc2e" }}>
                                ₦{Number(data.net_pay || 0).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-5 pt-2">
                          <div
                            className="p-4 text-[11px] space-y-1 leading-relaxed"
                            style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
                          >
                            <p className="text-[10px] font-mono uppercase tracking-wider font-bold mb-1" style={{ color: "#18181b" }}>
                              Employee Beneficiary Account
                            </p>
                            <p>
                              <strong>Account Name:</strong> {data.bank_account_name || data.staff_name}
                            </p>
                            <p>
                              <strong>Account Number:</strong> {data.bank_account_no || "On File"}
                            </p>
                            <p>
                              <strong>Bank Name:</strong> {data.bank_name || "On File"}
                            </p>
                          </div>

                          <div
                            className="p-4 text-[11px] space-y-1 leading-relaxed flex flex-col justify-center"
                            style={{ border: "1.5px solid #b8c810", color: "#3f3f46" }}
                          >
                            <p className="text-[10px] font-mono uppercase tracking-wider font-bold mb-1" style={{ color: "#18181b" }}>
                              Authorization Status
                            </p>
                            <p>
                              <strong>Status:</strong> Approved
                            </p>
                            <p>
                              <strong>Pay Period:</strong> {data.pay_period}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* STRICTLY BOUND VECTOR FOOTER ON EVERY PAGE */}
                {renderFooter(pageNum)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
