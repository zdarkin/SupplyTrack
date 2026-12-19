export type SemanticTone =
  | "pending"
  | "waiting"
  | "active"
  | "approved"
  | "danger"
  | "neutral";

/**
 * WCAG AA verified semantic foreground colors against both #FFFFFF and #F4F4F5.
 * - pending  (Amber / Dark Yellow): #854D0E (6.85:1 on white, 6.23:1 on #F4F4F5)
 * - waiting  (Orange):              #C2410C (5.18:1 on white, 4.71:1 on #F4F4F5)
 * - active   (Blue):                #005C8A (7.25:1 on white, 6.59:1 on #F4F4F5)
 * - approved (Green):               #166534 (7.13:1 on white, 6.49:1 on #F4F4F5)
 * - danger   (Red):                 #B91C1C (6.47:1 on white, 5.89:1 on #F4F4F5)
 * - neutral  (Slate):               #3F4756
 */
const STATUS_TEXT_CLASSES: Record<SemanticTone, string> = {
  pending: "text-[#854D0E] dark:text-[#FDE68A]",
  waiting: "text-[#C2410C] dark:text-[#FDBA74]",
  active: "text-[#005C8A] dark:text-[#7DD3FC]",
  approved: "text-[#166534] dark:text-[#86EFAC]",
  danger: "text-[#B91C1C] dark:text-[#FCA5A5]",
  neutral: "text-[#3F4756] dark:text-[#CBD5E1]",
};

const STATUS_BADGE_CLASSES: Record<SemanticTone, string> = {
  pending: "bg-[#FEF9C3] text-[#854D0E] hover:bg-[#FEF9C3] dark:bg-[#451A03] dark:text-[#FDE68A]",
  waiting: "bg-[#FFEDD5] text-[#C2410C] hover:bg-[#FFEDD5] dark:bg-[#431407] dark:text-[#FDBA74]",
  active: "bg-[#E7F2F8] text-[#005C8A] hover:bg-[#E7F2F8] dark:bg-[#0C2C44] dark:text-[#7DD3FC]",
  approved: "bg-[#DCFCE7] text-[#166534] hover:bg-[#DCFCE7] dark:bg-[#052E16] dark:text-[#86EFAC]",
  danger: "bg-[#FEE2E2] text-[#B91C1C] hover:bg-[#FEE2E2] dark:bg-[#450A0A] dark:text-[#FCA5A5]",
  neutral: "bg-[#F4F4F5] text-[#52525B] hover:bg-[#F4F4F5] dark:bg-[#1E293B] dark:text-[#CBD5E1]",
};

const STATUS_TAB_TRIGGER_CLASSES: Record<SemanticTone, string> = {
  pending:
    "rounded-md bg-transparent text-[#854D0E] hover:text-[#854D0E] data-active:bg-white data-active:text-[#854D0E] data-active:shadow-sm data-active:font-bold dark:text-[#FDE68A] dark:data-active:bg-[#1E293B] dark:data-active:text-[#FDE68A]",
  waiting:
    "rounded-md bg-transparent text-[#C2410C] hover:text-[#C2410C] data-active:bg-white data-active:text-[#C2410C] data-active:shadow-sm data-active:font-bold dark:text-[#FDBA74] dark:data-active:bg-[#1E293B] dark:data-active:text-[#FDBA74]",
  active:
    "rounded-md bg-transparent text-[#005C8A] hover:text-[#005C8A] data-active:bg-white data-active:text-[#005C8A] data-active:shadow-sm data-active:font-bold dark:text-[#7DD3FC] dark:data-active:bg-[#1E293B] dark:data-active:text-[#7DD3FC]",
  approved:
    "rounded-md bg-transparent text-[#166534] hover:text-[#166534] data-active:bg-white data-active:text-[#166534] data-active:shadow-sm data-active:font-bold dark:text-[#86EFAC] dark:data-active:bg-[#1E293B] dark:data-active:text-[#86EFAC]",
  danger:
    "rounded-md bg-transparent text-[#B91C1C] hover:text-[#B91C1C] data-active:bg-white data-active:text-[#B91C1C] data-active:shadow-sm data-active:font-bold dark:text-[#FCA5A5] dark:data-active:bg-[#1E293B] dark:data-active:text-[#FCA5A5]",
  neutral:
    "rounded-md bg-transparent text-[#3F4756] hover:text-[#18181B] data-active:bg-white data-active:text-[#18181B] data-active:shadow-sm data-active:font-bold dark:text-[#CBD5E1] dark:data-active:bg-[#1E293B] dark:data-active:text-[#F8FAFC]",
};

const STATUS_PILL_BASE_CLASSES: Record<SemanticTone, { active: string; inactive: string }> = {
  pending: {
    active: "bg-white text-[#854D0E] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#FDE68A]",
    inactive: "bg-transparent text-[#854D0E] font-medium hover:bg-white/60 dark:text-[#FDE68A] dark:hover:bg-[#1E293B]/60",
  },
  waiting: {
    active: "bg-white text-[#C2410C] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#FDBA74]",
    inactive: "bg-transparent text-[#C2410C] font-medium hover:bg-white/60 dark:text-[#FDBA74] dark:hover:bg-[#1E293B]/60",
  },
  active: {
    active: "bg-white text-[#005C8A] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#7DD3FC]",
    inactive: "bg-transparent text-[#005C8A] font-medium hover:bg-white/60 dark:text-[#7DD3FC] dark:hover:bg-[#1E293B]/60",
  },
  approved: {
    active: "bg-white text-[#166534] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#86EFAC]",
    inactive: "bg-transparent text-[#166534] font-medium hover:bg-white/60 dark:text-[#86EFAC] dark:hover:bg-[#1E293B]/60",
  },
  danger: {
    active: "bg-white text-[#B91C1C] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#FCA5A5]",
    inactive: "bg-transparent text-[#B91C1C] font-medium hover:bg-white/60 dark:text-[#FCA5A5] dark:hover:bg-[#1E293B]/60",
  },
  neutral: {
    active: "bg-white text-[#18181B] font-bold shadow-sm dark:bg-[#1E293B] dark:text-[#F8FAFC]",
    inactive: "bg-transparent text-[#3F4756] font-medium hover:bg-white/60 dark:text-[#CBD5E1] dark:hover:bg-[#1E293B]/60",
  },
};

export function getStatusTextClass(tone: SemanticTone): string {
  return STATUS_TEXT_CLASSES[tone];
}

export function getStatusBadgeClass(tone: SemanticTone): string {
  return STATUS_BADGE_CLASSES[tone];
}

export function getStatusTabTriggerClass(tone: SemanticTone): string {
  return STATUS_TAB_TRIGGER_CLASSES[tone];
}

export function getStatusPillButtonClass(
  tone: SemanticTone,
  isActive: boolean
): string {
  return isActive
    ? STATUS_PILL_BASE_CLASSES[tone].active
    : STATUS_PILL_BASE_CLASSES[tone].inactive;
}
