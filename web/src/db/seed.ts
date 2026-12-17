import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import * as schema from "./schema";

config({ path: ".env.local" });

const DEV_PASSWORD = "SupplyTrack2026!";

type SeedItem = {
  sku_code: string;
  item_name: string;
  category: string;
  is_disposable: boolean;
  total_quantity: number;
  available_quantity: number;
  min_stock_threshold: number;
  condition_status: "Available" | "In Use" | "Under Calibration" | "Damaged";
  calibration_due_at: string | null;
};

type SeedProcedure = {
  procedure_name: string;
  description: string;
  target_year_level: number;
  target_trimester: number;
  equipment: Array<{ sku_code: string; standard_quantity: number }>;
};

const INVENTORY_SEED: SeedItem[] = [
  // 11-item Administration of Intravenous Fluid kit
  {
    sku_code: "CNHS-IV-001",
    item_name: "IV Solution (0.9% NaCl 1L)",
    category: "IV Therapy & Fluids",
    is_disposable: true,
    total_quantity: 80,
    available_quantity: 80,
    min_stock_threshold: 20,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-002",
    item_name: "IV Administration Set",
    category: "IV Therapy & Fluids",
    is_disposable: true,
    total_quantity: 100,
    available_quantity: 100,
    min_stock_threshold: 25,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-003",
    item_name: "IV Pole",
    category: "IV Therapy & Fluids",
    is_disposable: false,
    total_quantity: 24,
    available_quantity: 24,
    min_stock_threshold: 6,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-004",
    item_name: "Tourniquet",
    category: "IV Therapy & Fluids",
    is_disposable: false,
    total_quantity: 45,
    available_quantity: 45,
    min_stock_threshold: 10,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-005",
    item_name: "Antiseptic Swab (70% Isopropyl Alcohol)",
    category: "Disposable Supplies & Antiseptics",
    is_disposable: true,
    total_quantity: 200,
    available_quantity: 200,
    min_stock_threshold: 40,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-006",
    item_name: "Means of IV Access (IV Cannula G20/G22)",
    category: "IV Therapy & Fluids",
    is_disposable: true,
    total_quantity: 120,
    available_quantity: 120,
    min_stock_threshold: 30,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-007",
    item_name: "Surgical Tape (Hypoallergenic 1-inch)",
    category: "Wound Care & Dressing",
    is_disposable: true,
    total_quantity: 90,
    available_quantity: 90,
    min_stock_threshold: 20,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-008",
    item_name: "Antiseptic Ointment (Povidone-Iodine)",
    category: "Disposable Supplies & Antiseptics",
    is_disposable: true,
    total_quantity: 60,
    available_quantity: 60,
    min_stock_threshold: 15,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-009",
    item_name: "Dressing Materials (Transparent Film / Gauze)",
    category: "Wound Care & Dressing",
    is_disposable: true,
    total_quantity: 150,
    available_quantity: 150,
    min_stock_threshold: 30,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-IV-010",
    item_name: "Arm Board",
    category: "IV Therapy & Fluids",
    is_disposable: false,
    total_quantity: 30,
    available_quantity: 30,
    min_stock_threshold: 8,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-PPE-001",
    item_name: "Clean Gloves (Box of 100 / Pair Pack)",
    category: "Personal Protective Equipment",
    is_disposable: true,
    total_quantity: 160,
    available_quantity: 160,
    min_stock_threshold: 35,
    condition_status: "Available",
    calibration_due_at: null,
  },

  // Vital Signs Taking apparatus
  {
    sku_code: "CNHS-VS-001",
    item_name: "Aneroid Sphygmomanometer (Adult Cuff)",
    category: "Diagnostic & Vital Signs",
    is_disposable: false,
    total_quantity: 32,
    available_quantity: 32,
    min_stock_threshold: 8,
    condition_status: "Available",
    calibration_due_at: "2027-02-15",
  },
  {
    sku_code: "CNHS-VS-002",
    item_name: "Dual-Head Clinical Stethoscope",
    category: "Diagnostic & Vital Signs",
    is_disposable: false,
    total_quantity: 36,
    available_quantity: 36,
    min_stock_threshold: 10,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-VS-003",
    item_name: "Digital Clinical Thermometer",
    category: "Diagnostic & Vital Signs",
    is_disposable: false,
    total_quantity: 40,
    available_quantity: 40,
    min_stock_threshold: 10,
    condition_status: "Available",
    calibration_due_at: "2027-01-20",
  },
  {
    sku_code: "CNHS-VS-004",
    item_name: "Fingertip Pulse Oximeter",
    category: "Diagnostic & Vital Signs",
    is_disposable: false,
    total_quantity: 25,
    available_quantity: 25,
    min_stock_threshold: 6,
    condition_status: "Available",
    calibration_due_at: "2027-03-10",
  },
  {
    sku_code: "CNHS-VS-005",
    item_name: "Penlight with Pupil Gauge",
    category: "Diagnostic & Vital Signs",
    is_disposable: false,
    total_quantity: 35,
    available_quantity: 35,
    min_stock_threshold: 8,
    condition_status: "Available",
    calibration_due_at: null,
  },

  // Bed Bath & Hygiene apparatus
  {
    sku_code: "CNHS-HYG-001",
    item_name: "Stainless Steel Bath Basin",
    category: "Patient Hygiene & Care",
    is_disposable: false,
    total_quantity: 20,
    available_quantity: 20,
    min_stock_threshold: 5,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-HYG-002",
    item_name: "Bath Thermometer",
    category: "Patient Hygiene & Care",
    is_disposable: false,
    total_quantity: 18,
    available_quantity: 18,
    min_stock_threshold: 5,
    condition_status: "Available",
    calibration_due_at: "2027-02-28",
  },
  {
    sku_code: "CNHS-HYG-003",
    item_name: "Hospital Linen Pack (Bath Towel, Washcloth, Flat Sheet)",
    category: "Patient Hygiene & Care",
    is_disposable: false,
    total_quantity: 30,
    available_quantity: 30,
    min_stock_threshold: 8,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-HYG-004",
    item_name: "Waterproof Bed Protector Pad",
    category: "Patient Hygiene & Care",
    is_disposable: false,
    total_quantity: 24,
    available_quantity: 24,
    min_stock_threshold: 6,
    condition_status: "Available",
    calibration_due_at: null,
  },

  // Medication Administration apparatus
  {
    sku_code: "CNHS-MED-001",
    item_name: "Stainless Steel Medication Tray",
    category: "Medication Administration",
    is_disposable: false,
    total_quantity: 28,
    available_quantity: 28,
    min_stock_threshold: 6,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-MED-002",
    item_name: "Graduated Medicine Cup (30 mL)",
    category: "Medication Administration",
    is_disposable: true,
    total_quantity: 150,
    available_quantity: 150,
    min_stock_threshold: 30,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-MED-003",
    item_name: "Sterile Disposable Syringe (3 mL / 5 mL)",
    category: "Medication Administration",
    is_disposable: true,
    total_quantity: 180,
    available_quantity: 180,
    min_stock_threshold: 40,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-MED-004",
    item_name: "Kidney Basin (Emesis Tray)",
    category: "General Nursing Apparatus",
    is_disposable: false,
    total_quantity: 35,
    available_quantity: 35,
    min_stock_threshold: 8,
    condition_status: "Available",
    calibration_due_at: null,
  },

  // Foley Catheterization & Surgical Wound Dressing apparatus
  {
    sku_code: "CNHS-CAT-001",
    item_name: "Sterile Foley Catheter Set (Fr 16, 2-Way)",
    category: "Catheterization & Sterile Sets",
    is_disposable: true,
    total_quantity: 50,
    available_quantity: 50,
    min_stock_threshold: 12,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-CAT-002",
    item_name: "Urinary Drainage Bag (2000 mL)",
    category: "Catheterization & Sterile Sets",
    is_disposable: true,
    total_quantity: 50,
    available_quantity: 50,
    min_stock_threshold: 12,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-CAT-003",
    item_name: "Sterile Gloves (Size 7.0 / 7.5)",
    category: "Personal Protective Equipment",
    is_disposable: true,
    total_quantity: 140,
    available_quantity: 140,
    min_stock_threshold: 30,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-WND-001",
    item_name: "Sterile Dressing Set (Thumb & Tissue Forceps, Scissors)",
    category: "Wound Care & Dressing",
    is_disposable: false,
    total_quantity: 26,
    available_quantity: 26,
    min_stock_threshold: 6,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-WND-002",
    item_name: "Sterile Gauze Pads (4x4 Pack)",
    category: "Wound Care & Dressing",
    is_disposable: true,
    total_quantity: 160,
    available_quantity: 160,
    min_stock_threshold: 35,
    condition_status: "Available",
    calibration_due_at: null,
  },
  {
    sku_code: "CNHS-WND-003",
    item_name: "Normal Saline Wound Irrigation Bottle (250 mL)",
    category: "Wound Care & Dressing",
    is_disposable: true,
    total_quantity: 70,
    available_quantity: 70,
    min_stock_threshold: 15,
    condition_status: "Available",
    calibration_due_at: null,
  },
];

