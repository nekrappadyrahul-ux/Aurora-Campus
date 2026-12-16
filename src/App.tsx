import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  GraduationCap,
  Building2,
  ClipboardCheck,
  Award,
  CalendarClock,
  FileText,
  Wallet,
  BookOpen,
  Bell,
  FolderLock,
  ShieldCheck,
  CheckSquare,
  ScrollText,
  LogOut,
  Search,
  Sun,
  Moon,
  Menu,
  ChevronLeft,
} from 'lucide-react';
import { apiRequest, setCsrfToken } from './lib/api.ts';
import { logOutFirebase } from './lib/firebase.ts';
import { LoginView } from './components/LoginView.tsx';
import { RoleOverviewDashboard } from './components/dashboards/RoleOverviews.tsx';
import {
  AssignmentsModule,
  AttendanceModule,
  ExamsModule,
  FacultyModule,
  StructureModule,
  StudentsModule,
  TimetableModule,
} from './components/modules/AcademicModules.tsx';
import {
  AdminAndWorkflowsModule,
  DocumentsModule,
  FinanceModule,
  LibraryModule,
} from './components/modules/CampusModules.tsx';
import { TableSkeleton, ToastContainer } from './components/ui/Primitives.tsx';
import type {
  AnalyticsOverview,
  AttendanceRecord,
  AttendanceSummaryItem,
  AuthUser,
  FacultyRecord,
  StructureCatalog,
  StudentRecord,
  TimetableSlot,
  ToastItem,
  UserRole,
} from './types/erp.ts';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  SUPER_ADMIN: [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: 'Users & Roles', icon: Users },
    { id: 'structure', label: 'Departments', icon: Building2 },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'faculty', label: 'Faculty', icon: Users },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'exams', label: 'Exams & Results', icon: Award },
    { id: 'timetable', label: 'Timetable', icon: CalendarClock },
    { id: 'assignments', label: 'Assignments', icon: FileText },
    { id: 'finance', label: 'Finance', icon: Wallet },
    { id: 'library', label: 'Library', icon: BookOpen },
    { id: 'approvals', label: 'Approvals', icon: CheckSquare },
    { id: 'documents', label: 'Documents', icon: FolderLock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  PRINCIPAL: [
    { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
    { id: 'approvals', label: 'Approvals Queue', icon: CheckSquare },
    { id: 'structure', label: 'Departments', icon: Building2 },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'faculty', label: 'Faculty', icon: Users },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'exams', label: 'Results Publication', icon: Award },
    { id: 'finance', label: 'Finance Summary', icon: Wallet },
    { id: 'notifications', label: 'Announcements', icon: Bell },
    { id: 'audit', label: 'Audit Logs', icon: ScrollText },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  HOD: [
    { id: 'overview', label: 'Dept Overview', icon: LayoutDashboard },
    { id: 'students', label: 'Dept Students', icon: GraduationCap },
    { id: 'faculty', label: 'Dept Faculty', icon: Users },
    { id: 'structure', label: 'Curriculum', icon: Building2 },
    { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
    { id: 'exams', label: 'Exams & Results', icon: Award },
    { id: 'timetable', label: 'Timetable', icon: CalendarClock },
    { id: 'assignments', label: 'Assignments', icon: FileText },
    { id: 'approvals', label: 'Dept Approvals', icon: CheckSquare },
    { id: 'documents', label: 'Documents', icon: FolderLock },
    { id: 'notifications', label: 'Notices', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  FACULTY: [
    { id: 'overview', label: 'Teaching Desk', icon: LayoutDashboard },
    { id: 'attendance', label: 'Mark Attendance', icon: ClipboardCheck },
    { id: 'exams', label: 'Assessments & Marks', icon: Award },
    { id: 'assignments', label: 'Assignments', icon: FileText },
    { id: 'timetable', label: 'My Timetable', icon: CalendarClock },
    { id: 'students', label: 'Student Profiles', icon: GraduationCap },
    { id: 'notifications', label: 'Notices', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  STUDENT: [
    { id: 'overview', label: 'Academic Home', icon: LayoutDashboard },
    { id: 'attendance', label: 'My Attendance', icon: ClipboardCheck },
    { id: 'exams', label: 'Marks & Results', icon: Award },
    { id: 'timetable', label: 'Timetable & Exams', icon: CalendarClock },
    { id: 'assignments', label: 'Assignments', icon: FileText },
    { id: 'finance', label: 'Fees & Receipts', icon: Wallet },
    { id: 'library', label: 'Library Loans', icon: BookOpen },
    { id: 'documents', label: 'My Documents', icon: FolderLock },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  LIBRARY_ADMIN: [
    { id: 'overview', label: 'Library Overview', icon: LayoutDashboard },
    { id: 'library', label: 'Catalog & Circulation', icon: BookOpen },
    { id: 'students', label: 'Student Directory', icon: GraduationCap },
    { id: 'notifications', label: 'Notices', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
  ACCOUNTANT: [
    { id: 'overview', label: 'Finance Overview', icon: LayoutDashboard },
    { id: 'finance', label: 'Fees & Receipts', icon: Wallet },
    { id: 'students', label: 'Student Directory', icon: GraduationCap },
    { id: 'notifications', label: 'Fee Reminders', icon: Bell },
    { id: 'security', label: 'Security & 2FA', icon: ShieldCheck },
  ],
};

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Workspace Data
  const [structure, setStructure] = useState<StructureCatalog | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [facultyList, setFacultyList] = useState<FacultyRecord[]>([]);
  const [allocations, setAllocations] = useState<Array<{ id: number; facultyId: number; subjectCode: string; subjectName: string; sectionName: string }>>([]);
  const [timetables, setTimetables] = useState<TimetableSlot[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [attendanceSummary, setAttendanceSummary] = useState<AttendanceSummaryItem[]>([]);
  const [corrections, setCorrections] = useState<Array<{ id: number; studentName: string; requestedStatus: string; reason: string; status: string }>>([]);
  const [examsData, setExamsData] = useState<{ assessments: any[]; marks: any[]; results: any[] }>({ assessments: [], marks: [], results: [] });
  const [assignmentsData, setAssignmentsData] = useState<{ assignments: any[]; submissions: any[] }>({ assignments: [], submissions: [] });
  const [financeData, setFinanceData] = useState<{ structures: any[]; invoices: any[]; payments: any[] }>({ structures: [], invoices: [], payments: [] });
  const [libraryData, setLibraryData] = useState<{ books: any[]; transactions: any[] }>({ books: [], transactions: [] });
  const [notificationsList, setNotificationsList] = useState<any[]>([]);
  const [docs, setDocs] = useState<any[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const loadWorkspaceData = useCallback(async (activeUser: AuthUser) => {
    setDataLoading(true);
    try {
      const [structRes, analyticsRes, stuRes, facRes, ttRes, attRes, examRes, assignRes, libRes, notifRes, docRes] =
        await Promise.all([
          apiRequest<StructureCatalog>('/api/structure'),
          apiRequest<AnalyticsOverview>('/api/analytics/overview'),
          apiRequest<{ students: StudentRecord[] }>('/api/students'),
          apiRequest<{ faculty: FacultyRecord[]; allocations: any[] }>('/api/faculty'),
          apiRequest<{ timetables: TimetableSlot[] }>('/api/timetables'),
          apiRequest<{ records: AttendanceRecord[]; summary: AttendanceSummaryItem[]; corrections: any[] }>('/api/attendance'),
          apiRequest<{ assessments: any[]; marks: any[]; results: any[] }>('/api/exams'),
          apiRequest<{ assignments: any[]; submissions: any[] }>('/api/assignments'),
          apiRequest<{ books: any[]; transactions: any[] }>('/api/library'),
          apiRequest<{ notifications: any[] }>('/api/notifications'),
          apiRequest<{ documents: any[] }>('/api/documents'),
        ]);

      setStructure(structRes);
      setAnalytics(analyticsRes);
      setStudents(stuRes.students);
      setFacultyList(facRes.faculty);
      setAllocations(facRes.allocations);
      setTimetables(ttRes.timetables);
      setAttendanceRecords(attRes.records);
      setAttendanceSummary(attRes.summary);
      setCorrections(attRes.corrections);
      setExamsData(examRes);
      setAssignmentsData(assignRes);
      setLibraryData(libRes);
      setNotificationsList(notifRes.notifications);
      setDocs(docRes.documents);

      if (['SUPER_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'STUDENT'].includes(activeUser.role)) {
        const finRes = await apiRequest<{ structures: any[]; invoices: any[]; payments: any[] }>('/api/finance');
        setFinanceData(finRes);
      }
      if (['SUPER_ADMIN', 'PRINCIPAL'].includes(activeUser.role)) {
        const [uRes, aRes] = await Promise.all([
          apiRequest<{ users: any[] }>('/api/admin/users'),
          apiRequest<{ logs: any[] }>('/api/admin/audit-logs'),
        ]);
        setUsersList(uRes.users);
        setAuditLogs(aRes.logs);
      }
      if (['SUPER_ADMIN', 'PRINCIPAL', 'HOD'].includes(activeUser.role)) {
        const appRes = await apiRequest<{ approvals: any[] }>('/api/admin/approvals');
        setApprovals(appRes.approvals);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load institutional records');
    } finally {
      setDataLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    apiRequest<{ csrfToken: string; user: AuthUser }>('/api/auth/me')
      .then((res) => {
        setCsrfToken(res.csrfToken);
        setUser(res.user);
        return loadWorkspaceData(res.user);
      })
      .catch(() => setUser(null))
      .finally(() => setBootLoading(false));
  }, [loadWorkspaceData]);

  const handleAuthenticated = async (loggedInUser: AuthUser) => {
    setUser(loggedInUser);
    setActiveTab('overview');
    await loadWorkspaceData(loggedInUser);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore if session already expired
    }
    await logOutFirebase().catch(() => undefined);
    setCsrfToken('');
    setUser(null);
  };

  const navItems = useMemo(() => (user ? ROLE_NAV[user.role] : []), [user]);
  const unreadCount = notificationsList.filter((n) => !n.isRead).length;

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 p-8 max-w-5xl mx-auto">
        <TableSkeleton rows={6} />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginView
          onAuthenticated={handleAuthenticated}
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((d) => !d)}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          {!sidebarCollapsed && (
            <span className="font-display font-bold text-base tracking-tight whitespace-nowrap">
              Aurora Campus ERP
            </span>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle sidebar"
          >
            <ChevronLeft className={`w-4 h-4 transition-transform ${sidebarCollapsed ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!sidebarCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="font-bold text-base">Aurora Campus ERP</span>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-2">
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-indigo-600 text-white' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={handleLogout} className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-rose-600">
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
              <span>{user.role.replace(/_/g, ' ')}</span>
              <span className="mx-2">/</span>
              <span className="text-slate-900 dark:text-slate-100 font-semibold">{activeNav?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search students..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-600 w-48"
              />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 text-[10px] font-mono font-bold rounded-full bg-indigo-600 text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="hidden sm:block text-right pl-2 border-l border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{user.name}</div>
              <div className="text-[11px] font-mono text-slate-500">{user.email}</div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {user.mustChangePassword && activeTab !== 'security' && (
            <div className="mb-5 p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
              <span>Please update your initial password for account security.</span>
              <button type="button" onClick={() => setActiveTab('security')} className="font-semibold underline whitespace-nowrap">
                Update Password
              </button>
            </div>
          )}

          {dataLoading && !analytics ? (
            <TableSkeleton rows={6} />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                {activeTab === 'overview' && (
                  <RoleOverviewDashboard
                    user={user}
                    analytics={analytics}
                    attendanceSummary={attendanceSummary}
                    timetables={timetables}
                    approvals={approvals}
                    invoices={financeData.invoices}
                    libraryTx={libraryData.transactions}
                    auditLogs={auditLogs}
                    onNavigate={setActiveTab}
                  />
                )}
                {activeTab === 'students' && (
                  <StudentsModule
                    user={user}
                    students={students}
                    structure={structure}
                    searchQuery={searchQuery}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'faculty' && (
                  <FacultyModule
                    user={user}
                    facultyList={facultyList}
                    allocations={allocations}
                    structure={structure}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'structure' && (
                  <StructureModule
                    user={user}
                    structure={structure}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'attendance' && (
                  <AttendanceModule
                    user={user}
                    students={students}
                    structure={structure}
                    records={attendanceRecords}
                    summary={attendanceSummary}
                    corrections={corrections}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'exams' && (
                  <ExamsModule
                    user={user}
                    students={students}
                    structure={structure}
                    examsData={examsData}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'timetable' && (
                  <TimetableModule
                    user={user}
                    timetables={timetables}
                    facultyList={facultyList}
                    structure={structure}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'assignments' && (
                  <AssignmentsModule
                    user={user}
                    structure={structure}
                    assignmentsData={assignmentsData}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'finance' && (
                  <FinanceModule
                    user={user}
                    financeData={financeData}
                    structure={structure}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'library' && (
                  <LibraryModule
                    user={user}
                    students={students}
                    libraryData={libraryData}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {activeTab === 'documents' && (
                  <DocumentsModule
                    user={user}
                    docs={docs}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
                {(['users', 'approvals', 'audit', 'notifications', 'security'] as const).includes(
                  activeTab as 'users' | 'approvals' | 'audit' | 'notifications' | 'security',
                ) && (
                  <AdminAndWorkflowsModule
                    mode={activeTab as 'users' | 'approvals' | 'audit' | 'notifications' | 'security'}
                    user={user}
                    usersList={usersList}
                    approvals={approvals}
                    auditLogs={auditLogs}
                    notificationsList={notificationsList}
                    structure={structure}
                    onRefresh={() => loadWorkspaceData(user)}
                    notify={notify}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </main>
      </div>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))}
      />
    </div>
  );
}
