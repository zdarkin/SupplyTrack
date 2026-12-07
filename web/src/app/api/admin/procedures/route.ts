import { NextResponse } from "next/server";
import { clinicalProcedures, db, procedureEquipment } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { listProceduresWithEquipment } from "@/lib/terms-procedures";
import {
  clinicalProcedureSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

export async function GET() {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const procedures = await listProceduresWithEquipment();
    return NextResponse.json({ procedures });
  } catch (error) {
    console.error("GET /api/admin/procedures error:", error);
    return NextResponse.json(
      { error: "Unable to load clinical procedure bundles." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = clinicalProcedureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: getFirstValidationMessage(
            parsed.error,
            "Please review the clinical procedure bundle fields."
          ),
          fieldErrors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const seenItems = new Set<number>();
    for (const eqRow of input.equipment) {
      if (seenItems.has(eqRow.item_id)) {
        return NextResponse.json(
          { error: "Duplicate apparatus selected in the bundle checklist." },
          { status: 400 }
        );
      }
      seenItems.add(eqRow.item_id);
    }

    const createdId = await db.transaction(async (tx) => {
      const [insertResult] = await tx.insert(clinicalProcedures).values({
        procedure_name: input.procedure_name.trim(),
        description: input.description.trim(),
        target_year_level: input.target_year_level,
        target_trimester: input.target_trimester,
      });

      const procedureId = Number(insertResult.insertId);
      await tx.insert(procedureEquipment).values(
        input.equipment.map((eqRow) => ({
          procedure_id: procedureId,
          item_id: eqRow.item_id,
          standard_quantity: eqRow.standard_quantity,
        }))
      );

      return procedureId;
    });

    const allProcedures = await listProceduresWithEquipment();
    const created = allProcedures.find((p) => p.id === createdId);

    return NextResponse.json({ procedure: created }, { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "A clinical procedure with this name already exists." },
        { status: 409 }
      );
    }
    console.error("POST /api/admin/procedures error:", error);
    return NextResponse.json(
      { error: "Unable to create clinical procedure bundle." },
      { status: 500 }
    );
  }
}
