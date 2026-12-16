import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { downloadCsvExport } from '../../lib/api.ts';
import type {
  AnalyticsOverview,
  AttendanceSummaryItem,
  AuthUser,
  TimetableSlot,
} from '../../types/erp.ts';
import { SectionHeader, StatCard, StatusLabel } from '../ui/Primitives.tsx';

const CHART_COLORS = ['#4F46E5', '#0D9488', '#D97706', '#64748B'];

export function RoleOverviewDashboard({
  user,
  analytics,
  attendanceSummary,
  timetables,
  approvals,
  invoices,
  libraryTx,
  auditLogs,
  onNavigate,
}: {
  user: AuthUser;
  analytics: AnalyticsOverview | null;
  attendanceSummary: AttendanceSummaryItem[];
  timetables: TimetableSlot[];
  approvals: Array<{ id: number; title: string; requestType: string; status: string; requesterName: string }>;
  invoices: Array<{ id: number; invoiceNumber: string; studentName: string; totalAmount: number; paidAmount: number; balanceAmount: number; status: string }>;
  libraryTx: Array<{ id: number; bookTitle: string; studentName: string; dueDate: string; status: string; fineAmount: number }>;
  auditLogs: Array<{ id: number; actorEmail: string | null; action: string; resourceType: string; status: string; createdAt: string }>;
  onNavigate: (tab: string) => void;
}) {
  const kpis = analytics?.kpis;
  const deptData = analytics?.departmentMetrics ?? [];

  if (user.role === 'SUPER_ADMIN') {
    return (
      <div className="space-y-6">
        <SectionHeader
          title="System Administration Overview"
          subtitle="Institutional governance, user accounts, security audit activity, and department capacity."
          action={
            <button
              type="button"
              onClick={() => downloadCsvExport('students')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Campus Roster CSV
            </button>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Enrolled Students" value={kpis?.totalStudents ?? 0} detail={`${kpis?.totalDepartments ?? 0} academic departments`} />
          <StatCard label="Faculty Strength" value={kpis?.totalFaculty ?? 0} detail="Active instructional staff" />
          <StatCard
            label="Fee Collection"
            value={`INR ${(kpis?.totalCollected ?? 0).toLocaleString()}`}
            detail={`Pending: INR ${(kpis?.totalPending ?? 0).toLocaleString()}`}
            tone="positive"
          />
          <StatCard label="Library Catalog" value={kpis?.totalBooks ?? 0} detail={`${kpis?.availableBooks ?? 0} copies available`} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Department Enrollment & Faculty Distribution
            </h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="students" name="Students" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="faculty" name="Faculty" fill="#0D9488" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Audit Events</h3>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.slice(0, 5).map((log) => (
                <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {log.action} · {log.resourceType}
                    </div>
                    <div className="text-slate-500 dark:text-slate-400 truncate">
                      {log.actorEmail || 'system'}
                    </div>
                  </div>
                  <StatusLabel status={log.status} />
                </div>
              ))}
              {auditLogs.length === 0 && (
                <p className="text-xs text-slate-500 py-4">Audit log entries will appear as actions occur.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'PRINCIPAL') {
    const pendingApprovals = approvals.filter((a) => a.status !== 'APPROVED' && a.status !== 'REJECTED');
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Principal Executive Overview"
          subtitle="College-wide academic performance, departmental comparisons, and executive approval queue."
          action={
            <button
              type="button"
              onClick={() => downloadCsvExport('students')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              College Report CSV
            </button>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Institutional Mean CGPA" value={(kpis?.avgInstitutionCgpa ?? 0).toFixed(2)} tone="positive" />
          <StatCard label="Published Results" value={kpis?.publishedResultsCount ?? 0} detail="Verified semester transcripts" />
          <StatCard label="Pending Approvals" value={pendingApprovals.length} tone={pendingApprovals.length > 0 ? 'warning' : 'neutral'} />
          <StatCard label="Active Departments" value={kpis?.totalDepartments ?? 0} detail={`${kpis?.totalFaculty ?? 0} faculty members`} />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Department Average CGPA Comparison
            </h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="avgCgpa" name="Average CGPA" fill="#4F46E5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Executive Approval Queue</h3>
              <button
                type="button"
                onClick={() => onNavigate('approvals')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Review queue
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {approvals.slice(0, 5).map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{item.title}</div>
                    <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.requestType.replace(/_/g, ' ')} · {item.requesterName}
                    </div>
                  </div>
                  <StatusLabel status={item.status} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'HOD') {
    const shortages = attendanceSummary.filter((s) => s.isShortage);
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Department Head Command Center"
          subtitle="Department-scoped students, faculty workload, attendance compliance, and approvals."
          action={
            <button
              type="button"
              onClick={() => downloadCsvExport('students')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Department Roster CSV
            </button>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Department Students" value={kpis?.totalStudents ?? 0} detail="Scoped to your department" />
          <StatCard label="Department Avg CGPA" value={(kpis?.avgInstitutionCgpa ?? 0).toFixed(2)} tone="positive" />
          <StatCard label="Attendance Shortages (<75%)" value={shortages.length} tone={shortages.length > 0 ? 'danger' : 'positive'} />
          <StatCard label="Scheduled Weekly Classes" value={timetables.length} detail="Active timetable slots" />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Students Below 75% Attendance Threshold
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Open attendance register
            </button>
          </div>
          {shortages.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              All students in your department currently satisfy the 75% minimum attendance policy.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Student ID</th>
                    <th className="py-2 pr-4 font-medium">Name</th>
                    <th className="py-2 pr-4 font-medium">Subject</th>
                    <th className="py-2 text-right font-medium">Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {shortages.map((s) => (
                    <tr key={`${s.studentId}-${s.subjectId}`}>
                      <td className="py-2.5 pr-4 font-mono text-xs">{s.studentCode}</td>
                      <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{s.studentName}</td>
                      <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">{s.subjectCode} · {s.subjectName}</td>
                      <td className="py-2.5 text-right font-mono text-rose-600 font-semibold">{s.percentage}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (user.role === 'FACULTY') {
    const classSlots = timetables.filter((t) => t.slotType !== 'EXAM');
    return (
      <div className="space-y-6">
        <SectionHeader
          title="Faculty Teaching Workspace"
          subtitle="Assigned lectures, daily attendance register, internal marks entry, and assignment grading."
          action={
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              Mark Today's Attendance
            </button>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Weekly Teaching Slots" value={classSlots.length} />
          <StatCard label="Department Students" value={kpis?.totalStudents ?? 0} />
          <StatCard label="Shortage Alerts" value={attendanceSummary.filter((s) => s.isShortage).length} tone="warning" />
          <StatCard label="Employee Code" value={user.facultyProfile?.employeeCode || 'FAC'} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Assigned Teaching Schedule
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {classSlots.map((slot) => (
              <div key={slot.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 mr-2">
                    {slot.dayOfWeek} {slot.startTime}–{slot.endTime}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {slot.subjectCode} · {slot.subjectName}
                  </span>
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Section {slot.sectionName} · Room {slot.roomNumber}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'STUDENT') {
    const avgAttendance =
      attendanceSummary.length > 0
        ? Math.round(
            (attendanceSummary.reduce((sum, a) => sum + a.percentage, 0) / attendanceSummary.length) * 10,
          ) / 10
        : 100;
    const totalDue = invoices.reduce((sum, i) => sum + i.balanceAmount, 0);
    const activeBooks = libraryTx.filter((t) => t.status !== 'RETURNED').length;

    return (
      <div className="space-y-6">
        <SectionHeader
          title={`Welcome, ${user.name}`}
          subtitle={`Student ID: ${user.studentProfile?.studentCode || 'Pending'} · Academic Standing & Daily Schedule`}
          action={
            <button
              type="button"
              onClick={() => onNavigate('exams')}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
            >
              View Marks & Transcript
            </button>
          }
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Cumulative CGPA" value={(user.studentProfile?.cgpa ?? 0).toFixed(2)} tone="positive" />
          <StatCard
            label="Overall Attendance"
            value={`${avgAttendance}%`}
            tone={avgAttendance < 75 ? 'danger' : 'positive'}
            detail={avgAttendance < 75 ? 'Below 75% requirement' : 'Good standing'}
          />
          <StatCard
            label="Pending Fee Balance"
            value={`INR ${totalDue.toLocaleString()}`}
            tone={totalDue > 0 ? 'warning' : 'positive'}
          />
          <StatCard label="Library Books Borrowed" value={activeBooks} detail="Active loans" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Subject Attendance Breakdown
            </h3>
            <div className="space-y-3">
              {attendanceSummary.map((item) => (
                <div key={item.subjectId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {item.subjectCode} · {item.subjectName}
                    </span>
                    <span className={`font-mono font-semibold ${item.isShortage ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {item.percentage}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.isShortage ? 'bg-rose-600' : 'bg-indigo-600'}`}
                      style={{ width: `${Math.min(100, item.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Upcoming Timetable & Exams
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {timetables.slice(0, 6).map((slot) => (
                <div key={slot.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono text-indigo-600 dark:text-indigo-400 mr-2">
                      {slot.examDate ? `EXAM ${slot.examDate}` : slot.dayOfWeek} {slot.startTime}
                    </span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {slot.subjectCode} · {slot.subjectName}
                    </span>
                  </div>
                  <span className="text-slate-500">Room {slot.roomNumber}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'LIBRARY_ADMIN') {
    const overdue = libraryTx.filter((t) => t.status === 'OVERDUE');
    const issued = libraryTx.filter((t) => t.status !== 'RETURNED');
    const totalFines = libraryTx.reduce((s, t) => s + t.fineAmount, 0);

    return (
      <div className="space-y-6">
        <SectionHeader
          title="Library Operations Console"
          subtitle="Book inventory control, circulation desk, overdue alerts, and fine reconciliation."
          action={
            <button
              type="button"
              onClick={() => downloadCsvExport('library')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Catalog CSV
            </button>
          }
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Library Copies" value={kpis?.totalBooks ?? 0} />
          <StatCard label="Available on Shelf" value={kpis?.availableBooks ?? 0} tone="positive" />
          <StatCard label="Active Borrowings" value={issued.length} detail={`${overdue.length} overdue`} tone={overdue.length > 0 ? 'warning' : 'neutral'} />
          <StatCard label="Assessed Fines" value={`INR ${totalFines.toLocaleString()}`} />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Active & Overdue Borrowings</h3>
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Open Circulation Desk
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {issued.slice(0, 6).map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{t.bookTitle}</div>
                  <div className="text-slate-500">Borrower: {t.studentName} · Due {t.dueDate}</div>
                </div>
                <StatusLabel status={t.status} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ACCOUNTANT
  const pieData = [
    { name: 'Collected', value: kpis?.totalCollected ?? 0 },
    { name: 'Pending', value: kpis?.totalPending ?? 0 },
  ];
  return (
    <div className="space-y-6">
      <SectionHeader
        title="Finance & Bursar Dashboard"
        subtitle="Semester fee structures, payment verification, outstanding dues, and financial reconciliation."
        action={
          <button
            type="button"
            onClick={() => downloadCsvExport('finance')}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Finance CSV
          </button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Billed" value={`INR ${(kpis?.totalBilled ?? 0).toLocaleString()}`} />
        <StatCard label="Total Collected" value={`INR ${(kpis?.totalCollected ?? 0).toLocaleString()}`} tone="positive" />
        <StatCard label="Outstanding Dues" value={`INR ${(kpis?.totalPending ?? 0).toLocaleString()}`} tone="warning" />
        <StatCard label="Overdue Invoices" value={invoices.filter((i) => i.status === 'OVERDUE').length} tone="danger" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Collection Ratio</h3>
          <div className="h-56 mt-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={4}>
                  {pieData.map((_, i) => (
                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Pending & Overdue Invoices</h3>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Manage ledger
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {invoices
              .filter((i) => i.balanceAmount > 0)
              .slice(0, 5)
              .map((inv) => (
                <div key={inv.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-mono text-slate-500 mr-2">{inv.invoiceNumber}</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{inv.studentName}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono">INR {inv.balanceAmount.toLocaleString()}</span>
                    <StatusLabel status={inv.status} />
                  </div>
                </div>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
