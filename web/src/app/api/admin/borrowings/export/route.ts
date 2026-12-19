import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import { formatDateTimeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusFilter = searchParams.get("status")?.trim() || "all";
    const borrowerTypeFilter =
      searchParams.get("borrowerType")?.trim() || "all";

    const allRows = await listHydratedBorrowings();
    const rows = allRows.filter((tx) => {
      const statusOk =
        statusFilter === "all" ||
        (statusFilter === "Clearance Frozen"
          ? tx.borrower_status === "Clearance Freeze"
          : tx.status === statusFilter);
      const typeOk =
        borrowerTypeFilter === "all" || tx.borrower_type === borrowerTypeFilter;
      return statusOk && typeOk;
    });

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "SupplyTrack - HTU CNHS Central Supply Room";
    workbook.created = new Date();

    // Sheet 1: Digital Logbook
    const logSheet = workbook.addWorksheet("Digital Logbook");
    logSheet.columns = [
      { header: "TX Code", key: "code", width: 14 },
      { header: "Status", key: "status", width: 16 },
      { header: "Borrower Name", key: "borrower_name", width: 28 },
      { header: "Borrower ID", key: "borrower_id", width: 18 },
      { header: "Borrower Type", key: "borrower_type", width: 22 },
      { header: "Procedure", key: "procedure", width: 30 },
      { header: "Items Summary", key: "items_summary", width: 42 },
      { header: "Total Units", key: "total_qty", width: 12 },
      { header: "Borrowed At", key: "borrowed_at", width: 22 },
      { header: "Due At", key: "due_at", width: 22 },
      { header: "Returned At", key: "returned_at", width: 22 },
      { header: "Processed By", key: "processed_by", width: 24 },
    ];

    const headerRow1 = logSheet.getRow(1);
    headerRow1.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow1.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF006CA7" },
    };

    for (const tx of rows) {
      logSheet.addRow({
        code: tx.code,
        status: tx.status,
        borrower_name: tx.borrower_name,
        borrower_id: tx.borrower_id_number,
        borrower_type: tx.borrower_type,
        procedure: tx.procedure_name ?? "Ad-Hoc",
        items_summary: tx.items
          .map((item) => `${item.item_name} (x${item.quantity})`)
          .join("; "),
        total_qty: tx.total_quantity,
        borrowed_at: formatDateTimeLabel(tx.borrowed_at),
        due_at: formatDateTimeLabel(tx.due_at),
        returned_at: tx.returned_at ? formatDateTimeLabel(tx.returned_at) : "",
        processed_by: tx.processed_by_name,
      });
    }

    // Sheet 2: Itemized Lines
    const itemsSheet = workbook.addWorksheet("Itemized Lines");
    itemsSheet.columns = [
      { header: "TX Code", key: "code", width: 14 },
      { header: "Borrower", key: "borrower", width: 26 },
      { header: "SKU", key: "sku", width: 16 },
      { header: "Equipment / Supply", key: "item_name", width: 32 },
      { header: "Category", key: "category", width: 20 },
      { header: "Type", key: "type", width: 14 },
      { header: "Quantity", key: "qty", width: 10 },
      { header: "Return Condition", key: "condition", width: 18 },
      { header: "Damaged Qty", key: "damaged", width: 14 },
      { header: "Condition Notes", key: "notes", width: 34 },
    ];

    const headerRow2 = itemsSheet.getRow(1);
    headerRow2.font = { bold: true, color: { argb: "FFFFFFFF" } };
    headerRow2.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF006CA7" },
    };

    for (const tx of rows) {
      for (const item of tx.items) {
        itemsSheet.addRow({
          code: tx.code,
          borrower: tx.borrower_name,
          sku: item.sku_code,
          item_name: item.item_name,
          category: item.category,
          type: item.is_disposable ? "Disposable" : "Reusable",
          qty: item.quantity,
          condition: item.return_condition ?? "",
          damaged: item.damaged_quantity,
          notes: item.condition_notes ?? "",
        });
      }
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const dateSlug = new Date().toISOString().slice(0, 10);

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="supplytrack-logbook-${dateSlug}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("GET /api/admin/borrowings/export error:", error);
    return NextResponse.json(
      { error: "Unable to export backup digital logbook." },
      { status: 500 }
    );
  }
}
