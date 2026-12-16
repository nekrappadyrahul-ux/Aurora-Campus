import { describe, expect, it } from 'vitest';
import {
  calculateAttendanceStats,
  calculateGrade,
  calculateLibraryFine,
  calculateSgpa,
  detectTimetableConflict,
} from '../src/server/academic-math.ts';

describe('Academic Math & Policy Rules', () => {
  it('computes grades and grade points accurately', () => {
    expect(calculateGrade(92, 100)).toEqual({
      percentage: 92,
      grade: 'O',
      gradePoint: 10,
      passed: true,
    });
    expect(calculateGrade(35, 100)).toEqual({
      percentage: 35,
      grade: 'F',
      gradePoint: 0,
      passed: false,
    });
  });

  it('computes SGPA and earned credits accurately', () => {
    const res = calculateSgpa([
      { credits: 4, gradePoint: 9 },
      { credits: 4, gradePoint: 8 },
      { credits: 2, gradePoint: 0 },
    ]);
    expect(res.totalCredits).toBe(10);
    expect(res.earnedCredits).toBe(8);
    expect(res.sgpa).toBe(6.8);
  });

  it('flags attendance shortage below 75%', () => {
    const ok = calculateAttendanceStats([
      { status: 'PRESENT' },
      { status: 'PRESENT' },
      { status: 'PRESENT' },
      { status: 'ABSENT' },
    ]);
    expect(ok.percentage).toBe(75);
    expect(ok.isShortage).toBe(false);

    const low = calculateAttendanceStats([
      { status: 'PRESENT' },
      { status: 'PRESENT' },
      { status: 'ABSENT' },
      { status: 'ABSENT' },
    ]);
    expect(low.percentage).toBe(50);
    expect(low.isShortage).toBe(true);
  });

  it('detects faculty, classroom, and section timetable conflicts', () => {
    const existing = [
      { id: 1, sectionId: 1, facultyId: 10, classroomId: 5, dayOfWeek: 'MON', startTime: '09:00', endTime: '10:00' },
    ];
    expect(
      detectTimetableConflict(existing, {
        sectionId: 2,
        facultyId: 10,
        classroomId: 6,
        dayOfWeek: 'MON',
        startTime: '09:30',
        endTime: '10:30',
      }),
    ).toContain('Faculty scheduling conflict');

    expect(
      detectTimetableConflict(existing, {
        sectionId: 2,
        facultyId: 11,
        classroomId: 5,
        dayOfWeek: 'MON',
        startTime: '09:00',
        endTime: '10:00',
      }),
    ).toContain('Classroom conflict');

    expect(
      detectTimetableConflict(existing, {
        sectionId: 2,
        facultyId: 11,
        classroomId: 6,
        dayOfWeek: 'MON',
        startTime: '10:00',
        endTime: '11:00',
      }),
    ).toBeNull();
  });

  it('computes overdue library fines correctly', () => {
    expect(calculateLibraryFine('2026-12-01', '2026-12-01', 10)).toEqual({
      overdueDays: 0,
      fineAmount: 0,
    });
    expect(calculateLibraryFine('2026-12-01', '2026-12-06', 10)).toEqual({
      overdueDays: 5,
      fineAmount: 50,
    });
  });
});
