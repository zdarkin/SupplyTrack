import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/server";
import { listHydratedBorrowings } from "@/lib/borrowings";
import { PrintableReceipt } from "@/components/admin/printable-receipt";

export const dynamic = "force-dynamic";

export default async function BorrowingReceiptPage({
  params,
}: {
  params: { id: string };
}) {
  await requirePageRole(["CSR Custodian"]);

  const borrowingId = Number(params.id);
  if (!Number.isInteger(borrowingId) || borrowingId <= 0) {
    notFound();
  }

  const rows = await listHydratedBorrowings();
  const transaction = rows.find((r) => r.id === borrowingId);
  if (!transaction) {
    notFound();
  }

  return <PrintableReceipt transaction={transaction} />;
}