const PROCEDURES_SEED: SeedProcedure[] = [
  {
    procedure_name: "Vital Signs Taking",
    description:
      "Baseline assessment of body temperature, pulse rate, respiratory rate, blood pressure, and oxygen saturation.",
    target_year_level: 1,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-VS-001", standard_quantity: 1 },
      { sku_code: "CNHS-VS-002", standard_quantity: 1 },
      { sku_code: "CNHS-VS-003", standard_quantity: 1 },
      { sku_code: "CNHS-VS-004", standard_quantity: 1 },
      { sku_code: "CNHS-VS-005", standard_quantity: 1 },
      { sku_code: "CNHS-IV-005", standard_quantity: 2 },
    ],
  },
  {
    procedure_name: "Bed Bath",
    description:
      "Complete hygienic cleansing of an immobilized patient in bed while preserving privacy, warmth, and skin integrity.",
    target_year_level: 1,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-HYG-001", standard_quantity: 1 },
      { sku_code: "CNHS-HYG-002", standard_quantity: 1 },
      { sku_code: "CNHS-HYG-003", standard_quantity: 1 },
      { sku_code: "CNHS-HYG-004", standard_quantity: 1 },
      { sku_code: "CNHS-PPE-001", standard_quantity: 1 },
    ],
  },
  {
    procedure_name: "Medication Administration",
    description:
      "Safe preparation and administration of oral and parenteral medications following the ten rights of medication safety.",
    target_year_level: 2,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-MED-001", standard_quantity: 1 },
      { sku_code: "CNHS-MED-002", standard_quantity: 2 },
      { sku_code: "CNHS-MED-003", standard_quantity: 2 },
      { sku_code: "CNHS-MED-004", standard_quantity: 1 },
      { sku_code: "CNHS-IV-005", standard_quantity: 3 },
      { sku_code: "CNHS-PPE-001", standard_quantity: 1 },
    ],
  },
  {
    procedure_name: "Administration of Intravenous Fluid",
    description:
      "Standard 11-item CNHS intravenous cannulation, fluid infusion setup, site stabilization, and aseptic dressing kit.",
    target_year_level: 2,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-IV-001", standard_quantity: 1 },
      { sku_code: "CNHS-IV-002", standard_quantity: 1 },
      { sku_code: "CNHS-IV-003", standard_quantity: 1 },
      { sku_code: "CNHS-IV-004", standard_quantity: 1 },
      { sku_code: "CNHS-IV-005", standard_quantity: 3 },
      { sku_code: "CNHS-IV-006", standard_quantity: 1 },
      { sku_code: "CNHS-IV-007", standard_quantity: 1 },
      { sku_code: "CNHS-IV-008", standard_quantity: 1 },
      { sku_code: "CNHS-IV-009", standard_quantity: 1 },
      { sku_code: "CNHS-IV-010", standard_quantity: 1 },
      { sku_code: "CNHS-PPE-001", standard_quantity: 1 },
    ],
  },
  {
    procedure_name: "Foley Catheterization",
    description:
      "Aseptic insertion and closed-system connection of an indwelling urinary catheter for clinical return demonstration.",
    target_year_level: 3,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-CAT-001", standard_quantity: 1 },
      { sku_code: "CNHS-CAT-002", standard_quantity: 1 },
      { sku_code: "CNHS-CAT-003", standard_quantity: 1 },
      { sku_code: "CNHS-IV-008", standard_quantity: 1 },
      { sku_code: "CNHS-HYG-004", standard_quantity: 1 },
      { sku_code: "CNHS-MED-004", standard_quantity: 1 },
    ],
  },
  {
    procedure_name: "Surgical Wound Dressing",
    description:
      "Sterile wound inspection, irrigation, cleansing, and dry/wet-to-dry dressing replacement for post-operative care.",
    target_year_level: 4,
    target_trimester: 1,
    equipment: [
      { sku_code: "CNHS-WND-001", standard_quantity: 1 },
      { sku_code: "CNHS-WND-002", standard_quantity: 2 },
      { sku_code: "CNHS-WND-003", standard_quantity: 1 },
      { sku_code: "CNHS-IV-007", standard_quantity: 1 },
      { sku_code: "CNHS-IV-008", standard_quantity: 1 },
      { sku_code: "CNHS-CAT-003", standard_quantity: 1 },
      { sku_code: "CNHS-MED-004", standard_quantity: 1 },
    ],
  },
];

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is missing in web/.env.local.");
  }

  const pool = mysql.createPool({
    uri: databaseUrl,
    waitForConnections: true,
    connectionLimit: 5,
  });

  const db = drizzle(pool, { schema, mode: "default" });

  try {
    // 1. Seed 3 Roles
    for (const role_name of schema.ROLE_NAMES) {
      await db
        .insert(schema.roles)
        .values({ role_name })
        .onDuplicateKeyUpdate({ set: { role_name } });
    }

    const roleRows = await db.select().from(schema.roles);
    const roleMap = new Map(roleRows.map((r) => [r.role_name, r.id]));

    // 2. Seed Active Academic Term (SY 2026-2027, Trimester 1)
    await db
      .update(schema.academicTerms)
      .set({ is_active: false });

    await db
      .insert(schema.academicTerms)
      .values({
        school_year: "2026-2027",
        trimester: 1,
        start_date: "2026-08-10",
        end_date: "2026-11-28",
        is_active: true,
        reservation_intake_open: true,
        operating_hours_start: "07:30:00",
        operating_hours_end: "17:00:00",
      })
      .onDuplicateKeyUpdate({
        set: {
          start_date: "2026-08-10",
          end_date: "2026-11-28",
          is_active: true,
          reservation_intake_open: true,
          operating_hours_start: "07:30:00",
          operating_hours_end: "17:00:00",
        },
      });

    // 3. Seed Users (1 CSR Custodian, 2 Clinical Instructors, 8 Nursing Students across Levels I-IV)
    const passwordHash = await bcrypt.hash(DEV_PASSWORD, 10);

    const userSeed = [
      {
        role_name: "CSR Custodian" as const,
        id_number: "CSR-2026-001",
        full_name: "Marisol D. Villanueva, RN",
        email: "csr.custodian@htu.edu.ph",
        year_level: null,
        department: "CNHS Central Supply Room",
        status: "Active" as const,
      },
      {
        role_name: "Clinical Instructor" as const,
        id_number: "CI-2026-001",
        full_name: "Prof. Clarissa M. Bautista, MAN, RN",
        email: "clarissa.bautista@htu.edu.ph",
        year_level: null,
        department: "College of Nursing and Health Sciences",
        status: "Active" as const,
      },
      {
        role_name: "Clinical Instructor" as const,
        id_number: "CI-2026-002",
        full_name: "Prof. Rafael T. Navarro, MAN, RN",
        email: "rafael.navarro@htu.edu.ph",
        year_level: null,
        department: "College of Nursing and Health Sciences",
        status: "Active" as const,
      },
      // Level I Students
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-26-0101",
        full_name: "Alyssa Mae R. Mendoza",
        email: "alyssa.mendoza@htu.edu.ph",
        year_level: 1,
        department: "BS Nursing",
        status: "Active" as const,
      },
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-26-0102",
        full_name: "Joshua Kyle P. Abad",
        email: "joshua.abad@htu.edu.ph",
        year_level: 1,
        department: "BS Nursing",
        status: "Active" as const,
      },
      // Level II Students
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-25-0201",
        full_name: "Patricia Anne L. Soriano",
        email: "patricia.soriano@htu.edu.ph",
        year_level: 2,
        department: "BS Nursing",
        status: "Active" as const,
      },
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-25-0202",
        full_name: "Miguel Angelo C. Dizon",
        email: "miguel.dizon@htu.edu.ph",
        year_level: 2,
        department: "BS Nursing",
        status: "Active" as const,
      },
      // Level III Students
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-24-0301",
        full_name: "Bianca Nicole V. Reyes",
        email: "bianca.reyes@htu.edu.ph",
        year_level: 3,
        department: "BS Nursing",
        status: "Active" as const,
      },
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-24-0302",
        full_name: "Carlo Sebastian G. Flores",
        email: "carlo.flores@htu.edu.ph",
        year_level: 3,
        department: "BS Nursing",
        status: "Active" as const,
      },
      // Level IV Students
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-23-0401",
        full_name: "Hannah Camille S. Pangilinan",
        email: "hannah.pangilinan@htu.edu.ph",
        year_level: 4,
        department: "BS Nursing",
        status: "Active" as const,
      },
      {
        role_name: "Nursing Student" as const,
        id_number: "BSN-23-0402",
        full_name: "Gabriel Luis E. Castillo",
        email: "gabriel.castillo@htu.edu.ph",
        year_level: 4,
        department: "BS Nursing",
        status: "Active" as const,
      },
    ];

    for (const u of userSeed) {
      const roleId = roleMap.get(u.role_name);
      if (!roleId) {
        throw new Error(`Role not found: ${u.role_name}`);
      }
      await db
        .insert(schema.users)
        .values({
          role_id: roleId,
          id_number: u.id_number,
          full_name: u.full_name,
          email: u.email,
          year_level: u.year_level,
          department: u.department,
          password_hash: passwordHash,
          status: u.status,
        })
        .onDuplicateKeyUpdate({
          set: {
            role_id: roleId,
            full_name: u.full_name,
            email: u.email,
            year_level: u.year_level,
            department: u.department,
            password_hash: passwordHash,
            status: u.status,
          },
        });
    }

    // 4. Seed Inventory Items (30 CNHS reusable & disposable items)
    for (const item of INVENTORY_SEED) {
      await db
        .insert(schema.inventoryItems)
        .values({
          ...item,
          image_url: null,
        })
        .onDuplicateKeyUpdate({
          set: {
            item_name: item.item_name,
            category: item.category,
            is_disposable: item.is_disposable,
            total_quantity: item.total_quantity,
            available_quantity: item.available_quantity,
            min_stock_threshold: item.min_stock_threshold,
            condition_status: item.condition_status,
            calibration_due_at: item.calibration_due_at,
          },
        });
    }

    const itemRows = await db.select().from(schema.inventoryItems);
    const itemMap = new Map(itemRows.map((i) => [i.sku_code, i.id]));

    // 5. Seed Clinical Procedures & Procedure Equipment Maps
    for (const proc of PROCEDURES_SEED) {
      await db
        .insert(schema.clinicalProcedures)
        .values({
          procedure_name: proc.procedure_name,
          description: proc.description,
          target_year_level: proc.target_year_level,
          target_trimester: proc.target_trimester,
        })
        .onDuplicateKeyUpdate({
          set: {
            description: proc.description,
            target_year_level: proc.target_year_level,
            target_trimester: proc.target_trimester,
          },
        });

      const [procedureRow] = await db
        .select()
        .from(schema.clinicalProcedures)
        .where(eq(schema.clinicalProcedures.procedure_name, proc.procedure_name));

      if (!procedureRow) {
        throw new Error(`Procedure not found after upsert: ${proc.procedure_name}`);
      }

      for (const eqItem of proc.equipment) {
        const itemId = itemMap.get(eqItem.sku_code);
        if (!itemId) {
          throw new Error(`Inventory SKU not found: ${eqItem.sku_code}`);
        }
        await db
          .insert(schema.procedureEquipment)
          .values({
            procedure_id: procedureRow.id,
            item_id: itemId,
            standard_quantity: eqItem.standard_quantity,
          })
          .onDuplicateKeyUpdate({
            set: {
              standard_quantity: eqItem.standard_quantity,
            },
          });
      }
    }

    // 6. Seed realistic HTU Walk-In Borrowers (non-nursing / guest faculty)
    const walkInSeed = [
      {
        id_number: "FAC-CAS-011",
        full_name: "Prof. Danilo R. Mercado",
        borrower_type: "Faculty" as const,
        department: "College of Arts and Sciences",
        contact_number: "09175550112",
        status: "Active" as const,
      },
      {
        id_number: "EXT-BIO-004",
        full_name: "Ma. Lourdes T. Santos, RMT",
        borrower_type: "External Staff" as const,
        department: "HTU University Clinic",
        contact_number: "09185550148",
        status: "Active" as const,
      },
    ];

    for (const walkIn of walkInSeed) {
      await db
        .insert(schema.walkInBorrowers)
        .values(walkIn)
        .onDuplicateKeyUpdate({
          set: {
            full_name: walkIn.full_name,
            borrower_type: walkIn.borrower_type,
            department: walkIn.department,
            contact_number: walkIn.contact_number,
          },
        });
    }

    // Verification summary
    const [activeTerm] = await db
      .select()
      .from(schema.academicTerms)
      .where(
        and(
          eq(schema.academicTerms.school_year, "2026-2027"),
          eq(schema.academicTerms.trimester, 1)
        )
      );

    console.log("SupplyTrack seed completed successfully:");
    console.log(`- Roles: ${roleRows.length}`);
    console.log(
      `- Active Academic Term: ${activeTerm?.school_year} Trimester ${activeTerm?.trimester} (intake open: ${activeTerm?.reservation_intake_open})`
    );
    console.log(`- Users: ${userSeed.length} (1 CSR Custodian, 2 Clinical Instructors, 8 Nursing Students Levels I-IV)`);
    console.log(`- Inventory Items: ${itemRows.length}`);
    console.log(`- Clinical Procedures: ${PROCEDURES_SEED.length} (Administration of Intravenous Fluid = 11 items)`);
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
