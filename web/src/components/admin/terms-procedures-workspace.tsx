"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import type { AcademicTerm } from "@/db/schema";
import type {
  ClinicalInstructorSummary,
  InventoryPickerOption,
  ProcedureBundleWithEquipment,
} from "@/lib/terms-procedures";
import { Button } from "@/components/ui/button";
import { TermsPanel } from "./terms-panel";
import { ProceduresPanel } from "./procedures-panel";
import { InstructorsPanel } from "./instructors-panel";

interface TermsProceduresWorkspaceProps {
  initialTerms: AcademicTerm[];
  initialProcedures: ProcedureBundleWithEquipment[];
  initialInstructors: ClinicalInstructorSummary[];
  inventoryOptions: InventoryPickerOption[];
}

export function TermsProceduresWorkspace({
  initialTerms,
  initialProcedures,
  initialInstructors,
  inventoryOptions,
}: TermsProceduresWorkspaceProps) {
  const router = useRouter();
  const [terms, setTerms] = useState<AcademicTerm[]>(initialTerms);
  const [procedures, setProcedures] =
    useState<ProcedureBundleWithEquipment[]>(initialProcedures);
  const [instructors, setInstructors] =
    useState<ClinicalInstructorSummary[]>(initialInstructors);

  const [termCreateSignal, setTermCreateSignal] = useState(0);
  const [ciCreateSignal, setCiCreateSignal] = useState(0);

  async function refreshTerms() {
    const res = await fetch("/api/admin/terms", { cache: "no-store" });
    const data = (await res.json()) as { terms?: AcademicTerm[] };
    if (res.ok && data.terms) {
      setTerms(data.terms);
      router.refresh();
    }
  }

  async function refreshProcedures() {
    const res = await fetch("/api/admin/procedures", { cache: "no-store" });
    const data = (await res.json()) as {
      procedures?: ProcedureBundleWithEquipment[];
    };
    if (res.ok && data.procedures) {
      setProcedures(data.procedures);
      router.refresh();
    }
  }

  async function refreshInstructors() {
    const res = await fetch("/api/admin/instructors", { cache: "no-store" });
    const data = (await res.json()) as {
      instructors?: ClinicalInstructorSummary[];
    };
    if (res.ok && data.instructors) {
      setInstructors(data.instructors);
      router.refresh();
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header matching Figma Admin 6 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-2xl font-bold text-[#18181B]">
          Academic Terms, Clinical Procedures &amp; CI Accounts
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setTermCreateSignal((c) => c + 1)}
            className="h-9 border-[#CBD5E1] bg-white text-[#18181B]"
          >
            <Plus className="h-4 w-4" />
            <span>New Term</span>
          </Button>
          <Button
            type="button"
            onClick={() => setCiCreateSignal((c) => c + 1)}
            className="h-9 bg-[#0070A8] text-white hover:bg-[#005C8A]"
          >
            <Plus className="h-4 w-4" />
            <span>Create CI Account</span>
          </Button>
        </div>
      </div>

      {/* Top Active Academic Term Card */}
      <TermsPanel
        terms={terms}
        onRefresh={refreshTerms}
        createSignal={termCreateSignal}
      />

      {/* Split Grid: Curriculum Procedure Bundles + Clinical Instructor Accounts */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <ProceduresPanel
            procedures={procedures}
            inventoryOptions={inventoryOptions}
            onRefresh={refreshProcedures}
          />
        </div>
        <div className="lg:col-span-5">
          <InstructorsPanel
            instructors={instructors}
            onRefresh={refreshInstructors}
            createSignal={ciCreateSignal}
          />
        </div>
      </div>
    </div>
  );
}
