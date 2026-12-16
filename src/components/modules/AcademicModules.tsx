import React, { useState } from 'react';
import { Plus, Download, Printer, AlertTriangle, Check, X } from 'lucide-react';
import { apiRequest, downloadCsvExport } from '../../lib/api.ts';
import type {
  AttendanceRecord,
  AttendanceSummaryItem,
  AuthUser,
  FacultyRecord,
  StructureCatalog,
  StudentRecord,
  TimetableSlot,
} from '../../types/erp.ts';
import { EmptyState, Modal, SectionHeader, StatusLabel } from '../ui/Primitives.tsx';

export function StudentsModule({
  user,
  students,
  structure,
  searchQuery,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  students: StudentRecord[];
  structure: StructureCatalog | null;
  searchQuery: string;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    departmentId: structure?.departments[0]?.id || 1,
    courseId: structure?.courses[0]?.id || 1,
    semesterId: structure?.semesters[0]?.id || 1,
    sectionId: structure?.sections[0]?.id || 1,
    batchYear: 2026,
    phone: '',
    guardianName: '',
  });

  const canManage = user.role === 'SUPER_ADMIN' || user.role === 'HOD';
  const filtered = students.filter((s) => {
    const matchesDept = deptFilter === 'ALL' || s.departmentCode === deptFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.studentCode.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q);
    return matchesDept && matchesSearch;
  });

  const handleAdmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/students', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          departmentId: Number(form.departmentId),
          courseId: Number(form.courseId),
          semesterId: Number(form.semesterId),
          sectionId: Number(form.sectionId),
          batchYear: Number(form.batchYear),
        }),
      });
      notify('success', 'Student admitted and student ID generated.');
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Admission failed');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await apiRequest(`/api/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify('success', `Student status updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Update failed');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Student Directory & Admissions"
        subtitle="Department, course, semester allocation, academic standing, and enrollment records."
        action={
          <div className="flex items-center gap-2">
            {user.role !== 'STUDENT' && (
              <button
                type="button"
                onClick={() => downloadCsvExport('students')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            )}
            {canManage && (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Admit Student
              </button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {['ALL', ...(structure?.departments.map((d) => d.code) ?? [])].map((code) => (
          <button
            key={code}
            type="button"
            onClick={() => setDeptFilter(code)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
              deptFilter === code
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {code === 'ALL' ? 'All Departments' : code}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No matching students" description="Adjust your search filter or admit a new student." />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <tr>
                <th className="py-3 px-4 font-medium">Student ID</th>
                <th className="py-3 px-4 font-medium">Name & Email</th>
                <th className="py-3 px-4 font-medium">Program</th>
                <th className="py-3 px-4 font-medium">Semester / Sec</th>
                <th className="py-3 px-4 font-medium text-right">CGPA</th>
                <th className="py-3 px-4 font-medium">Status</th>
                {canManage && <th className="py-3 px-4 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{s.studentCode}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.email}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {s.departmentCode} · {s.courseName}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {s.semesterName} · Sec {s.sectionName}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-medium">{s.cgpa.toFixed(2)}</td>
                  <td className="py-3 px-4">
                    <StatusLabel status={s.status} />
                  </td>
                  {canManage && (
                    <td className="py-3 px-4 text-right">
                      <select
                        aria-label={`Change status for ${s.name}`}
                        value={s.status}
                        onChange={(e) => handleStatusChange(s.id, e.target.value)}
                        className="text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1"
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="PROBATION">PROBATION</option>
                        <option value="GRADUATED">GRADUATED</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                      </select>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={modalOpen} title="Admit New Student" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleAdmit} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Initial Password (min 8)</label>
              <input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Batch Year</label>
              <input type="number" required value={form.batchYear} onChange={(e) => setForm({ ...form, batchYear: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Course</label>
              <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Semester</label>
              <select value={form.semesterId} onChange={(e) => setForm({ ...form, semesterId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.sections.map((sec) => <option key={sec.id} value={sec.id}>Section {sec.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50">
              {busy ? 'Admitting...' : 'Confirm Admission'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function FacultyModule({
  user,
  facultyList,
  allocations,
  structure,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  facultyList: FacultyRecord[];
  allocations: Array<{ id: number; facultyId: number; subjectCode: string; subjectName: string; sectionName: string }>;
  structure: StructureCatalog | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    departmentId: structure?.departments[0]?.id || 1,
    designation: 'Assistant Professor',
    qualification: 'Ph.D.',
    specialization: '',
    officeRoom: '',
    maxWeeklyHours: 18,
  });
  const [assignForm, setAssignForm] = useState({
    facultyId: facultyList[0]?.id || 1,
    subjectId: structure?.subjects[0]?.id || 1,
    sectionId: structure?.sections[0]?.id || 1,
  });

  const canManage = user.role === 'SUPER_ADMIN' || user.role === 'HOD';

  const handleCreateFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/faculty', { method: 'POST', body: JSON.stringify(form) });
      notify('success', 'Faculty profile created.');
      setAddOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add faculty');
    }
  };

  const handleAssignSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/faculty/assign-subject', {
        method: 'POST',
        body: JSON.stringify({
          facultyId: Number(assignForm.facultyId),
          subjectId: Number(assignForm.subjectId),
          sectionId: Number(assignForm.sectionId),
        }),
      });
      notify('success', 'Subject assigned to faculty workload.');
      setAssignOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Assignment failed');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Faculty & Workload Management"
        subtitle="Academic staff profiles, subject allocations, and weekly instructional capacity."
        action={
          canManage ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAssignOpen(true)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Assign Subject
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Faculty
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <tr>
              <th className="py-3 px-4 font-medium">Employee ID</th>
              <th className="py-3 px-4 font-medium">Faculty</th>
              <th className="py-3 px-4 font-medium">Department & Designation</th>
              <th className="py-3 px-4 font-medium">Assigned Subjects</th>
              <th className="py-3 px-4 font-medium text-right">Weekly Cap</th>
              <th className="py-3 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {facultyList.map((f) => {
              const mySubs = allocations.filter((a) => a.facultyId === f.id);
              return (
                <tr key={f.id}>
                  <td className="py-3 px-4 font-mono text-xs">{f.employeeCode}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{f.name}</div>
                    <div className="text-xs text-slate-500">{f.email}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {f.departmentCode} · {f.designation}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {mySubs.length > 0
                      ? mySubs.map((s) => `${s.subjectCode} (Sec ${s.sectionName})`).join(' · ')
                      : 'Unassigned'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono">{f.maxWeeklyHours}h</td>
                  <td className="py-3 px-4"><StatusLabel status={f.status} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={addOpen} title="Add Faculty Member" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleCreateFaculty} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="email" required placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="password" required minLength={8} placeholder="Initial Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.departments.map((d) => <option key={d.id} value={d.id}>{d.code} — {d.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Qualification" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">Create Profile</button>
          </div>
        </form>
      </Modal>

      <Modal open={assignOpen} title="Assign Subject to Faculty" onClose={() => setAssignOpen(false)}>
        <form onSubmit={handleAssignSubject} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Faculty Member</label>
            <select value={assignForm.facultyId} onChange={(e) => setAssignForm({ ...assignForm, facultyId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {facultyList.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.departmentCode})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Subject</label>
            <select value={assignForm.subjectId} onChange={(e) => setAssignForm({ ...assignForm, subjectId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Section</label>
            <select value={assignForm.sectionId} onChange={(e) => setAssignForm({ ...assignForm, sectionId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.sections.map((sec) => <option key={sec.id} value={sec.id}>Section {sec.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAssignOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">Save Allocation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function StructureModule({
  user,
  structure,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  structure: StructureCatalog | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [deptOpen, setDeptOpen] = useState(false);
  const [subjOpen, setSubjOpen] = useState(false);
  const [deptForm, setDeptForm] = useState({ code: '', name: '', building: '', description: '' });
  const [subjForm, setSubjForm] = useState({
    code: '',
    name: '',
    departmentId: structure?.departments[0]?.id || 1,
    semesterId: structure?.semesters[0]?.id || 1,
    credits: 4,
    subjectType: 'CORE',
  });

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/departments', { method: 'POST', body: JSON.stringify(deptForm) });
      notify('success', 'Department created.');
      setDeptOpen(false);
      setDeptForm({ code: '', name: '', building: '', description: '' });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create department');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/subjects', { method: 'POST', body: JSON.stringify(subjForm) });
      notify('success', 'Subject added to curriculum.');
      setSubjOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add subject');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Departments, Courses & Curriculum"
        subtitle="Academic hierarchy, degree programs, credit structures, and instructional buildings."
        action={
          <div className="flex items-center gap-2">
            {(user.role === 'SUPER_ADMIN' || user.role === 'HOD') && (
              <button type="button" onClick={() => setSubjOpen(true)} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                Add Subject
              </button>
            )}
            {user.role === 'SUPER_ADMIN' && (
              <button type="button" onClick={() => setDeptOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
                Add Department
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {structure?.departments.map((d) => (
          <div key={d.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">{d.code}</span>
              <span className="text-xs text-slate-500">{d.building} · Est. {d.establishedYear}</span>
            </div>
            <h3 className="mt-1.5 text-base font-semibold text-slate-900 dark:text-slate-100">{d.name}</h3>
            {d.description && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{d.description}</p>}
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Subject Catalog</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Code</th>
              <th className="py-2.5 px-4 font-medium">Subject Title</th>
              <th className="py-2.5 px-4 font-medium">Type</th>
              <th className="py-2.5 px-4 font-medium text-right">Credits</th>
              <th className="py-2.5 px-4 font-medium text-right">Max Marks (Int/Ext)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {structure?.subjects.map((sub) => (
              <tr key={sub.id}>
                <td className="py-2.5 px-4 font-mono text-xs">{sub.code}</td>
                <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{sub.name}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500">{sub.subjectType}</td>
                <td className="py-2.5 px-4 text-right font-mono">{sub.credits}</td>
                <td className="py-2.5 px-4 text-right font-mono text-xs">{sub.maxInternalMarks} / {sub.maxExternalMarks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={deptOpen} title="Create Department" onClose={() => setDeptOpen(false)}>
        <form onSubmit={handleCreateDept} className="space-y-3 text-sm">
          <input required placeholder="Code (e.g., AI)" value={deptForm.code} onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input required placeholder="Department Name" value={deptForm.name} onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input required placeholder="Building Name" value={deptForm.building} onChange={(e) => setDeptForm({ ...deptForm, building: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <textarea placeholder="Description" value={deptForm.description} onChange={(e) => setDeptForm({ ...deptForm, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeptOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Save Department</button>
          </div>
        </form>
      </Modal>

      <Modal open={subjOpen} title="Add Curriculum Subject" onClose={() => setSubjOpen(false)}>
        <form onSubmit={handleCreateSubject} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Code (e.g., CS601)" value={subjForm.code} onChange={(e) => setSubjForm({ ...subjForm, code: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={subjForm.subjectType} onChange={(e) => setSubjForm({ ...subjForm, subjectType: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="CORE">CORE</option>
              <option value="ELECTIVE">ELECTIVE</option>
              <option value="LAB">LAB</option>
            </select>
          </div>
          <input required placeholder="Subject Name" value={subjForm.name} onChange={(e) => setSubjForm({ ...subjForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-3">
            <select value={subjForm.departmentId} onChange={(e) => setSubjForm({ ...subjForm, departmentId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
            </select>
            <select value={subjForm.semesterId} onChange={(e) => setSubjForm({ ...subjForm, semesterId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.semesters.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubjOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Save Subject</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AttendanceModule({
  user,
  students,
  structure,
  records,
  summary,
  corrections,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  students: StudentRecord[];
  structure: StructureCatalog | null;
  records: AttendanceRecord[];
  summary: AttendanceSummaryItem[];
  corrections: Array<{ id: number; studentName: string; requestedStatus: string; reason: string; status: string }>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [tab, setTab] = useState<'summary' | 'mark' | 'corrections'>('summary');
  const [subjectId, setSubjectId] = useState(structure?.subjects[0]?.id || 1);
  const [sectionId, setSectionId] = useState(structure?.sections[0]?.id || 1);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [statuses, setStatuses] = useState<Record<number, string>>({});

  const [corrOpen, setCorrOpen] = useState(false);
  const [corrTargetId, setCorrTargetId] = useState<number>(0);
  const [corrStatus, setCorrStatus] = useState<'PRESENT' | 'EXCUSED' | 'LATE'>('EXCUSED');
  const [corrReason, setCorrReason] = useState('');

  const canMark = ['SUPER_ADMIN', 'HOD', 'FACULTY'].includes(user.role);
  const sectionStudents = students.filter((s) => s.sectionId === Number(sectionId));

  const handleMarkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sectionStudents.length === 0) {
      notify('error', 'No students enrolled in selected section.');
      return;
    }
    try {
      await apiRequest('/api/attendance/mark', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: Number(subjectId),
          sectionId: Number(sectionId),
          date,
          entries: sectionStudents.map((s) => ({
            studentId: s.id,
            status: statuses[s.id] || 'PRESENT',
          })),
        }),
      });
      notify('success', `Attendance recorded for ${sectionStudents.length} student(s).`);
      await onRefresh();
      setTab('summary');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save attendance');
    }
  };

  const handleRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/attendance/corrections', {
        method: 'POST',
        body: JSON.stringify({
          attendanceId: corrTargetId,
          requestedStatus: corrStatus,
          reason: corrReason,
        }),
      });
      notify('success', 'Correction request submitted for review.');
      setCorrOpen(false);
      setCorrReason('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Request failed');
    }
  };

  const handleReviewCorrection = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiRequest(`/api/attendance/corrections/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: decision }),
      });
      notify('success', `Correction ${decision.toLowerCase()}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Review failed');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Attendance Management"
        subtitle="Subject-wise percentages, shortage alerts (<75%), daily roll call, and correction approvals."
        action={
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button type="button" onClick={() => setTab('summary')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'summary' ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}>
              Summary & Logs
            </button>
            {canMark && (
              <button type="button" onClick={() => setTab('mark')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'mark' ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}>
                Mark Roll Call
              </button>
            )}
            <button type="button" onClick={() => setTab('corrections')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${tab === 'corrections' ? 'bg-white dark:bg-slate-900 shadow-sm text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}>
              Corrections ({corrections.filter((c) => c.status === 'PENDING').length})
            </button>
          </div>
        }
      />

      {tab === 'summary' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-medium">Student</th>
                  <th className="py-3 px-4 font-medium">Subject</th>
                  <th className="py-3 px-4 font-medium text-right">Present / Total</th>
                  <th className="py-3 px-4 font-medium text-right">Percentage</th>
                  <th className="py-3 px-4 font-medium">Standing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.map((row) => (
                  <tr key={`${row.studentId}-${row.subjectId}`}>
                    <td className="py-3 px-4">
                      <span className="font-mono text-xs text-slate-500 mr-2">{row.studentCode}</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{row.studentName}</span>
                    </td>
                    <td className="py-3 px-4 text-xs">{row.subjectCode} · {row.subjectName}</td>
                    <td className="py-3 px-4 text-right font-mono text-xs">{row.present + row.excused} / {row.total}</td>
                    <td className={`py-3 px-4 text-right font-mono font-semibold ${row.isShortage ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {row.percentage}%
                    </td>
                    <td className="py-3 px-4">
                      {row.isShortage ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600">
                          <AlertTriangle className="w-3.5 h-3.5" /> Shortage (&lt;75%)
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Eligible</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Recent Daily Entries</div>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Student</th>
                  <th className="py-2.5 px-4 font-medium">Subject</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  {user.role === 'STUDENT' && <th className="py-2.5 px-4 font-medium text-right">Request</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.slice(0, 20).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono text-xs">{r.date}</td>
                    <td className="py-2.5 px-4 text-xs font-medium">{r.studentName}</td>
                    <td className="py-2.5 px-4 text-xs">{r.subjectCode} · {r.subjectName}</td>
                    <td className="py-2.5 px-4"><StatusLabel status={r.status} /></td>
                    {user.role === 'STUDENT' && (
                      <td className="py-2.5 px-4 text-right">
                        {r.status === 'ABSENT' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCorrTargetId(r.id);
                              setCorrOpen(true);
                            }}
                            className="text-xs text-indigo-600 hover:underline"
                          >
                            Request Correction
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'mark' && canMark && (
        <form onSubmit={handleMarkSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium mb-1">Subject</label>
              <select value={subjectId} onChange={(e) => setSubjectId(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select value={sectionId} onChange={(e) => setSectionId(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.sections.map((sec) => <option key={sec.id} value={sec.id}>Section {sec.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sectionStudents.map((stu) => (
              <div key={stu.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs text-slate-500 mr-2">{stu.studentCode}</span>
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{stu.name}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatuses({ ...statuses, [stu.id]: st })}
                      className={`px-2.5 py-1 text-xs rounded-md font-medium transition-colors ${
                        (statuses[stu.id] || 'PRESENT') === st
                          ? 'bg-indigo-600 text-white'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button type="submit" className="px-5 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
              Submit Attendance Sheet
            </button>
          </div>
        </form>
      )}

      {tab === 'corrections' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {corrections.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No attendance correction requests submitted.</p>
          ) : (
            corrections.map((c) => (
              <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {c.studentName} · Requested: {c.requestedStatus}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{c.reason}</div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusLabel status={c.status} />
                  {canMark && c.status === 'PENDING' && (
                    <>
                      <button type="button" onClick={() => handleReviewCorrection(c.id, 'APPROVED')} className="p-1.5 rounded-md bg-emerald-600 text-white" aria-label="Approve">
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleReviewCorrection(c.id, 'REJECTED')} className="p-1.5 rounded-md bg-rose-600 text-white" aria-label="Reject">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <Modal open={corrOpen} title="Request Attendance Correction" onClose={() => setCorrOpen(false)}>
        <form onSubmit={handleRequestCorrection} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Requested Status</label>
            <select value={corrStatus} onChange={(e) => setCorrStatus(e.target.value as 'PRESENT' | 'EXCUSED' | 'LATE')} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="EXCUSED">EXCUSED (Medical / Academic Duty)</option>
              <option value="PRESENT">PRESENT (Roll Call Error)</option>
              <option value="LATE">LATE</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Justification</label>
            <textarea required minLength={5} value={corrReason} onChange={(e) => setCorrReason(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="Provide reason or reference..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ExamsModule({
  user,
  students,
  structure,
  examsData,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  students: StudentRecord[];
  structure: StructureCatalog | null;
  examsData: {
    assessments: Array<{ id: number; subjectCode: string; subjectName: string; title: string; assessmentType: string; maxMarks: number; examDate: string }>;
    marks: Array<{ id: number; assessmentTitle: string; subjectCode: string; subjectName: string; studentCode: string; studentName: string; obtainedMarks: number; maxMarks: number; percentage: number; grade: string }>;
    results: Array<{ id: number; studentCode: string; studentName: string; semesterName: string; sgpa: number; cgpa: number; totalCredits: number; earnedCredits: number; status: string }>;
  };
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [marksOpen, setMarksOpen] = useState(false);
  const [reportResult, setReportResult] = useState<typeof examsData.results[0] | null>(null);
  const [markForm, setMarkForm] = useState({
    assessmentId: examsData.assessments[0]?.id || 1,
    studentId: students[0]?.id || 1,
    obtainedMarks: 0,
    remarks: '',
  });

  const canEnterMarks = ['SUPER_ADMIN', 'HOD', 'FACULTY'].includes(user.role);
  const canCompute = ['SUPER_ADMIN', 'PRINCIPAL', 'HOD'].includes(user.role);

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/exams/marks', {
        method: 'POST',
        body: JSON.stringify({
          assessmentId: Number(markForm.assessmentId),
          studentId: Number(markForm.studentId),
          obtainedMarks: Number(markForm.obtainedMarks),
          remarks: markForm.remarks,
        }),
      });
      notify('success', 'Assessment marks saved.');
      setMarksOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save marks');
    }
  };

  const handleComputeResults = async () => {
    const semId = structure?.semesters[0]?.id;
    if (!semId) return;
    try {
      const res = await apiRequest<{ computedCount: number }>('/api/exams/compute-results', {
        method: 'POST',
        body: JSON.stringify({ semesterId: semId }),
      });
      notify('success', `Computed SGPA & CGPA for ${res.computedCount} student(s).`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Computation failed');
    }
  };

  const handleResultStatus = async (id: number, status: 'HOD_APPROVED' | 'PUBLISHED') => {
    try {
      await apiRequest(`/api/exams/results/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify('success', `Result status updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Status update failed');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Examinations, Marks & Results"
        subtitle="Internal assessment marks, SGPA/CGPA computation, publication workflow, and grade cards."
        action={
          <div className="flex items-center gap-2">
            {canCompute && (
              <button type="button" onClick={handleComputeResults} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                Recompute SGPA/CGPA
              </button>
            )}
            {canEnterMarks && (
              <button type="button" onClick={() => setMarksOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
                Enter Marks
              </button>
            )}
          </div>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Semester Results & Transcripts</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium">Semester</th>
              <th className="py-2.5 px-4 font-medium text-right">SGPA</th>
              <th className="py-2.5 px-4 font-medium text-right">CGPA</th>
              <th className="py-2.5 px-4 font-medium text-right">Credits</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              <th className="py-2.5 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {examsData.results.map((r) => (
              <tr key={r.id}>
                <td className="py-3 px-4">
                  <span className="font-mono text-xs text-slate-500 mr-2">{r.studentCode}</span>
                  <span className="font-medium">{r.studentName}</span>
                </td>
                <td className="py-3 px-4 text-xs">{r.semesterName}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold">{r.sgpa.toFixed(2)}</td>
                <td className="py-3 px-4 text-right font-mono font-semibold">{r.cgpa.toFixed(2)}</td>
                <td className="py-3 px-4 text-right font-mono text-xs">{r.earnedCredits}/{r.totalCredits}</td>
                <td className="py-3 px-4"><StatusLabel status={r.status} /></td>
                <td className="py-3 px-4 text-right space-x-2">
                  <button type="button" onClick={() => setReportResult(r)} className="text-xs text-indigo-600 hover:underline">
                    Marksheet
                  </button>
                  {user.role === 'HOD' && r.status === 'DRAFT' && (
                    <button type="button" onClick={() => handleResultStatus(r.id, 'HOD_APPROVED')} className="text-xs text-emerald-600 hover:underline">
                      HOD Approve
                    </button>
                  )}
                  {(user.role === 'PRINCIPAL' || user.role === 'SUPER_ADMIN') && r.status !== 'PUBLISHED' && (
                    <button type="button" onClick={() => handleResultStatus(r.id, 'PUBLISHED')} className="text-xs text-emerald-600 hover:underline">
                      Publish
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Assessment Marks Ledger</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium">Subject & Assessment</th>
              <th className="py-2.5 px-4 font-medium text-right">Score</th>
              <th className="py-2.5 px-4 font-medium text-right">%</th>
              <th className="py-2.5 px-4 font-medium text-right">Grade</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {examsData.marks.map((m) => (
              <tr key={m.id}>
                <td className="py-2.5 px-4 text-xs font-medium">{m.studentCode} · {m.studentName}</td>
                <td className="py-2.5 px-4 text-xs">{m.subjectCode} · {m.assessmentTitle}</td>
                <td className="py-2.5 px-4 text-right font-mono">{m.obtainedMarks} / {m.maxMarks}</td>
                <td className="py-2.5 px-4 text-right font-mono text-xs">{m.percentage}%</td>
                <td className="py-2.5 px-4 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">{m.grade}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={marksOpen} title="Enter Assessment Marks" onClose={() => setMarksOpen(false)}>
        <form onSubmit={handleSaveMark} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Assessment</label>
            <select value={markForm.assessmentId} onChange={(e) => setMarkForm({ ...markForm, assessmentId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {examsData.assessments.map((a) => <option key={a.id} value={a.id}>{a.subjectCode} — {a.title} (Max {a.maxMarks})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Student</label>
            <select value={markForm.studentId} onChange={(e) => setMarkForm({ ...markForm, studentId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {students.map((s) => <option key={s.id} value={s.id}>{s.studentCode} — {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Obtained Marks</label>
            <input type="number" step="0.5" min={0} required value={markForm.obtainedMarks} onChange={(e) => setMarkForm({ ...markForm, obtainedMarks: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <input placeholder="Evaluation remarks (optional)" value={markForm.remarks} onChange={(e) => setMarkForm({ ...markForm, remarks: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMarksOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Save Marks</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(reportResult)} title="Official Grade Report Card" onClose={() => setReportResult(null)}>
        {reportResult && (
          <div className="space-y-4 text-sm">
            <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1">
              <div className="text-xs text-slate-500">Aurora Institute of Technology · Official Statement of Grades</div>
              <div className="text-base font-semibold">{reportResult.studentName} ({reportResult.studentCode})</div>
              <div className="text-xs text-slate-600 dark:text-slate-300">{reportResult.semesterName}</div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                <div className="text-xs text-slate-500">SGPA</div>
                <div className="text-lg font-mono font-bold">{reportResult.sgpa.toFixed(2)}</div>
              </div>
              <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                <div className="text-xs text-slate-500">CGPA</div>
                <div className="text-lg font-mono font-bold">{reportResult.cgpa.toFixed(2)}</div>
              </div>
              <div className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg">
                <div className="text-xs text-slate-500">Credits</div>
                <div className="text-lg font-mono font-bold">{reportResult.earnedCredits}/{reportResult.totalCredits}</div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white">
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function TimetableModule({
  user,
  timetables,
  facultyList,
  structure,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  timetables: TimetableSlot[];
  facultyList: FacultyRecord[];
  structure: StructureCatalog | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [slotOpen, setSlotOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'CLASS' | 'EXAM'>('CLASS');
  const [form, setForm] = useState({
    sectionId: structure?.sections[0]?.id || 1,
    subjectId: structure?.subjects[0]?.id || 1,
    facultyId: facultyList[0]?.id || 1,
    classroomId: structure?.classrooms[0]?.id || 1,
    dayOfWeek: 'MON',
    startTime: '11:30',
    endTime: '12:30',
    slotType: 'LECTURE',
    examDate: '',
  });

  const canManage = ['SUPER_ADMIN', 'HOD', 'FACULTY'].includes(user.role);
  const filtered = timetables.filter((t) =>
    viewMode === 'EXAM' ? t.slotType === 'EXAM' : t.slotType !== 'EXAM',
  );

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/timetables', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          sectionId: Number(form.sectionId),
          subjectId: Number(form.subjectId),
          facultyId: Number(form.facultyId),
          classroomId: Number(form.classroomId),
          examDate: form.slotType === 'EXAM' ? form.examDate : undefined,
        }),
      });
      notify('success', 'Timetable slot scheduled (no conflicts detected).');
      setSlotOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Conflict detected');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Timetable & Examination Schedule"
        subtitle="Class timetables, classroom allocation, and automatic faculty/room conflict prevention."
        action={
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button type="button" onClick={() => setViewMode('CLASS')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${viewMode === 'CLASS' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}>Class Timetable</button>
              <button type="button" onClick={() => setViewMode('EXAM')} className={`px-3 py-1.5 text-xs font-medium rounded-md ${viewMode === 'EXAM' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-500'}`}>Exam Schedule</button>
            </div>
            {canManage && (
              <button type="button" onClick={() => setSlotOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
                Schedule Slot
              </button>
            )}
          </div>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3 px-4 font-medium">{viewMode === 'EXAM' ? 'Exam Date' : 'Day'}</th>
              <th className="py-3 px-4 font-medium">Time</th>
              <th className="py-3 px-4 font-medium">Subject</th>
              <th className="py-3 px-4 font-medium">Faculty</th>
              <th className="py-3 px-4 font-medium">Section & Room</th>
              <th className="py-3 px-4 font-medium">Type</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((slot) => (
              <tr key={slot.id}>
                <td className="py-3 px-4 font-mono text-xs font-medium">{slot.examDate || slot.dayOfWeek}</td>
                <td className="py-3 px-4 font-mono text-xs">{slot.startTime} – {slot.endTime}</td>
                <td className="py-3 px-4 font-medium">{slot.subjectCode} · {slot.subjectName}</td>
                <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{slot.facultyName}</td>
                <td className="py-3 px-4 text-xs">Sec {slot.sectionName} · {slot.roomNumber}</td>
                <td className="py-3 px-4 text-xs text-indigo-600 dark:text-indigo-400 font-medium">{slot.slotType}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={slotOpen} title="Schedule Timetable Slot (Conflict Checked)" onClose={() => setSlotOpen(false)}>
        <form onSubmit={handleSchedule} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Subject</label>
              <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Faculty</label>
              <select value={form.facultyId} onChange={(e) => setForm({ ...form, facultyId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {facultyList.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select value={form.sectionId} onChange={(e) => setForm({ ...form, sectionId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.sections.map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Classroom</label>
              <select value={form.classroomId} onChange={(e) => setForm({ ...form, classroomId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {structure?.classrooms.map((c) => <option key={c.id} value={c.id}>{c.roomNumber} ({c.roomType})</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <select value={form.dayOfWeek} onChange={(e) => setForm({ ...form, dayOfWeek: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={form.slotType} onChange={(e) => setForm({ ...form, slotType: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="LECTURE">LECTURE</option>
              <option value="LAB">LAB</option>
              <option value="EXAM">EXAM</option>
            </select>
            {form.slotType === 'EXAM' && (
              <input type="date" required value={form.examDate} onChange={(e) => setForm({ ...form, examDate: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSlotOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Schedule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AssignmentsModule({
  user,
  structure,
  assignmentsData,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  structure: StructureCatalog | null;
  assignmentsData: {
    assignments: Array<{ id: number; subjectCode: string; subjectName: string; sectionName: string; facultyName: string; title: string; description: string; dueDate: string; maxScore: number }>;
    submissions: Array<{ id: number; assignmentId: number; studentCode: string; studentName: string; submissionText: string; score: number | null; feedback: string | null; status: string }>;
  };
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [submitTarget, setSubmitTarget] = useState<number | null>(null);
  const [gradeTarget, setGradeTarget] = useState<number | null>(null);

  const [newAssign, setNewAssign] = useState({
    subjectId: structure?.subjects[0]?.id || 1,
    sectionId: structure?.sections[0]?.id || 1,
    title: '',
    description: '',
    dueDate: '2026-12-30',
    maxScore: 100,
  });
  const [subText, setSubText] = useState('');
  const [gradeForm, setGradeForm] = useState({ score: 85, feedback: '' });

  const canCreate = ['SUPER_ADMIN', 'HOD', 'FACULTY'].includes(user.role);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/assignments', { method: 'POST', body: JSON.stringify(newAssign) });
      notify('success', 'Assignment published.');
      setCreateOpen(false);
      setNewAssign({ ...newAssign, title: '', description: '' });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Creation failed');
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTarget) return;
    try {
      await apiRequest(`/api/assignments/${submitTarget}/submit`, {
        method: 'POST',
        body: JSON.stringify({ submissionText: subText }),
      });
      notify('success', 'Assignment submitted.');
      setSubmitTarget(null);
      setSubText('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Submission failed');
    }
  };

  const handleGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeTarget) return;
    try {
      await apiRequest(`/api/assignments/submissions/${gradeTarget}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ score: Number(gradeForm.score), feedback: gradeForm.feedback }),
      });
      notify('success', 'Submission graded.');
      setGradeTarget(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Grading failed');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Assignments & Coursework"
        subtitle="Faculty-published coursework, student submissions, deadlines, and evaluation feedback."
        action={
          canCreate ? (
            <button type="button" onClick={() => setCreateOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
              Create Assignment
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {assignmentsData.assignments.map((a) => {
          const subs = assignmentsData.submissions.filter((s) => s.assignmentId === a.id);
          return (
            <div key={a.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{a.subjectCode} · Sec {a.sectionName}</span>
                <span className="font-mono">Due {a.dueDate} · Max {a.maxScore}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{a.title}</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{a.description}</p>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-500">Faculty: {a.facultyName} · {subs.length} submission(s)</span>
                {user.role === 'STUDENT' && (
                  <button type="button" onClick={() => setSubmitTarget(a.id)} className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                    Submit Work
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Submissions & Grades</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium">Submission Summary</th>
              <th className="py-2.5 px-4 font-medium text-right">Score</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              {canCreate && <th className="py-2.5 px-4 font-medium text-right">Evaluate</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {assignmentsData.submissions.map((s) => (
              <tr key={s.id}>
                <td className="py-2.5 px-4 text-xs font-medium">{s.studentCode} · {s.studentName}</td>
                <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300 max-w-md truncate">{s.submissionText}</td>
                <td className="py-2.5 px-4 text-right font-mono">{s.score !== null ? s.score : '—'}</td>
                <td className="py-2.5 px-4"><StatusLabel status={s.status} /></td>
                {canCreate && (
                  <td className="py-2.5 px-4 text-right">
                    <button type="button" onClick={() => setGradeTarget(s.id)} className="text-xs text-indigo-600 hover:underline">
                      Grade
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={createOpen} title="Publish Assignment" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <select value={newAssign.subjectId} onChange={(e) => setNewAssign({ ...newAssign, subjectId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.subjects.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            <select value={newAssign.sectionId} onChange={(e) => setNewAssign({ ...newAssign, sectionId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.sections.map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
            </select>
          </div>
          <input required placeholder="Assignment Title" value={newAssign.title} onChange={(e) => setNewAssign({ ...newAssign, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <textarea required placeholder="Instructions and rubric" value={newAssign.description} onChange={(e) => setNewAssign({ ...newAssign, description: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-3">
            <input type="date" required value={newAssign.dueDate} onChange={(e) => setNewAssign({ ...newAssign, dueDate: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="number" required value={newAssign.maxScore} onChange={(e) => setNewAssign({ ...newAssign, maxScore: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Publish</button>
          </div>
        </form>
      </Modal>

      <Modal open={submitTarget !== null} title="Submit Assignment" onClose={() => setSubmitTarget(null)}>
        <form onSubmit={handleSubmitWork} className="space-y-3 text-sm">
          <textarea required minLength={5} rows={4} placeholder="Enter your solution summary, repository link, or notes..." value={subText} onChange={(e) => setSubText(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubmitTarget(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Submit</button>
          </div>
        </form>
      </Modal>

      <Modal open={gradeTarget !== null} title="Grade Submission" onClose={() => setGradeTarget(null)}>
        <form onSubmit={handleGrade} className="space-y-3 text-sm">
          <input type="number" min={0} required value={gradeForm.score} onChange={(e) => setGradeForm({ ...gradeForm, score: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <textarea placeholder="Evaluation feedback..." value={gradeForm.feedback} onChange={(e) => setGradeForm({ ...gradeForm, feedback: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGradeTarget(null)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Save Grade</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
