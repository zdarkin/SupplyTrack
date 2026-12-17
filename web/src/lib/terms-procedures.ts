import { asc, desc, eq } from "drizzle-orm";
import {
  academicTerms,
  clinicalProcedures,
  db,
  inventoryItems,
  procedureEquipment,
  roles,
  users,
  type AcademicTerm,
} from "@/db";

export interface ProcedureEquipmentDetail {
  id: number;
  item_id: number;
  sku_code: string;
  item_name: string;
  category: string;
  standard_quantity: number;
  available_quantity: number;
}

export interface ProcedureBundleWithEquipment {
  id: number;
  procedure_name: string;
  description: string;
  target_year_level: number;
  target_trimester: number;
  equipment: ProcedureEquipmentDetail[];
}

export interface ClinicalInstructorSummary {
  id: number;
  id_number: string;
  full_name: string;
  email: string;
  department: string | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
}

export interface InventoryPickerOption {
  id: number;
  sku_code: string;
  item_name: string;
  category: string;
  available_quantity: number;
}

export async function listTerms(): Promise<AcademicTerm[]> {
  return db
    .select()
    .from(academicTerms)
    .orderBy(
      desc(academicTerms.is_active),
      desc(academicTerms.school_year),
      desc(academicTerms.trimester)
    );
}

export async function listProceduresWithEquipment(): Promise<
  ProcedureBundleWithEquipment[]
> {
  const procedures = await db
    .select()
    .from(clinicalProcedures)
    .orderBy(
      asc(clinicalProcedures.target_year_level),
      asc(clinicalProcedures.target_trimester),
      asc(clinicalProcedures.procedure_name)
    );

  const equipmentRows = await db
    .select({
      id: procedureEquipment.id,
      procedure_id: procedureEquipment.procedure_id,
      item_id: procedureEquipment.item_id,
      standard_quantity: procedureEquipment.standard_quantity,
      sku_code: inventoryItems.sku_code,
      item_name: inventoryItems.item_name,
      category: inventoryItems.category,
      available_quantity: inventoryItems.available_quantity,
    })
    .from(procedureEquipment)
    .innerJoin(
      inventoryItems,
      eq(procedureEquipment.item_id, inventoryItems.id)
    )
    .orderBy(asc(inventoryItems.sku_code));

  const mapByProcedure = new Map<number, ProcedureEquipmentDetail[]>();
  for (const row of equipmentRows) {
    const existing = mapByProcedure.get(row.procedure_id) ?? [];
    existing.push({
      id: row.id,
      item_id: row.item_id,
      sku_code: row.sku_code,
      item_name: row.item_name,
      category: row.category,
      standard_quantity: row.standard_quantity,
      available_quantity: row.available_quantity,
    });
    mapByProcedure.set(row.procedure_id, existing);
  }

  return procedures.map((proc) => ({
    ...proc,
    equipment: mapByProcedure.get(proc.id) ?? [],
  }));
}

export async function listInstructors(): Promise<
  ClinicalInstructorSummary[]
> {
  return db
    .select({
      id: users.id,
      id_number: users.id_number,
      full_name: users.full_name,
      email: users.email,
      department: users.department,
      status: users.status,
    })
    .from(users)
    .innerJoin(roles, eq(users.role_id, roles.id))
    .where(eq(roles.role_name, "Clinical Instructor"))
    .orderBy(asc(users.status), asc(users.full_name));
}

export async function listInventoryPickerOptions(): Promise<
  InventoryPickerOption[]
> {
  return db
    .select({
      id: inventoryItems.id,
      sku_code: inventoryItems.sku_code,
      item_name: inventoryItems.item_name,
      category: inventoryItems.category,
      available_quantity: inventoryItems.available_quantity,
    })
    .from(inventoryItems)
    .orderBy(asc(inventoryItems.item_name), asc(inventoryItems.sku_code));
}

export function normalizeSqlTime(timeValue: string): string {
  const trimmed = timeValue.trim();
  return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
}
