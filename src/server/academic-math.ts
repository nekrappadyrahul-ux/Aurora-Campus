export interface GradingRule {
  minPercent: number;
  grade: string;
  gradePoint: number;
}

export const DEFAULT_GRADING_RULES: GradingRule[] = [
  { minPercent: 90, grade: 'O', gradePoint: 10 },
  { minPercent: 80, grade: 'A+', gradePoint: 9 },
  { minPercent: 70, grade: 'A', gradePoint: 8 },
  { minPercent: 60, grade: 'B+', gradePoint: 7 },
  { minPercent: 50, grade: 'B', gradePoint: 6 },
  { minPercent: 40, grade: 'C', gradePoint: 5 },
  { minPercent: 0, grade: 'F', gradePoint: 0 },
];

export function calculateGrade(
  obtained: number,
  maximum: number,
  rules: GradingRule[] = DEFAULT_GRADING_RULES,
): { percentage: number; grade: string; gradePoint: number; passed: boolean } {
  if (maximum <= 0) {
    return { percentage: 0, grade: 'F', gradePoint: 0, passed: false };
  }
  const percentage = Math.round(((obtained / maximum) * 100) * 100) / 100;
  const sorted = [...rules].sort((a, b) => b.minPercent - a.minPercent);
  const matched = sorted.find((r) => percentage >= r.minPercent) ?? {
    minPercent: 0,
    grade: 'F',
    gradePoint: 0,
  };
  return {
    percentage,
    grade: matched.grade,
    gradePoint: matched.gradePoint,
    passed: matched.gradePoint > 0,
  };
}

export function calculateSgpa(
  subjects: Array<{ credits: number; gradePoint: number }>,
): { sgpa: number; totalCredits: number; earnedCredits: number } {
  let totalCredits = 0;
  let earnedCredits = 0;
  let weightedSum = 0;
  for (const subj of subjects) {
    totalCredits += subj.credits;
    if (subj.gradePoint > 0) {
      earnedCredits += subj.credits;
    }
    weightedSum += subj.credits * subj.gradePoint;
  }
  if (totalCredits === 0) return { sgpa: 0, totalCredits: 0, earnedCredits: 0 };
  const sgpa = Math.round((weightedSum / totalCredits) * 100) / 100;
  return { sgpa, totalCredits, earnedCredits };
}

export function calculateAttendanceStats(
  records: Array<{ status: string }>,
  shortageThreshold = 75,
): {
  total: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  percentage: number;
  isShortage: boolean;
} {
  const total = records.length;
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;

  for (const r of records) {
    if (r.status === 'PRESENT') present++;
    else if (r.status === 'LATE') late++;
    else if (r.status === 'EXCUSED') excused++;
    else absent++;
  }

  if (total === 0) {
    return { total: 0, present: 0, late: 0, excused: 0, absent: 0, percentage: 100, isShortage: false };
  }

  // Late counts as 0.75 credit, Excused counts as full credit
  const effectivePresent = present + excused + late * 0.75;
  const percentage = Math.round((effectivePresent / total) * 1000) / 10;
  return {
    total,
    present,
    late,
    excused,
    absent,
    percentage,
    isShortage: percentage < shortageThreshold,
  };
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export interface TimetableSlotCandidate {
  id?: number;
  sectionId: number;
  facultyId: number;
  classroomId: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

export function detectTimetableConflict(
  existingSlots: TimetableSlotCandidate[],
  candidate: TimetableSlotCandidate,
): string | null {
  const candStart = timeToMinutes(candidate.startTime);
  const candEnd = timeToMinutes(candidate.endTime);
  if (candEnd <= candStart) {
    return 'End time must be after start time.';
  }

  for (const slot of existingSlots) {
    if (candidate.id && slot.id === candidate.id) continue;
    if (slot.dayOfWeek !== candidate.dayOfWeek) continue;

    const slotStart = timeToMinutes(slot.startTime);
    const slotEnd = timeToMinutes(slot.endTime);
    const overlaps = candStart < slotEnd && candEnd > slotStart;
    if (!overlaps) continue;

    if (slot.facultyId === candidate.facultyId) {
      return `Faculty scheduling conflict on ${candidate.dayOfWeek} (${slot.startTime}–${slot.endTime}).`;
    }
    if (slot.classroomId === candidate.classroomId) {
      return `Classroom conflict on ${candidate.dayOfWeek} (${slot.startTime}–${slot.endTime}).`;
    }
    if (slot.sectionId === candidate.sectionId) {
      return `Section already has a class on ${candidate.dayOfWeek} (${slot.startTime}–${slot.endTime}).`;
    }
  }
  return null;
}

export function calculateLibraryFine(
  dueDateStr: string,
  returnDateStr: string,
  dailyFineRate = 10,
): { overdueDays: number; fineAmount: number } {
  const due = new Date(dueDateStr + 'T00:00:00Z').getTime();
  const ret = new Date(returnDateStr + 'T00:00:00Z').getTime();
  if (Number.isNaN(due) || Number.isNaN(ret) || ret <= due) {
    return { overdueDays: 0, fineAmount: 0 };
  }
  const overdueDays = Math.ceil((ret - due) / (1000 * 60 * 60 * 24));
  return { overdueDays, fineAmount: overdueDays * dailyFineRate };
}
