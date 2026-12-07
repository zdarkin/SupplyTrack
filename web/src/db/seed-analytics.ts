import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

config({ path: ".env.local" });

const DAY_MS = 24 * 60 * 60 * 1000;

interface HistoricalTxSpec {
  daysAgo: number;
  manilaHour: number;
  durationHours: number;
  procedureIndex: number;
  studentIndex: number;
  multiplier: number;
  damageFirstReusable: boolean;
}

const TX_SPECS: HistoricalTxSpec[] = [
  // Week -7 (43-49 days ago)
  { daysAgo: 48, manilaHour: 8, durationHours: 2, procedureIndex: 0, studentIndex: 0, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 46, manilaHour: 10, durationHours: 2, procedureIndex: 1, studentIndex: 1, multiplier: 1, damageFirstReusable: false },
  { daysAgo: 45, manilaHour: 13, durationHours: 2, procedureIndex: 2, studentIndex: 2, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 43, manilaHour: 10, durationHours: 3, procedureIndex: 3, studentIndex: 3, multiplier: 1, damageFirstReusable: false },

  // Week -6 (36-42 days ago)
  { daysAgo: 41, manilaHour: 9, durationHours: 2, procedureIndex: 0, studentIndex: 4, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 39, manilaHour: 10, durationHours: 2, procedureIndex: 4, studentIndex: 5, multiplier: 2, damageFirstReusable: true },
  { daysAgo: 38, manilaHour: 14, durationHours: 2, procedureIndex: 1, studentIndex: 6, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 36, manilaHour: 11, durationHours: 2, procedureIndex: 5, studentIndex: 7, multiplier: 1, damageFirstReusable: false },

  // Week -5 (29-35 days ago)
  { daysAgo: 34, manilaHour: 8, durationHours: 2, procedureIndex: 2, studentIndex: 0, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 32, manilaHour: 10, durationHours: 2, procedureIndex: 0, studentIndex: 1, multiplier: 3, damageFirstReusable: false },
  { daysAgo: 31, manilaHour: 13, durationHours: 3, procedureIndex: 3, studentIndex: 2, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 29, manilaHour: 15, durationHours: 2, procedureIndex: 4, studentIndex: 3, multiplier: 1, damageFirstReusable: false },

  // Week -4 (22-28 days ago)
  { daysAgo: 27, manilaHour: 9, durationHours: 2, procedureIndex: 1, studentIndex: 4, multiplier: 3, damageFirstReusable: false },
  { daysAgo: 25, manilaHour: 10, durationHours: 2, procedureIndex: 0, studentIndex: 5, multiplier: 3, damageFirstReusable: false },
  { daysAgo: 24, manilaHour: 14, durationHours: 2, procedureIndex: 2, studentIndex: 6, multiplier: 2, damageFirstReusable: true },
  { daysAgo: 22, manilaHour: 10, durationHours: 2, procedureIndex: 5, studentIndex: 7, multiplier: 2, damageFirstReusable: false },

  // Week -3 (15-21 days ago)
  { daysAgo: 20, manilaHour: 8, durationHours: 2, procedureIndex: 0, studentIndex: 0, multiplier: 4, damageFirstReusable: false },
  { daysAgo: 18, manilaHour: 10, durationHours: 2, procedureIndex: 3, studentIndex: 1, multiplier: 2, damageFirstReusable: false },
  { daysAgo: 17, manilaHour: 13, durationHours: 3, procedureIndex: 1, studentIndex: 2, multiplier: 3, damageFirstReusable: false },
  { daysAgo: 15, manilaHour: 10, durationHours: 2, procedureIndex: 4, studentIndex: 3, multiplier: 2, damageFirstReusable: false },

  // Week -2 (8-14 days ago)
  { daysAgo: 13, manilaHour: 9, durationHours: 2, procedureIndex: 2, studentIndex: 4, multiplier: 3, damageFirstReusable: false },
  { daysAgo: 11, manilaHour: 10, durationHours: 2, procedureIndex: 0, studentIndex: 5, multiplier: 5, damageFirstReusable: true },
  { daysAgo: 10, manilaHour: 14, durationHours: 2, procedureIndex: 1, studentIndex: 6, multiplier: 4, damageFirstReusable: false },
  { daysAgo: 8, manilaHour: 11, durationHours: 2, procedureIndex: 3, studentIndex: 7, multiplier: 3, damageFirstReusable: false },

  // Week -1 (1-7 days ago — peak pre-return-demo week)
  { daysAgo: 6, manilaHour: 8, durationHours: 2, procedureIndex: 0, studentIndex: 0, multiplier: 6, damageFirstReusable: false },
  { daysAgo: 4, manilaHour: 10, durationHours: 2, procedureIndex: 1, studentIndex: 1, multiplier: 5, damageFirstReusable: false },
  { daysAgo: 3, manilaHour: 10, durationHours: 2, procedureIndex: 2, studentIndex: 2, multiplier: 4, damageFirstReusable: false },
  { daysAgo: 1, manilaHour: 13, durationHours: 2, procedureIndex: 4, studentIndex: 3, multiplier: 4, damageFirstReusable: false },
];

