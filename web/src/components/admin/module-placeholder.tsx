import Link from "next/link";
import { ArrowLeft, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface ModulePlaceholderProps {
  title: string;
  description: string;
  statusLabel: string;
}

export function ModulePlaceholder({
  title,
  description,
  statusLabel,
}: ModulePlaceholderProps) {
  return (
    <div className="mx-auto max-w-4xl">
      <Card className="border-[#CBD5E1] bg-white shadow-sm">
        <CardHeader className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#006CA7]">
              <Layers className="h-5 w-5" />
              <span className="text-xs font-semibold uppercase tracking-wider">
                CSR Custodian Workstation
              </span>
            </div>
            <Badge className="bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8]">
              {statusLabel}
            </Badge>
          </div>
          <CardTitle className="font-serif text-xl font-bold text-[#18181B]">
            {title}
          </CardTitle>
          <CardDescription className="text-sm text-[#52525B]">
            {description}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 pt-2">
          <Link
            href="/admin"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#18181B] hover:bg-[#F4F4F5]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Counter Logbook</span>
          </Link>
          <Link
            href="/admin/inventory"
            className="inline-flex h-9 items-center rounded-lg bg-[#0070A8] px-3.5 text-sm font-medium text-white hover:bg-[#005C8A]"
          >
            Go to Master Inventory
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
