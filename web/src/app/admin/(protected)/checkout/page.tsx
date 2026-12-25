import { asc } from "drizzle-orm";
import {
  clinicalProcedures,
  db,
  inventoryItems,
  procedureEquipment,
} from "@/db";
import { listWalkInBorrowers } from "@/lib/borrowings";
import { isDesktopMode } from "@/lib/desktop-mode";
import {
  listInventoryFromSqlite,
  listProceduresFromSqlite,
  listWalkInsFromSqlite,
} from "@/lib/desktop-sqlite";
import {
  CounterCheckout,
  type CheckoutProcedureOption,
} from "@/components/admin/counter-checkout";

export const dynamic = "force-dynamic";

function computeDefaultDueLocal(): string {
  const twoHoursLater = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(twoHoursLater);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

interface AdminCheckoutPageProps {
  searchParams?: {
    reservation?: string;
  };
}

export default async function AdminCheckoutPage({
  searchParams,
}: AdminCheckoutPageProps) {
  const parsedReservationId = searchParams?.reservation
    ? Number(searchParams.reservation)
    : null;
  const initialReservationId =
    parsedReservationId &&
    Number.isInteger(parsedReservationId) &&
    parsedReservationId > 0
      ? parsedReservationId
      : null;

  if (isDesktopMode()) {
    const inventory = listInventoryFromSqlite();
    const procedures: CheckoutProcedureOption[] = listProceduresFromSqlite().map(
      (p) => ({
        id: p.id,
        procedure_name: p.procedure_name,
        target_year_level: p.target_year_level,
        target_trimester: p.target_trimester,
        equipment: p.equipment,
      })
    );
    const walkIns = listWalkInsFromSqlite();

    return (
      <CounterCheckout
        initialInventory={inventory}
        procedures={procedures}
        initialWalkIns={walkIns}
        defaultDueLocal={computeDefaultDueLocal()}
        initialReservationId={initialReservationId}
      />
    );
  }

  const [inventory, procRows, procEqRows, walkIns] = await Promise.all([
    db
      .select()
      .from(inventoryItems)
      .orderBy(asc(inventoryItems.category), asc(inventoryItems.item_name)),
    db
      .select()
      .from(clinicalProcedures)
      .orderBy(
        asc(clinicalProcedures.target_year_level),
        asc(clinicalProcedures.procedure_name)
      ),
    db.select().from(procedureEquipment),
    listWalkInBorrowers(),
  ]);

  const eqMap = new Map<
    number,
    Array<{ item_id: number; standard_quantity: number }>
  >();
  for (const row of procEqRows) {
    const list = eqMap.get(row.procedure_id) ?? [];
    list.push({
      item_id: row.item_id,
      standard_quantity: row.standard_quantity,
    });
    eqMap.set(row.procedure_id, list);
  }

  const procedures: CheckoutProcedureOption[] = procRows.map((p) => ({
    id: p.id,
    procedure_name: p.procedure_name,
    target_year_level: p.target_year_level,
    target_trimester: p.target_trimester,
    equipment: eqMap.get(p.id) ?? [],
  }));

  return (
    <CounterCheckout
      initialInventory={inventory}
      procedures={procedures}
      initialWalkIns={walkIns}
      defaultDueLocal={computeDefaultDueLocal()}
      initialReservationId={initialReservationId}
    />
  );
}
