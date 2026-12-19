export interface PromotionCandidate {
  id: number;
  year_level: number | null;
  status: "Active" | "Clearance Freeze" | "Inactive";
  activeBorrowingCount: number;
}

export interface PromotionPlan {
  toLevel2: number[];
  toLevel3: number[];
  toLevel4: number[];
  toGraduateInactive: number[];
  skippedInactive: number;
  skippedLevel4Kept: number;
  skippedLevel4WithHoldOrBorrowing: number;
}

/**
 * Computes the batch year-level promotion plan for Nursing Students:
 * - Active or Clearance Freeze students in Levels 1, 2, 3 advance +1 year level.
 * - Inactive students are always skipped.
 * - Level 4 students stay at Level 4 unless `graduateLevel4` is true, in which case
 *   only Active Level 4 students with zero active borrowings are marked Inactive.
 */
export function computePromotionPlan(
  candidates: PromotionCandidate[],
  options: { graduateLevel4?: boolean } = {}
): PromotionPlan {
  const toLevel2: number[] = [];
  const toLevel3: number[] = [];
  const toLevel4: number[] = [];
  const toGraduateInactive: number[] = [];
  let skippedInactive = 0;
  let skippedLevel4Kept = 0;
  let skippedLevel4WithHoldOrBorrowing = 0;

  for (const student of candidates) {
    if (student.status === "Inactive") {
      skippedInactive += 1;
      continue;
    }

    if (student.year_level === 1) {
      toLevel2.push(student.id);
    } else if (student.year_level === 2) {
      toLevel3.push(student.id);
    } else if (student.year_level === 3) {
      toLevel4.push(student.id);
    } else if (student.year_level === 4) {
      if (!options.graduateLevel4) {
        skippedLevel4Kept += 1;
      } else if (
        student.status === "Clearance Freeze" ||
        student.activeBorrowingCount > 0
      ) {
        skippedLevel4WithHoldOrBorrowing += 1;
      } else {
        toGraduateInactive.push(student.id);
      }
    }
  }

  return {
    toLevel2,
    toLevel3,
    toLevel4,
    toGraduateInactive,
    skippedInactive,
    skippedLevel4Kept,
    skippedLevel4WithHoldOrBorrowing,
  };
}
