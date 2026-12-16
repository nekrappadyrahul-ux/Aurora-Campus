import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicYears,
  approvalRequests,
  assessments,
  assignments,
  assignmentSubmissions,
  attendance,
  classrooms,
  courses,
  departments,
  documents,
  faculty,
  facultySubjects,
  feeInvoices,
  feePayments,
  feeStructures,
  libraryBooks,
  libraryTransactions,
  marks,
  notifications,
  rolePermissions,
  sections,
  semesterResults,
  semesters,
  students,
  subjects,
  systemSettings,
  timetables,
  users,
} from '../db/schema.ts';
import { DEFAULT_GRADING_RULES } from './academic-math.ts';
import { ROLE_PERMISSIONS } from './rbac.ts';
import { hashPassword, signPaymentPayload } from './security.ts';

export const DEMO_ACCOUNTS = [
  { email: 'superadmin@aurora.edu', name: 'Dr. Vikramaditya Rao', role: 'SUPER_ADMIN', deptCode: null },
  { email: 'principal@aurora.edu', name: 'Prof. Meenakshi Iyer', role: 'PRINCIPAL', deptCode: null },
  { email: 'hod.cse@aurora.edu', name: 'Dr. Arjun Kulkarni', role: 'HOD', deptCode: 'CSE' },
  { email: 'faculty.sharma@aurora.edu', name: 'Prof. Ananya Sharma', role: 'FACULTY', deptCode: 'CSE' },
  { email: 'student.aarav@aurora.edu', name: 'Aarav Nair', role: 'STUDENT', deptCode: 'CSE' },
  { email: 'librarian@aurora.edu', name: 'Raghavendra Menon', role: 'LIBRARY_ADMIN', deptCode: null },
  { email: 'accountant@aurora.edu', name: 'Kavitha Deshmukh', role: 'ACCOUNTANT', deptCode: null },
] as const;

export async function isDemoBootstrapped(): Promise<boolean> {
  const setting = await db
    .select()
    .from(systemSettings)
    .where(eq(systemSettings.key, 'demo_bootstrap_claimed'))
    .limit(1);
  return setting[0]?.value === 'true';
}

