"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";
import type { BorrowingTransactionRecord } from "@/lib/borrowings";
import { formatDateTimeLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { CnhsSeal, HtuSeal } from "@/components/brand/seals";

export function PrintableReceipt({
  transaction,
}: {
  transaction: BorrowingTransactionRecord;
}) {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="outline" size="sm">
          <Link href="/admin">
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Logbook</span>
          </Link>
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => window.print()}
          className="bg-[#0070A8] text-white hover:bg-[#005C8A]"
        >
          <Printer className="h-4 w-4" />
          <span>Print / Save PDF</span>
        </Button>
      </div>

      <article
        data-keep-white="true"
        className="rounded-xl border border-[#CBD5E1] bg-white p-8 text-[#18181B] shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none"
      >
        <header className="flex items-center justify-between gap-4 border-b-2 border-[#18181B] pb-4">
          <HtuSeal className="h-14 w-14 shrink-0" />
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#52525B]">
              Holy Trinity University
            </p>
            <h1 className="font-serif text-lg font-bold text-[#18181B]">
              College of Nursing and Health Sciences
            </h1>
            <p className="text-xs text-[#3F4756]">
              Central Supply Room &bull; Equipment Borrowing Receipt
            </p>
          </div>
          <CnhsSeal className="h-14 w-14 shrink-0" />
        </header>

        <section className="mt-5 grid grid-cols-2 gap-4 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs print:bg-white">
          <div>
            <p className="text-[#52525B]">Transaction Code</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-[#18181B]">
              {transaction.code}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Status</p>
            <p className="mt-0.5 text-sm font-bold text-[#18181B]">
              {transaction.status}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Borrower</p>
            <p className="mt-0.5 font-semibold text-[#18181B]">
              {transaction.borrower_name} ({transaction.borrower_id_number})
            </p>
            <p className="text-[#3F4756]">{transaction.borrower_type}</p>
          </div>
          <div>
            <p className="text-[#52525B]">Procedure / Purpose</p>
            <p className="mt-0.5 font-semibold text-[#18181B]">
              {transaction.procedure_name ?? "Ad-Hoc Individual Borrowing"}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Borrowed At</p>
            <p className="mt-0.5 font-medium text-[#18181B] tabular-nums">
              {formatDateTimeLabel(transaction.borrowed_at)}
            </p>
          </div>
          <div>
            <p className="text-[#52525B]">Due At</p>
            <p className="mt-0.5 font-medium text-[#18181B] tabular-nums">
              {formatDateTimeLabel(transaction.due_at)}
            </p>
          </div>
          {transaction.returned_at ? (
            <div>
              <p className="text-[#52525B]">Returned At</p>
              <p className="mt-0.5 font-medium text-[#18181B] tabular-nums">
                {formatDateTimeLabel(transaction.returned_at)}
              </p>
            </div>
          ) : null}
          <div>
            <p className="text-[#52525B]">Processed By</p>
            <p className="mt-0.5 font-medium text-[#18181B]">
              {transaction.processed_by_name}
            </p>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#3F4756]">
            Borrowed Equipment &amp; Supplies
          </h2>
          <table className="mt-2 w-full border-collapse border border-[#CBD5E1] text-xs">
            <thead>
              <tr className="bg-[#F4F4F5] text-left font-bold text-[#18181B]">
                <th className="border border-[#CBD5E1] px-3 py-2">SKU</th>
                <th className="border border-[#CBD5E1] px-3 py-2">Item Name</th>
                <th className="border border-[#CBD5E1] px-3 py-2">Type</th>
                <th className="border border-[#CBD5E1] px-3 py-2 text-right">
                  Qty
                </th>
                <th className="border border-[#CBD5E1] px-3 py-2">
                  Return Condition
                </th>
              </tr>
            </thead>
            <tbody>
              {transaction.items.map((item) => (
                <tr key={item.id}>
                  <td className="border border-[#CBD5E1] px-3 py-2 font-mono">
                    {item.sku_code}
                  </td>
                  <td className="border border-[#CBD5E1] px-3 py-2 font-medium">
                    {item.item_name}
                  </td>
                  <td className="border border-[#CBD5E1] px-3 py-2">
                    {item.is_disposable ? "Disposable" : "Reusable"}
                  </td>
                  <td className="border border-[#CBD5E1] px-3 py-2 text-right tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="border border-[#CBD5E1] px-3 py-2">
                    {item.return_condition
                      ? `${item.return_condition}${
                          item.damaged_quantity > 0
                            ? ` (${item.damaged_quantity} damaged)`
                            : ""
                        }`
                      : "Pending"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <footer className="mt-12 grid grid-cols-2 gap-12 text-center text-xs">
          <div>
            <div className="border-b border-[#18181B] pb-6 font-semibold">
              {transaction.borrower_name}
            </div>
            <p className="mt-1.5 text-[#52525B]">
              Borrower Signature &amp; Date
            </p>
          </div>
          <div>
            <div className="border-b border-[#18181B] pb-6 font-semibold">
              {transaction.processed_by_name}
            </div>
            <p className="mt-1.5 text-[#52525B]">
              CSR Custodian Signature &amp; Date
            </p>
          </div>
        </footer>

        <p className="mt-8 border-t border-[#E2E8F0] pt-3 text-center text-[10px] text-[#52525B]">
          Generated by SupplyTrack &bull; Official HTU CNHS Central Supply Room
          Record &bull; Printed {formatDateTimeLabel(new Date().toISOString())}
        </p>
      </article>
    </div>
  );
}