async function seedAnalyticsHistory() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing in web/.env.local.");
  }

  const pool = mysql.createPool({
    uri: databaseUrl,
    waitForConnections: true,
    connectionLimit: 5,
    enableKeepAlive: true,
    connectTimeout: 15000,
  });

  const db = drizzle(pool, { schema, mode: "default" });

  try {
    const [countRow] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(schema.borrowingTransactions);

    const existingCount = Number(countRow?.count ?? 0);
    if (existingCount >= 10) {
      console.log(
        `Analytics history already present (${existingCount} borrowing transactions found). Skipping seed.`
      );
      return;
    }

    const [roleRows, allUsers, allProcedures, allProcEquipment, allInventory] =
      await Promise.all([
        db.select().from(schema.roles),
        db.select().from(schema.users),
        db.select().from(schema.clinicalProcedures),
        db.select().from(schema.procedureEquipment),
        db.select().from(schema.inventoryItems),
      ]);

    const roleById = new Map(roleRows.map((r) => [r.id, r.role_name]));
    const custodian = allUsers.find(
      (u) => roleById.get(u.role_id) === "CSR Custodian"
    );
    const students = allUsers.filter(
      (u) => roleById.get(u.role_id) === "Nursing Student"
    );

    if (!custodian || students.length === 0 || allProcedures.length === 0) {
      throw new Error(
        "Base users and clinical procedures must be seeded first (run npm run db:seed)."
      );
    }

    const invMap = new Map(allInventory.map((i) => [i.id, i]));
    const equipByProc = new Map<
      number,
      Array<{ item_id: number; standard_quantity: number }>
    >();
    for (const pe of allProcEquipment) {
      const list = equipByProc.get(pe.procedure_id) ?? [];
      list.push({
        item_id: pe.item_id,
        standard_quantity: pe.standard_quantity,
      });
      equipByProc.set(pe.procedure_id, list);
    }

    const nowMs = Date.now();
    // Anchor at today's Manila midnight in UTC
    const todayManila = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
    }).format(new Date(nowMs));
    const [y, m, d] = todayManila.split("-").map(Number);
    const todayManilaMidnightUtcMs = Date.UTC(y, m - 1, d) - 8 * 60 * 60 * 1000;

    let insertedCount = 0;

    await db.transaction(async (tx) => {
      for (const spec of TX_SPECS) {
        const proc = allProcedures[spec.procedureIndex % allProcedures.length];
        const student = students[spec.studentIndex % students.length];
        const procItems = equipByProc.get(proc.id) ?? [];
        if (procItems.length === 0) continue;

        const borrowedAt = new Date(
          todayManilaMidnightUtcMs -
            spec.daysAgo * DAY_MS +
            spec.manilaHour * 60 * 60 * 1000
        );
        const dueAt = new Date(
          borrowedAt.getTime() + spec.durationHours * 60 * 60 * 1000
        );
        const returnedAt = new Date(dueAt.getTime() - 10 * 60 * 1000);

        const [txInsert] = await tx.insert(schema.borrowingTransactions).values({
          reservation_id: null,
          borrower_id: student.id,
          walk_in_borrower_id: null,
          processed_by_id: custodian.id,
          procedure_id: proc.id,
          status: "Returned",
          borrowed_at: borrowedAt,
          due_at: dueAt,
          returned_at: returnedAt,
        });

        const borrowingId = Number(txInsert.insertId);
        let flaggedDamage = false;

        const itemRows = procItems.map((pe) => {
          const item = invMap.get(pe.item_id);
          const isDisposable = item?.is_disposable ?? false;
          const qty = Math.max(1, pe.standard_quantity * spec.multiplier);

          let returnCondition: "Good" | "Minor Wear" | "Damaged" | "Consumed" =
            isDisposable ? "Consumed" : "Good";
          let damagedQty = 0;
          let notes: string | null = null;

          if (!isDisposable && spec.damageFirstReusable && !flaggedDamage) {
            flaggedDamage = true;
            returnCondition = "Damaged";
            damagedQty = 1;
            notes = "Minor wear/damage recorded during return demonstration inspection.";
          }

          return {
            borrowing_id: borrowingId,
            item_id: pe.item_id,
            quantity: qty,
            return_condition: returnCondition,
            damaged_quantity: damagedQty,
            condition_notes: notes,
          };
        });

        await tx.insert(schema.borrowingItems).values(itemRows);
        insertedCount += 1;
      }
    });

    console.log(
      `Seeded ${insertedCount} historical borrowing transactions for Stock Data Analysis.`
    );
  } finally {
    await pool.end();
  }
}

seedAnalyticsHistory().catch((err) => {
  console.error("Analytics seed failed:", err);
  process.exit(1);
});