export async function seedUniversityData(demoPassword: string): Promise<{ seeded: boolean }> {
  const alreadyBootstrapped = await isDemoBootstrapped();
  if (alreadyBootstrapped) {
    return { seeded: false };
  }

  const passwordHash = await hashPassword(demoPassword);

  await db.transaction(async (tx) => {
    // 1. Seed Role Permissions
    for (const [role, perms] of Object.entries(ROLE_PERMISSIONS)) {
      for (const permission of perms) {
        await tx
          .insert(rolePermissions)
          .values({
            role,
            permission,
            description: `${role} permission for ${permission}`,
          })
          .onConflictDoNothing();
      }
    }

    // 2. Seed Departments
    const deptData = [
      {
        code: 'CSE',
        name: 'Computer Science & Engineering',
        building: 'Turing Block',
        establishedYear: 2012,
        description: 'Systems, AI, Distributed Computing, and Cybersecurity.',
      },
      {
        code: 'ECE',
        name: 'Electronics & Communication',
        building: 'Maxwell Hall',
        establishedYear: 2012,
        description: 'VLSI, Embedded Systems, and Signal Processing.',
      },
      {
        code: 'MECH',
        name: 'Mechanical Engineering',
        building: 'Watt Wing',
        establishedYear: 2014,
        description: 'Robotics, Thermodynamics, and Manufacturing.',
      },
      {
        code: 'MBA',
        name: 'School of Management',
        building: 'Drucker Pavilion',
        establishedYear: 2016,
        description: 'Finance, Operations, and Quantitative Strategy.',
      },
    ];

    const deptMap: Record<string, number> = {};
    for (const d of deptData) {
      const existing = await tx.select().from(departments).where(eq(departments.code, d.code)).limit(1);
      if (existing[0]) {
        deptMap[d.code] = existing[0].id;
      } else {
        const [inserted] = await tx.insert(departments).values(d).returning();
        deptMap[d.code] = inserted.id;
      }
    }

    // 3. Seed Primary Demo Users + Extra Department Staff & Students
    const userSpecs = [
      ...DEMO_ACCOUNTS.map((u) => ({
        email: u.email,
        name: u.name,
        role: u.role,
        departmentId: u.deptCode ? deptMap[u.deptCode] : null,
        mustChangePassword: false,
      })),
      { email: 'hod.ece@aurora.edu', name: 'Dr. Sanjay Verma', role: 'HOD', departmentId: deptMap['ECE'], mustChangePassword: true },
      { email: 'faculty.rohit@aurora.edu', name: 'Prof. Rohit Kapoor', role: 'FACULTY', departmentId: deptMap['CSE'], mustChangePassword: true },
      { email: 'faculty.elena@aurora.edu', name: 'Dr. Elena Mathew', role: 'FACULTY', departmentId: deptMap['ECE'], mustChangePassword: true },
      { email: 'faculty.kiran@aurora.edu', name: 'Prof. Kiran Joshi', role: 'FACULTY', departmentId: deptMap['MECH'], mustChangePassword: true },
      { email: 'student.diya@aurora.edu', name: 'Diya Krishnan', role: 'STUDENT', departmentId: deptMap['CSE'], mustChangePassword: true },
      { email: 'student.ishaan@aurora.edu', name: 'Ishaan Malhotra', role: 'STUDENT', departmentId: deptMap['CSE'], mustChangePassword: true },
      { email: 'student.zara@aurora.edu', name: 'Zara Siddiqui', role: 'STUDENT', departmentId: deptMap['CSE'], mustChangePassword: true },
      { email: 'student.kabir@aurora.edu', name: 'Kabir Chatterjee', role: 'STUDENT', departmentId: deptMap['ECE'], mustChangePassword: true },
      { email: 'student.meera@aurora.edu', name: 'Meera Venkat', role: 'STUDENT', departmentId: deptMap['MECH'], mustChangePassword: true },
      { email: 'student.vivaan@aurora.edu', name: 'Vivaan Deshpande', role: 'STUDENT', departmentId: deptMap['MBA'], mustChangePassword: true },
    ];

    const userMap: Record<string, number> = {};
    for (const u of userSpecs) {
      const existing = await tx.select().from(users).where(eq(users.email, u.email)).limit(1);
      if (existing[0]) {
        const [updated] = await tx
          .update(users)
          .set({
            role: u.role,
            departmentId: u.departmentId,
            passwordHash,
            isActive: true,
          })
          .where(eq(users.id, existing[0].id))
          .returning();
        userMap[u.email] = updated.id;
      } else {
        const [inserted] = await tx
          .insert(users)
          .values({
            uid: `local:${crypto.randomUUID()}`,
            email: u.email,
            name: u.name,
            role: u.role,
            departmentId: u.departmentId,
            passwordHash,
            mustChangePassword: u.mustChangePassword,
            isActive: true,
          })
          .returning();
        userMap[u.email] = inserted.id;
      }
    }

    // Link HODs to departments
    await tx.update(departments).set({ hodUserId: userMap['hod.cse@aurora.edu'] }).where(eq(departments.id, deptMap['CSE']));
    await tx.update(departments).set({ hodUserId: userMap['hod.ece@aurora.edu'] }).where(eq(departments.id, deptMap['ECE']));

    // 4. Academic Year
    let ayRow = (await tx.select().from(academicYears).where(eq(academicYears.label, '2026-27')).limit(1))[0];
    if (!ayRow) {
      [ayRow] = await tx
        .insert(academicYears)
        .values({ label: '2026-27', startDate: '2026-08-01', endDate: '2027-05-31', isCurrent: true })
        .returning();
    }

    // 5. Courses
    const courseSpecs = [
      { code: 'BTECH-CSE', name: 'B.Tech Computer Science & Engineering', departmentId: deptMap['CSE'], durationYears: 4, totalSemesters: 8, degreeType: 'B.Tech' },
      { code: 'BTECH-ECE', name: 'B.Tech Electronics & Communication', departmentId: deptMap['ECE'], durationYears: 4, totalSemesters: 8, degreeType: 'B.Tech' },
      { code: 'BTECH-ME', name: 'B.Tech Mechanical Engineering', departmentId: deptMap['MECH'], durationYears: 4, totalSemesters: 8, degreeType: 'B.Tech' },
      { code: 'MBA-GEN', name: 'Master of Business Administration', departmentId: deptMap['MBA'], durationYears: 2, totalSemesters: 4, degreeType: 'MBA' },
    ];
    const courseMap: Record<string, number> = {};
    for (const c of courseSpecs) {
      const existing = await tx.select().from(courses).where(eq(courses.code, c.code)).limit(1);
      if (existing[0]) courseMap[c.code] = existing[0].id;
      else {
        const [ins] = await tx.insert(courses).values(c).returning();
        courseMap[c.code] = ins.id;
      }
    }

    // 6. Semesters & Sections
    const [semCse5] = await tx
      .insert(semesters)
      .values({ courseId: courseMap['BTECH-CSE'], academicYearId: ayRow.id, number: 5, name: 'Semester V (CSE)', isActive: true })
      .returning();
    const [semEce5] = await tx
      .insert(semesters)
      .values({ courseId: courseMap['BTECH-ECE'], academicYearId: ayRow.id, number: 5, name: 'Semester V (ECE)', isActive: true })
      .returning();
    const [semMe3] = await tx
      .insert(semesters)
      .values({ courseId: courseMap['BTECH-ME'], academicYearId: ayRow.id, number: 3, name: 'Semester III (MECH)', isActive: true })
      .returning();
    const [semMba1] = await tx
      .insert(semesters)
      .values({ courseId: courseMap['MBA-GEN'], academicYearId: ayRow.id, number: 1, name: 'Semester I (MBA)', isActive: true })
      .returning();

    const [secCseA] = await tx.insert(sections).values({ semesterId: semCse5.id, name: 'A', capacity: 60, roomDefault: 'TB-201' }).returning();
    const [secCseB] = await tx.insert(sections).values({ semesterId: semCse5.id, name: 'B', capacity: 60, roomDefault: 'TB-202' }).returning();
    const [secEceA] = await tx.insert(sections).values({ semesterId: semEce5.id, name: 'A', capacity: 60, roomDefault: 'MH-104' }).returning();
    const [secMeA] = await tx.insert(sections).values({ semesterId: semMe3.id, name: 'A', capacity: 55, roomDefault: 'WW-101' }).returning();
    const [secMbaA] = await tx.insert(sections).values({ semesterId: semMba1.id, name: 'A', capacity: 50, roomDefault: 'DP-301' }).returning();

    // 7. Subjects
    const [subjAlgo] = await tx.insert(subjects).values({
      code: 'CS501', name: 'Design & Analysis of Algorithms', departmentId: deptMap['CSE'], semesterId: semCse5.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjDbms] = await tx.insert(subjects).values({
      code: 'CS502', name: 'Database Management Systems', departmentId: deptMap['CSE'], semesterId: semCse5.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjOs] = await tx.insert(subjects).values({
      code: 'CS503', name: 'Operating Systems & Security', departmentId: deptMap['CSE'], semesterId: semCse5.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjAi] = await tx.insert(subjects).values({
      code: 'CS504', name: 'Machine Learning Systems', departmentId: deptMap['CSE'], semesterId: semCse5.id, credits: 3, subjectType: 'ELECTIVE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjVlsi] = await tx.insert(subjects).values({
      code: 'EC501', name: 'VLSI Circuit Design', departmentId: deptMap['ECE'], semesterId: semEce5.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjThermo] = await tx.insert(subjects).values({
      code: 'ME301', name: 'Applied Thermodynamics', departmentId: deptMap['MECH'], semesterId: semMe3.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();
    const [subjFin] = await tx.insert(subjects).values({
      code: 'MB101', name: 'Corporate Financial Accounting', departmentId: deptMap['MBA'], semesterId: semMba1.id, credits: 4, subjectType: 'CORE', maxInternalMarks: 40, maxExternalMarks: 60,
    }).returning();

    // 8. Classrooms
    const [room201] = await tx.insert(classrooms).values({ roomNumber: 'TB-201', building: 'Turing Block', capacity: 64, roomType: 'LECTURE', hasProjector: true }).returning();
    const [room202] = await tx.insert(classrooms).values({ roomNumber: 'TB-202', building: 'Turing Block', capacity: 64, roomType: 'LECTURE', hasProjector: true }).returning();
    const [roomLab] = await tx.insert(classrooms).values({ roomNumber: 'TB-LAB1', building: 'Turing Block', capacity: 40, roomType: 'LAB', hasProjector: true }).returning();
    const [roomMh] = await tx.insert(classrooms).values({ roomNumber: 'MH-104', building: 'Maxwell Hall', capacity: 60, roomType: 'LECTURE', hasProjector: true }).returning();
    await tx.insert(classrooms).values({ roomNumber: 'WW-101', building: 'Watt Wing', capacity: 60, roomType: 'LECTURE', hasProjector: true });

    // 9. Faculty Profiles
    const [facSharma] = await tx.insert(faculty).values({
      userId: userMap['faculty.sharma@aurora.edu'],
      employeeCode: 'FAC-2021-014',
      departmentId: deptMap['CSE'],
      designation: 'Associate Professor',
      qualification: 'Ph.D. Computer Science',
      specialization: 'Algorithms & Distributed Systems',
      phone: '+91-98450-11223',
      officeRoom: 'TB-405',
      maxWeeklyHours: 18,
      joiningDate: '2021-07-12',
      status: 'ACTIVE',
    }).returning();
    const [facRohit] = await tx.insert(faculty).values({
      userId: userMap['faculty.rohit@aurora.edu'],
      employeeCode: 'FAC-2022-031',
      departmentId: deptMap['CSE'],
      designation: 'Assistant Professor',
      qualification: 'M.Tech Systems Security',
      specialization: 'Operating Systems & Cyber Defense',
      phone: '+91-98450-44556',
      officeRoom: 'TB-411',
      maxWeeklyHours: 18,
      joiningDate: '2022-08-01',
      status: 'ACTIVE',
    }).returning();
    const [facElena] = await tx.insert(faculty).values({
      userId: userMap['faculty.elena@aurora.edu'],
      employeeCode: 'FAC-2020-008',
      departmentId: deptMap['ECE'],
      designation: 'Professor',
      qualification: 'Ph.D. Microelectronics',
      specialization: 'CMOS VLSI',
      phone: '+91-98450-77889',
      officeRoom: 'MH-302',
      maxWeeklyHours: 16,
      joiningDate: '2020-01-15',
      status: 'ACTIVE',
    }).returning();
    const [facKiran] = await tx.insert(faculty).values({
      userId: userMap['faculty.kiran@aurora.edu'],
      employeeCode: 'FAC-2023-042',
      departmentId: deptMap['MECH'],
      designation: 'Assistant Professor',
      qualification: 'M.E. Thermal Engineering',
      specialization: 'Propulsion & Heat Transfer',
      phone: '+91-98450-99001',
      officeRoom: 'WW-208',
      maxWeeklyHours: 18,
      joiningDate: '2023-06-10',
      status: 'ACTIVE',
    }).returning();

    // Faculty Subject Allocations
    await tx.insert(facultySubjects).values([
      { facultyId: facSharma.id, subjectId: subjAlgo.id, sectionId: secCseA.id, academicYearId: ayRow.id },
      { facultyId: facSharma.id, subjectId: subjDbms.id, sectionId: secCseA.id, academicYearId: ayRow.id },
      { facultyId: facRohit.id, subjectId: subjOs.id, sectionId: secCseA.id, academicYearId: ayRow.id },
      { facultyId: facRohit.id, subjectId: subjAi.id, sectionId: secCseA.id, academicYearId: ayRow.id },
      { facultyId: facElena.id, subjectId: subjVlsi.id, sectionId: secEceA.id, academicYearId: ayRow.id },
      { facultyId: facKiran.id, subjectId: subjThermo.id, sectionId: secMeA.id, academicYearId: ayRow.id },
    ]);

    // 10. Student Profiles
    const [stuAarav] = await tx.insert(students).values({
      userId: userMap['student.aarav@aurora.edu'],
      studentCode: 'AUR24CS001',
      departmentId: deptMap['CSE'],
      courseId: courseMap['BTECH-CSE'],
      semesterId: semCse5.id,
      sectionId: secCseA.id,
      admissionDate: '2024-08-10',
      batchYear: 2024,
      phone: '+91-99001-22334',
      address: '42 Indiranagar 2nd Stage, Bengaluru',
      guardianName: 'Suresh Nair',
      guardianPhone: '+91-98440-11220',
      status: 'ACTIVE',
      cgpa: 8.92,
    }).returning();
    const [stuDiya] = await tx.insert(students).values({
      userId: userMap['student.diya@aurora.edu'],
      studentCode: 'AUR24CS002',
      departmentId: deptMap['CSE'],
      courseId: courseMap['BTECH-CSE'],
      semesterId: semCse5.id,
      sectionId: secCseA.id,
      admissionDate: '2024-08-10',
      batchYear: 2024,
      phone: '+91-99001-33445',
      address: '19 Koramangala 4th Block, Bengaluru',
      guardianName: 'Ramesh Krishnan',
      guardianPhone: '+91-98440-22330',
      status: 'ACTIVE',
      cgpa: 9.25,
    }).returning();
    const [stuIshaan] = await tx.insert(students).values({
      userId: userMap['student.ishaan@aurora.edu'],
      studentCode: 'AUR24CS003',
      departmentId: deptMap['CSE'],
      courseId: courseMap['BTECH-CSE'],
      semesterId: semCse5.id,
      sectionId: secCseA.id,
      admissionDate: '2024-08-11',
      batchYear: 2024,
      phone: '+91-99001-44556',
      address: '88 Jayanagar 3rd Block, Bengaluru',
      guardianName: 'Rajiv Malhotra',
      guardianPhone: '+91-98440-33440',
      status: 'PROBATION',
      cgpa: 6.75,
    }).returning();
    const [stuZara] = await tx.insert(students).values({
      userId: userMap['student.zara@aurora.edu'],
      studentCode: 'AUR24CS004',
      departmentId: deptMap['CSE'],
      courseId: courseMap['BTECH-CSE'],
      semesterId: semCse5.id,
      sectionId: secCseB.id,
      admissionDate: '2024-08-12',
      batchYear: 2024,
      phone: '+91-99001-55667',
      address: '14 Sadashivanagar, Bengaluru',
      guardianName: 'Tariq Siddiqui',
      guardianPhone: '+91-98440-44550',
      status: 'ACTIVE',
      cgpa: 8.64,
    }).returning();
    const [stuKabir] = await tx.insert(students).values({
      userId: userMap['student.kabir@aurora.edu'],
      studentCode: 'AUR24EC001',
      departmentId: deptMap['ECE'],
      courseId: courseMap['BTECH-ECE'],
      semesterId: semEce5.id,
      sectionId: secEceA.id,
      admissionDate: '2024-08-12',
      batchYear: 2024,
      phone: '+91-99001-66778',
      address: '7 Whitefield Main Rd, Bengaluru',
      guardianName: 'Subir Chatterjee',
      guardianPhone: '+91-98440-55660',
      status: 'ACTIVE',
      cgpa: 8.45,
    }).returning();
    const [stuMeera] = await tx.insert(students).values({
      userId: userMap['student.meera@aurora.edu'],
      studentCode: 'AUR25ME001',
      departmentId: deptMap['MECH'],
      courseId: courseMap['BTECH-ME'],
      semesterId: semMe3.id,
      sectionId: secMeA.id,
      admissionDate: '2025-08-05',
      batchYear: 2025,
      phone: '+91-99001-77889',
      address: '31 Malleswaram 8th Cross, Bengaluru',
      guardianName: 'Narayanan Venkat',
      guardianPhone: '+91-98440-66770',
      status: 'ACTIVE',
      cgpa: 8.12,
    }).returning();
    const [stuVivaan] = await tx.insert(students).values({
      userId: userMap['student.vivaan@aurora.edu'],
      studentCode: 'AUR26MB001',
      departmentId: deptMap['MBA'],
      courseId: courseMap['MBA-GEN'],
      semesterId: semMba1.id,
      sectionId: secMbaA.id,
      admissionDate: '2026-08-01',
      batchYear: 2026,
      phone: '+91-99001-88990',
      address: '55 HSR Layout Sector 2, Bengaluru',
      guardianName: 'Prakash Deshpande',
      guardianPhone: '+91-98440-77880',
      status: 'ACTIVE',
      cgpa: 8.78,
    }).returning();

    // 11. Timetables (Conflict-free!)
    await tx.insert(timetables).values([
      { sectionId: secCseA.id, subjectId: subjAlgo.id, facultyId: facSharma.id, classroomId: room201.id, dayOfWeek: 'MON', startTime: '09:00', endTime: '10:00', slotType: 'LECTURE' },
      { sectionId: secCseA.id, subjectId: subjDbms.id, facultyId: facSharma.id, classroomId: room201.id, dayOfWeek: 'MON', startTime: '10:15', endTime: '11:15', slotType: 'LECTURE' },
      { sectionId: secCseA.id, subjectId: subjOs.id, facultyId: facRohit.id, classroomId: roomLab.id, dayOfWeek: 'TUE', startTime: '09:00', endTime: '11:00', slotType: 'LAB' },
      { sectionId: secCseA.id, subjectId: subjAi.id, facultyId: facRohit.id, classroomId: room202.id, dayOfWeek: 'WED', startTime: '11:30', endTime: '12:30', slotType: 'LECTURE' },
      { sectionId: secCseA.id, subjectId: subjAlgo.id, facultyId: facSharma.id, classroomId: room201.id, dayOfWeek: 'THU', startTime: '09:00', endTime: '10:00', slotType: 'LECTURE' },
      { sectionId: secCseA.id, subjectId: subjDbms.id, facultyId: facSharma.id, classroomId: roomLab.id, dayOfWeek: 'FRI', startTime: '14:00', endTime: '16:00', slotType: 'LAB' },
      { sectionId: secCseA.id, subjectId: subjAlgo.id, facultyId: facSharma.id, classroomId: room201.id, dayOfWeek: 'MON', startTime: '10:00', endTime: '13:00', slotType: 'EXAM', examDate: '2026-12-22' },
      { sectionId: secEceA.id, subjectId: subjVlsi.id, facultyId: facElena.id, classroomId: roomMh.id, dayOfWeek: 'TUE', startTime: '10:00', endTime: '11:00', slotType: 'LECTURE' },
    ]);

    // 12. Attendance (10 dates so percentage math & shortage alerts are realistic)
    const dates = [
      '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
      '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12',
    ];
    const attRows: Array<{
      studentId: number; subjectId: number; facultyId: number; sectionId: number;
      date: string; status: string; remarks: string | null; markedByUserId: number;
    }> = [];
    dates.forEach((d, idx) => {
      // Aarav: 90% in Algo, 80% in DBMS
      attRows.push({
        studentId: stuAarav.id, subjectId: subjAlgo.id, facultyId: facSharma.id, sectionId: secCseA.id,
        date: d, status: idx === 4 ? 'ABSENT' : 'PRESENT', remarks: null, markedByUserId: userMap['faculty.sharma@aurora.edu'],
      });
      attRows.push({
        studentId: stuAarav.id, subjectId: subjDbms.id, facultyId: facSharma.id, sectionId: secCseA.id,
        date: d, status: idx === 2 || idx === 7 ? 'ABSENT' : idx === 5 ? 'LATE' : 'PRESENT', remarks: null, markedByUserId: userMap['faculty.sharma@aurora.edu'],
      });
      // Diya: 100%
      attRows.push({
        studentId: stuDiya.id, subjectId: subjAlgo.id, facultyId: facSharma.id, sectionId: secCseA.id,
        date: d, status: 'PRESENT', remarks: null, markedByUserId: userMap['faculty.sharma@aurora.edu'],
      });
      // Ishaan: 60% (triggers attendance shortage alert < 75%)
      attRows.push({
        studentId: stuIshaan.id, subjectId: subjAlgo.id, facultyId: facSharma.id, sectionId: secCseA.id,
        date: d, status: idx < 6 ? 'PRESENT' : 'ABSENT', remarks: idx >= 6 ? 'Unexcused absence' : null, markedByUserId: userMap['faculty.sharma@aurora.edu'],
      });
    });
    await tx.insert(attendance).values(attRows);

    // 13. Assessments, Marks & Semester Results
    const [assessMid] = await tx.insert(assessments).values({
      subjectId: subjAlgo.id, sectionId: secCseA.id, title: 'Mid-Semester Examination', assessmentType: 'MIDTERM', maxMarks: 40, weightagePercent: 40, examDate: '2026-10-18', createdByUserId: userMap['faculty.sharma@aurora.edu'],
    }).returning();
    const [assessDbms] = await tx.insert(assessments).values({
      subjectId: subjDbms.id, sectionId: secCseA.id, title: 'Internal Assessment I', assessmentType: 'INTERNAL_1', maxMarks: 40, weightagePercent: 40, examDate: '2026-10-20', createdByUserId: userMap['faculty.sharma@aurora.edu'],
    }).returning();
    const [assessOs] = await tx.insert(assessments).values({
      subjectId: subjOs.id, sectionId: secCseA.id, title: 'Kernel Lab Practical', assessmentType: 'PRACTICAL', maxMarks: 50, weightagePercent: 50, examDate: '2026-11-05', createdByUserId: userMap['faculty.rohit@aurora.edu'],
    }).returning();

    await tx.insert(marks).values([
      { assessmentId: assessMid.id, studentId: stuAarav.id, obtainedMarks: 36, remarks: 'Strong DP proofs', enteredByUserId: userMap['faculty.sharma@aurora.edu'] },
      { assessmentId: assessMid.id, studentId: stuDiya.id, obtainedMarks: 39, remarks: 'Top scorer', enteredByUserId: userMap['faculty.sharma@aurora.edu'] },
      { assessmentId: assessMid.id, studentId: stuIshaan.id, obtainedMarks: 22, remarks: 'Needs graph revision', enteredByUserId: userMap['faculty.sharma@aurora.edu'] },
      { assessmentId: assessDbms.id, studentId: stuAarav.id, obtainedMarks: 34, remarks: 'Good normalization', enteredByUserId: userMap['faculty.sharma@aurora.edu'] },
      { assessmentId: assessDbms.id, studentId: stuDiya.id, obtainedMarks: 37, remarks: 'Excellent SQL indexing', enteredByUserId: userMap['faculty.sharma@aurora.edu'] },
      { assessmentId: assessOs.id, studentId: stuAarav.id, obtainedMarks: 45, remarks: 'Clean syscall lab', enteredByUserId: userMap['faculty.rohit@aurora.edu'] },
    ]);

    await tx.insert(semesterResults).values([
      { studentId: stuAarav.id, semesterId: semCse5.id, sgpa: 9.1, cgpa: 8.92, totalCredits: 15, earnedCredits: 15, status: 'PUBLISHED', approvedByUserId: userMap['principal@aurora.edu'], publishedAt: new Date() },
      { studentId: stuDiya.id, semesterId: semCse5.id, sgpa: 9.5, cgpa: 9.25, totalCredits: 15, earnedCredits: 15, status: 'PUBLISHED', approvedByUserId: userMap['principal@aurora.edu'], publishedAt: new Date() },
      { studentId: stuIshaan.id, semesterId: semCse5.id, sgpa: 6.4, cgpa: 6.75, totalCredits: 15, earnedCredits: 15, status: 'HOD_APPROVED', approvedByUserId: userMap['hod.cse@aurora.edu'] },
    ]);

    // 14. Assignments & Submissions
    const [assign1] = await tx.insert(assignments).values({
      subjectId: subjAlgo.id, sectionId: secCseA.id, facultyId: facSharma.id,
      title: 'Dynamic Programming & Network Flow Problem Set',
      description: 'Implement Edmonds-Karp max-flow and submit complexity analysis with benchmark plots.',
      dueDate: '2026-12-24', maxScore: 100, attachmentName: 'CS501_Flow_ProblemSet.pdf',
    }).returning();
    const [assign2] = await tx.insert(assignments).values({
      subjectId: subjDbms.id, sectionId: secCseA.id, facultyId: facSharma.id,
      title: 'B+ Tree Indexing & Query Planner Report',
      description: 'Analyze EXPLAIN ANALYZE execution plans across composite indexes in PostgreSQL.',
      dueDate: '2026-12-28', maxScore: 50, attachmentName: 'CS502_Indexing_Lab.pdf',
    }).returning();

    await tx.insert(assignmentSubmissions).values([
      {
        assignmentId: assign1.id, studentId: stuDiya.id,
        submissionText: 'Implemented Edmonds-Karp in C++ with O(VE^2) verification across 500-node sparse graphs.',
        attachmentName: 'diya_edmonds_karp.pdf', score: 96, feedback: 'Rigorous proof and clean benchmarks.',
        status: 'GRADED', gradedByUserId: userMap['faculty.sharma@aurora.edu'], gradedAt: new Date(),
      },
      {
        assignmentId: assign2.id, studentId: stuAarav.id,
        submissionText: 'Compared B-tree vs GIN index selectivity on 100k synthetic academic records.',
        attachmentName: 'aarav_query_plans.pdf', status: 'SUBMITTED',
      },
    ]);

    // 15. Fees, Invoices & Verified Payments
    const [feeCse] = await tx.insert(feeStructures).values({
      courseId: courseMap['BTECH-CSE'], semesterNumber: 5, academicYearId: ayRow.id,
      tuitionFee: 72000, labFee: 8500, libraryFee: 3000, examFee: 4500, miscFee: 2000, totalAmount: 90000, dueDate: '2026-12-31',
    }).returning();
    const [feeEce] = await tx.insert(feeStructures).values({
      courseId: courseMap['BTECH-ECE'], semesterNumber: 5, academicYearId: ayRow.id,
      tuitionFee: 70000, labFee: 9000, libraryFee: 3000, examFee: 4500, miscFee: 2000, totalAmount: 88500, dueDate: '2026-12-31',
    }).returning();
    const [feeMba] = await tx.insert(feeStructures).values({
      courseId: courseMap['MBA-GEN'], semesterNumber: 1, academicYearId: ayRow.id,
      tuitionFee: 95000, labFee: 2000, libraryFee: 4000, examFee: 5000, miscFee: 4000, totalAmount: 110000, dueDate: '2026-12-31',
    }).returning();

    const [invAarav] = await tx.insert(feeInvoices).values({
      invoiceNumber: 'INV-2026-0001', studentId: stuAarav.id, feeStructureId: feeCse.id,
      totalAmount: 90000, paidAmount: 55000, balanceAmount: 35000, status: 'PARTIAL', dueDate: '2026-12-31',
    }).returning();
    const [invDiya] = await tx.insert(feeInvoices).values({
      invoiceNumber: 'INV-2026-0002', studentId: stuDiya.id, feeStructureId: feeCse.id,
      totalAmount: 90000, paidAmount: 90000, balanceAmount: 0, status: 'PAID', dueDate: '2026-12-31',
    }).returning();
    await tx.insert(feeInvoices).values([
      { invoiceNumber: 'INV-2026-0003', studentId: stuIshaan.id, feeStructureId: feeCse.id, totalAmount: 90000, paidAmount: 0, balanceAmount: 90000, status: 'OVERDUE', dueDate: '2026-11-30' },
      { invoiceNumber: 'INV-2026-0004', studentId: stuKabir.id, feeStructureId: feeEce.id, totalAmount: 88500, paidAmount: 88500, balanceAmount: 0, status: 'PAID', dueDate: '2026-12-31' },
      { invoiceNumber: 'INV-2026-0005', studentId: stuVivaan.id, feeStructureId: feeMba.id, totalAmount: 110000, paidAmount: 60000, balanceAmount: 50000, status: 'PARTIAL', dueDate: '2026-12-31' },
    ]);

    const txRef1 = 'TXN-AUR-991042';
    const txRef2 = 'TXN-AUR-991043';
    await tx.insert(feePayments).values([
      {
        receiptNumber: 'RCPT-2026-1001', invoiceId: invAarav.id, studentId: stuAarav.id, amount: 55000,
        paymentMethod: 'UPI', transactionRef: txRef1, verificationStatus: 'VERIFIED',
        signatureValid: Boolean(signPaymentPayload(`${invAarav.id}:${txRef1}:55000`)),
        collectedByUserId: userMap['accountant@aurora.edu'],
      },
      {
        receiptNumber: 'RCPT-2026-1002', invoiceId: invDiya.id, studentId: stuDiya.id, amount: 90000,
        paymentMethod: 'BANK_TRANSFER', transactionRef: txRef2, verificationStatus: 'VERIFIED',
        signatureValid: Boolean(signPaymentPayload(`${invDiya.id}:${txRef2}:90000`)),
        collectedByUserId: userMap['accountant@aurora.edu'],
      },
    ]);

    // 16. Library Books & Transactions
    const [bookClrs] = await tx.insert(libraryBooks).values({
      isbn: '978-0262046305', title: 'Introduction to Algorithms (4th Ed.)', author: 'Cormen, Leiserson, Rivest, Stein',
      publisher: 'MIT Press', category: 'Computer Science', edition: '4th', shelfLocation: 'A-12', totalCopies: 8, availableCopies: 6,
    }).returning();
    const [bookDdia] = await tx.insert(libraryBooks).values({
      isbn: '978-1449373320', title: 'Designing Data-Intensive Applications', author: 'Martin Kleppmann',
      publisher: "O'Reilly Media", category: 'Databases', edition: '1st', shelfLocation: 'B-04', totalCopies: 6, availableCopies: 5,
    }).returning();
    await tx.insert(libraryBooks).values([
      { isbn: '978-0131103627', title: 'The C Programming Language', author: 'Kernighan & Ritchie', publisher: 'Prentice Hall', category: 'Systems', edition: '2nd', shelfLocation: 'A-03', totalCopies: 10, availableCopies: 10 },
      { isbn: '978-0134685991', title: 'Effective Java', author: 'Joshua Bloch', publisher: 'Addison-Wesley', category: 'Software Engineering', edition: '3rd', shelfLocation: 'C-09', totalCopies: 5, availableCopies: 5 },
      { isbn: '978-0073380506', title: 'Microelectronic Circuits', author: 'Sedra & Smith', publisher: 'Oxford University Press', category: 'Electronics', edition: '8th', shelfLocation: 'D-14', totalCopies: 7, availableCopies: 7 },
      { isbn: '978-0134444321', title: 'Thermodynamics: An Engineering Approach', author: 'Yunus Cengel', publisher: 'McGraw-Hill', category: 'Mechanical', edition: '9th', shelfLocation: 'E-02', totalCopies: 6, availableCopies: 6 },
    ]);

    await tx.insert(libraryTransactions).values([
      {
        bookId: bookClrs.id, studentId: stuAarav.id, issuedByUserId: userMap['librarian@aurora.edu'],
        issueDate: '2026-12-02', dueDate: '2026-12-23', status: 'ISSUED', fineAmount: 0, finePaid: false,
      },
      {
        bookId: bookClrs.id, studentId: stuIshaan.id, issuedByUserId: userMap['librarian@aurora.edu'],
        issueDate: '2026-11-15', dueDate: '2026-12-01', status: 'OVERDUE', fineAmount: 150, finePaid: false,
        remarks: 'Overdue notice dispatched',
      },
      {
        bookId: bookDdia.id, studentId: stuDiya.id, issuedByUserId: userMap['librarian@aurora.edu'],
        issueDate: '2026-12-05', dueDate: '2026-12-26', status: 'ISSUED', fineAmount: 0, finePaid: false,
      },
    ]);

    // 17. Notifications & Approval Requests
    await tx.insert(notifications).values([
      {
        targetRole: 'ALL', title: 'End-Semester Examination Schedule Published',
        message: 'Winter 2026 end-semester practical and theory examination schedules are now live under Timetable.',
        category: 'EXAM', createdByUserId: userMap['principal@aurora.edu'],
      },
      {
        recipientUserId: userMap['student.ishaan@aurora.edu'], targetRole: 'STUDENT', departmentId: deptMap['CSE'],
        title: 'Attendance Shortage Alert (CS501)',
        message: 'Your attendance in Design & Analysis of Algorithms is 60.0%, below the mandatory 75% threshold.',
        category: 'ATTENDANCE', createdByUserId: userMap['hod.cse@aurora.edu'],
      },
      {
        recipientUserId: userMap['student.aarav@aurora.edu'], targetRole: 'STUDENT', departmentId: deptMap['CSE'],
        title: 'Semester Fee Balance Reminder',
        message: 'Remaining balance of INR 35,000 for Semester V is due by 2026-12-31.',
        category: 'FEE', createdByUserId: userMap['accountant@aurora.edu'],
      },
    ]);

    await tx.insert(approvalRequests).values([
      {
        requestType: 'RESULT_PUBLICATION', departmentId: deptMap['CSE'],
        title: 'Publish Semester V Internal & Practical Results (CSE)',
        description: 'HOD verified internal marks and practical grades for CSE Semester V Section A & B.',
        requestedByUserId: userMap['hod.cse@aurora.edu'], status: 'HOD_APPROVED',
      },
      {
        requestType: 'CURRICULUM', departmentId: deptMap['ECE'],
        title: 'Add FPGA Verification Elective Lab (EC512)',
        description: 'Proposal for 2-credit hands-on FPGA synthesis laboratory for Semester VI.',
        requestedByUserId: userMap['hod.ece@aurora.edu'], status: 'PENDING',
      },
    ]);

    // 18. Sample Document Metadata
    await tx.insert(documents).values([
      {
        ownerUserId: userMap['student.aarav@aurora.edu'], studentId: stuAarav.id,
        title: 'Semester IV Official Grade Card', docType: 'TRANSCRIPT',
        originalFilename: 'aarav_sem4_transcript.pdf', storedFilename: 'seed_transcript_aarav.pdf',
        mimeType: 'application/pdf', sizeBytes: 184320, sha256Hash: crypto.createHash('sha256').update('seed-aarav').digest('hex'),
        verificationStatus: 'VERIFIED', verifiedByUserId: userMap['hod.cse@aurora.edu'],
      },
    ]);

    // 19. System Settings & Bootstrap Lock
    const gradingJson = JSON.stringify(DEFAULT_GRADING_RULES);
    const settingsList = [
      { key: 'institution_name', value: 'Aurora Institute of Technology', category: 'INSTITUTION' },
      { key: 'attendance_shortage_threshold', value: '75', category: 'ACADEMIC' },
      { key: 'library_daily_fine_inr', value: '10', category: 'LIBRARY' },
      { key: 'grading_rules_json', value: gradingJson, category: 'ACADEMIC' },
      { key: 'demo_bootstrap_claimed', value: 'true', category: 'SECURITY' },
    ];
    for (const s of settingsList) {
      await tx
        .insert(systemSettings)
        .values({ ...s, updatedByUserId: userMap['superadmin@aurora.edu'] })
        .onConflictDoUpdate({
          target: systemSettings.key,
          set: { value: s.value, updatedAt: new Date() },
        });
    }
  });

  return { seeded: true };
}
