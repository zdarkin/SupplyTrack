import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { clinicalProcedures, db, procedureEquipment } from "@/db";
import { requireRole } from "@/lib/auth/server";
import { isDuplicateKeyError } from "@/lib/db-errors";
import { listProceduresWithEquipment } from "@/lib/terms-procedures";
import {
  clinicalProcedureSchema,
  getFirstValidationMessage,
} from "@/lib/validations";

function parsePositiveId(raw: string): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const procedureId = parsePositiveId(context.params.id);
  if (!procedureId) {
    return NextResponse.json(
      { error: "Invalid procedure ID." },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(clinicalProcedures)
      .where(eq(clinicalProcedures.id, procedureId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Clinical procedure bundle not found." },
        { status: 404 }
      );
    }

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

    await db.transaction(async (tx) => {
      await tx
        .update(clinicalProcedures)
        .set({
          procedure_name: input.procedure_name.trim(),
          description: input.description.trim(),
          target_year_level: input.target_year_level,
          target_trimester: input.target_trimester,
        })
        .where(eq(clinicalProcedures.id, procedureId));

      await tx
        .delete(procedureEquipment)
        .where(eq(procedureEquipment.procedure_id, procedureId));

      await tx.insert(procedureEquipment).values(
        input.equipment.map((eqRow) => ({
          procedure_id: procedureId,
          item_id: eqRow.item_id,
          standard_quantity: eqRow.standard_quantity,
        }))
      );
    });

    const allProcedures = await listProceduresWithEquipment();
    const updated = allProcedures.find((p) => p.id === procedureId);

    return NextResponse.json({ procedure: updated });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "A clinical procedure with this name already exists." },
        { status: 409 }
      );
    }
    console.error("PATCH /api/admin/procedures/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to update clinical procedure bundle." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: { id: string } }
) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const procedureId = parsePositiveId(context.params.id);
  if (!procedureId) {
    return NextResponse.json(
      { error: "Invalid procedure ID." },
      { status: 400 }
    );
  }

  try {
    const [existing] = await db
      .select()
      .from(clinicalProcedures)
      .where(eq(clinicalProcedures.id, procedureId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Clinical procedure bundle not found." },
        { status: 404 }
      );
    }

    await db
      .delete(clinicalProcedures)
      .where(eq(clinicalProcedures.id, procedureId));

    return NextResponse.json({ deletedId: procedureId });
  } catch (error) {
    console.error("DELETE /api/admin/procedures/[id] error:", error);
    return NextResponse.json(
      { error: "Unable to delete clinical procedure bundle." },
      { status: 500 }
    );
  }
}
