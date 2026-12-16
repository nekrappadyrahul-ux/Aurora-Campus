export type UserRole =
  | 'SUPER_ADMIN'
  | 'PRINCIPAL'
  | 'HOD'
  | 'FACULTY'
  | 'STUDENT'
  | 'LIBRARY_ADMIN'
  | 'ACCOUNTANT';

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  departmentId: number | null;
  mfaEnabled: boolean;
  mustChangePassword: boolean;
  permissions: string[];
  studentProfile?: {
    id: number;
    studentCode: string;
    departmentId: number;
    courseId: number;
    semesterId: number;
    sectionId: number;
    cgpa: number;
    status: string;
  } | null;
  facultyProfile?: {
    id: number;
    employeeCode: string;
    departmentId: number;
    designation: string;
    maxWeeklyHours: number;
  } | null;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  hodUserId: number | null;
  building: string;
  establishedYear: number;
  description: string | null;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  departmentId: number;
  durationYears: number;
  totalSemesters: number;
  degreeType: string;
}

export interface AcademicYear {
  id: number;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface Semester {
  id: number;
  courseId: number;
  academicYearId: number;
  number: number;
  name: string;
  isActive: boolean;
}

export interface Section {
  id: number;
  semesterId: number;
  name: string;
  capacity: number;
  roomDefault: string | null;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  departmentId: number;
  semesterId: number;
  credits: number;
  subjectType: string;
  maxInternalMarks: number;
  maxExternalMarks: number;
}

export interface Classroom {
  id: number;
  roomNumber: string;
  building: string;
  capacity: number;
  roomType: string;
  hasProjector: boolean;
}

export interface StructureCatalog {
  departments: Department[];
  courses: Course[];
  academicYears: AcademicYear[];
  semesters: Semester[];
  sections: Section[];
  subjects: Subject[];
  classrooms: Classroom[];
}

export interface StudentRecord {
  id: number;
  userId: number;
  studentCode: string;
  name: string;
  email: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  courseId: number;
  courseName: string;
  semesterId: number;
  semesterName: string;
  sectionId: number;
  sectionName: string;
  admissionDate: string;
  batchYear: number;
  phone: string | null;
  guardianName: string | null;
  status: string;
  cgpa: number;
}

export interface FacultyRecord {
  id: number;
  userId: number;
  employeeCode: string;
  name: string;
  email: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  designation: string;
  qualification: string;
  specialization: string | null;
  officeRoom: string | null;
  maxWeeklyHours: number;
  status: string;
}

export interface AttendanceSummaryItem {
  studentId: number;
  studentCode: string;
  studentName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  total: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  percentage: number;
  isShortage: boolean;
}

export interface AttendanceRecord {
  id: number;
  studentId: number;
  studentCode: string;
  studentName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  date: string;
  status: string;
  remarks: string | null;
}

export interface TimetableSlot {
  id: number;
  sectionId: number;
  sectionName: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  departmentId: number;
  facultyId: number;
  facultyName: string;
  classroomId: number;
  roomNumber: string;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  slotType: string;
  examDate: string | null;
}

export interface AnalyticsOverview {
  kpis: {
    totalStudents: number;
    totalFaculty: number;
    totalDepartments: number;
    avgInstitutionCgpa: number;
    totalBilled: number;
    totalCollected: number;
    totalPending: number;
    totalBooks: number;
    availableBooks: number;
    publishedResultsCount: number;
  };
  departmentMetrics: Array<{
    code: string;
    name: string;
    students: number;
    faculty: number;
    avgCgpa: number;
  }>;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
