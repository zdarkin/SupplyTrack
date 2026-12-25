"use client";

import Link from "next/link";
import { CloudOff, ClipboardCheck, LayoutDashboard, QrCode } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface DesktopOfflineNoticeProps {
  sectionName: string;
}

export function DesktopOfflineNotice({ sectionName }: DesktopOfflineNoticeProps) {
  return (
    <div className="mx-auto max-w-2xl py-8">
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5 text-[#92400E]">
            <CloudOff className="h-5 w-5" aria-hidden="true" />
            <CardTitle className="text-lg font-bold text-[#18181B]">
              {sectionName} requires an internet connection
            </CardTitle>
          </div>
          <CardDescription className="text-sm text-[#52525B]">
            Your workstation is currently offline. Reconnect to open{" "}
            {sectionName}, or continue serving borrowers using the offline
            counter tools below.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-5">
          <div className="flex flex-wrap gap-2.5">
            <Link
              href="/admin/checkout"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#0070A8] px-4 text-xs font-semibold text-white hover:bg-[#005C8A]"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>Checkout</span>
            </Link>
            <Link
              href="/admin/returns"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              <span>Returns</span>
            </Link>
            <Link
              href="/admin"
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#18181B] hover:bg-[#F4F4F5]"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              <span>Logbook</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
