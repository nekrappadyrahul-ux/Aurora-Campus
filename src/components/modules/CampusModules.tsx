import React, { useState } from 'react';
import {
  Download,
  Plus,
  Printer,
  Shield,
  Upload,
  Check,
  X,
  BookOpen,
} from 'lucide-react';
import { apiRequest, downloadCsvExport } from '../../lib/api.ts';
import type { AuthUser, StructureCatalog, StudentRecord } from '../../types/erp.ts';
import { ConfirmDialog, Modal, SectionHeader, StatusLabel } from '../ui/Primitives.tsx';

export function FinanceModule({
  user,
  financeData,
  structure,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  financeData: {
    structures: Array<{ id: number; courseName: string; semesterNumber: number; tuitionFee: number; labFee: number; libraryFee: number; examFee: number; totalAmount: number; dueDate: string }>;
    invoices: Array<{ id: number; invoiceNumber: string; studentCode: string; studentName: string; departmentCode: string; totalAmount: number; paidAmount: number; balanceAmount: number; status: string; dueDate: string }>;
    payments: Array<{ id: number; receiptNumber: string; studentCode: string; studentName: string; amount: number; paymentMethod: string; transactionRef: string; verificationStatus: string; paidAt: string }>;
  };
  structure: StructureCatalog | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [payOpen, setPayOpen] = useState(false);
  const [structOpen, setStructOpen] = useState(false);
  const [receiptView, setReceiptView] = useState<typeof financeData.payments[0] | null>(null);
  const [payForm, setPayForm] = useState({
    invoiceId: financeData.invoices.find((i) => i.balanceAmount > 0)?.id || 1,
    amount: 10000,
    paymentMethod: 'UPI',
    transactionRef: `TXN-${Date.now()}`,
  });
  const [structForm, setStructForm] = useState({
    courseId: structure?.courses[0]?.id || 1,
    semesterNumber: 5,
    academicYearId: structure?.academicYears[0]?.id || 1,
    tuitionFee: 75000,
    labFee: 8000,
    libraryFee: 3000,
    examFee: 4000,
    miscFee: 2000,
    dueDate: '2026-12-31',
  });

  const canManage = user.role === 'SUPER_ADMIN' || user.role === 'ACCOUNTANT';

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: Number(payForm.invoiceId),
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          transactionRef: payForm.transactionRef,
        }),
      });
      notify('success', 'Payment verified and official receipt issued.');
      setPayOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Payment failed');
    }
  };

  const handleCreateStructure = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/finance/structures', {
        method: 'POST',
        body: JSON.stringify({
          ...structForm,
          courseId: Number(structForm.courseId),
          semesterNumber: Number(structForm.semesterNumber),
          academicYearId: Number(structForm.academicYearId),
          tuitionFee: Number(structForm.tuitionFee),
          labFee: Number(structForm.labFee),
          libraryFee: Number(structForm.libraryFee),
          examFee: Number(structForm.examFee),
          miscFee: Number(structForm.miscFee),
        }),
      });
      notify('success', 'Fee structure saved.');
      setStructOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save fee structure');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Fees, Invoices & Financial Ledger"
        subtitle="Semester fee structures, HMAC-verified payment reconciliation, and downloadable receipts."
        action={
          <div className="flex items-center gap-2">
            {user.role !== 'STUDENT' && (
              <button type="button" onClick={() => downloadCsvExport('finance')} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 whitespace-nowrap">
                <Download className="w-3.5 h-3.5" /> CSV
              </button>
            )}
            {canManage && (
              <>
                <button type="button" onClick={() => setStructOpen(true)} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 whitespace-nowrap">
                  New Fee Structure
                </button>
                <button type="button" onClick={() => setPayOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
                  Record Payment
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Student Fee Invoices</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Invoice</th>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium text-right">Total (INR)</th>
              <th className="py-2.5 px-4 font-medium text-right">Paid</th>
              <th className="py-2.5 px-4 font-medium text-right">Balance</th>
              <th className="py-2.5 px-4 font-medium">Due Date</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {financeData.invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="py-2.5 px-4 font-mono text-xs">{inv.invoiceNumber}</td>
                <td className="py-2.5 px-4 text-xs font-medium">{inv.studentCode} · {inv.studentName}</td>
                <td className="py-2.5 px-4 text-right font-mono">{inv.totalAmount.toLocaleString()}</td>
                <td className="py-2.5 px-4 text-right font-mono text-emerald-600">{inv.paidAmount.toLocaleString()}</td>
                <td className="py-2.5 px-4 text-right font-mono font-semibold">{inv.balanceAmount.toLocaleString()}</td>
                <td className="py-2.5 px-4 font-mono text-xs">{inv.dueDate}</td>
                <td className="py-2.5 px-4"><StatusLabel status={inv.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Verified Payment Receipts</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Receipt</th>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium">Method & Ref</th>
              <th className="py-2.5 px-4 font-medium text-right">Amount</th>
              <th className="py-2.5 px-4 font-medium">Verification</th>
              <th className="py-2.5 px-4 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {financeData.payments.map((p) => (
              <tr key={p.id}>
                <td className="py-2.5 px-4 font-mono text-xs">{p.receiptNumber}</td>
                <td className="py-2.5 px-4 text-xs font-medium">{p.studentName}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500">{p.paymentMethod} · {p.transactionRef}</td>
                <td className="py-2.5 px-4 text-right font-mono font-semibold">INR {p.amount.toLocaleString()}</td>
                <td className="py-2.5 px-4"><StatusLabel status={p.verificationStatus} /></td>
                <td className="py-2.5 px-4 text-right">
                  <button type="button" onClick={() => setReceiptView(p)} className="text-xs text-indigo-600 hover:underline">
                    View Receipt
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={payOpen} title="Record Verified Fee Payment" onClose={() => setPayOpen(false)}>
        <form onSubmit={handleRecordPayment} className="space-y-3 text-sm">
          <div>
            <label className="block text-xs font-medium mb-1">Target Invoice</label>
            <select value={payForm.invoiceId} onChange={(e) => setPayForm({ ...payForm, invoiceId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {financeData.invoices.filter((i) => i.balanceAmount > 0).map((i) => (
                <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.studentName} (Due: INR {i.balanceAmount.toLocaleString()})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Amount (INR)</label>
              <input type="number" min={1} required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Method</label>
              <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="UPI">UPI</option>
                <option value="CARD">CARD</option>
                <option value="BANK_TRANSFER">BANK TRANSFER</option>
                <option value="CASH">CASH</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Unique Transaction Reference</label>
            <input required value={payForm.transactionRef} onChange={(e) => setPayForm({ ...payForm, transactionRef: e.target.value })} className="w-full px-3 py-2 font-mono text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Verify & Issue Receipt</button>
          </div>
        </form>
      </Modal>

      <Modal open={structOpen} title="Create Semester Fee Structure" onClose={() => setStructOpen(false)}>
        <form onSubmit={handleCreateStructure} className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <select value={structForm.courseId} onChange={(e) => setStructForm({ ...structForm, courseId: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              {structure?.courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input type="number" min={1} max={10} value={structForm.semesterNumber} onChange={(e) => setStructForm({ ...structForm, semesterNumber: Number(e.target.value) })} placeholder="Semester #" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input type="number" value={structForm.tuitionFee} onChange={(e) => setStructForm({ ...structForm, tuitionFee: Number(e.target.value) })} placeholder="Tuition Fee" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="number" value={structForm.labFee} onChange={(e) => setStructForm({ ...structForm, labFee: Number(e.target.value) })} placeholder="Lab Fee" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <input type="date" value={structForm.dueDate} onChange={(e) => setStructForm({ ...structForm, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStructOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Save Structure</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(receiptView)} title="Official Fee Payment Receipt" onClose={() => setReceiptView(null)}>
        {receiptView && (
          <div className="space-y-4 text-sm">
            <div className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-1.5">
              <div className="text-xs text-slate-500">Aurora Institute of Technology · Finance Office</div>
              <div className="font-mono font-semibold text-base">{receiptView.receiptNumber}</div>
              <div className="text-xs">Student: {receiptView.studentName} ({receiptView.studentCode})</div>
              <div className="text-xs">Method: {receiptView.paymentMethod} · Ref: {receiptView.transactionRef}</div>
              <div className="text-lg font-mono font-bold text-emerald-600 pt-2">
                INR {receiptView.amount.toLocaleString()}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white">
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function LibraryModule({
  user,
  students,
  libraryData,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  students: StudentRecord[];
  libraryData: {
    books: Array<{ id: number; isbn: string; title: string; author: string; category: string; shelfLocation: string; totalCopies: number; availableCopies: number }>;
    transactions: Array<{ id: number; bookTitle: string; isbn: string; studentCode: string; studentName: string; issueDate: string; dueDate: string; returnDate: string | null; status: string; fineAmount: number }>;
  };
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [bookOpen, setBookOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [bookForm, setBookForm] = useState({
    isbn: '', title: '', author: '', publisher: '', category: 'Computer Science', shelfLocation: 'A-10', totalCopies: 5,
  });
  const [issueForm, setIssueForm] = useState({
    bookId: libraryData.books.find((b) => b.availableCopies > 0)?.id || 1,
    studentId: students[0]?.id || 1,
    dueDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
  });

  const canManage = user.role === 'SUPER_ADMIN' || user.role === 'LIBRARY_ADMIN';

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/library/books', {
        method: 'POST',
        body: JSON.stringify({ ...bookForm, totalCopies: Number(bookForm.totalCopies) }),
      });
      notify('success', 'Book added to library catalog.');
      setBookOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to add book');
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/library/issue', {
        method: 'POST',
        body: JSON.stringify({
          bookId: Number(issueForm.bookId),
          studentId: Number(issueForm.studentId),
          dueDate: issueForm.dueDate,
        }),
      });
      notify('success', 'Book issued to student.');
      setIssueOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Issue failed');
    }
  };

  const handleReturn = async (txId: number) => {
    try {
      const res = await apiRequest<{ transaction: { fineAmount: number } }>(`/api/library/return/${txId}`, {
        method: 'POST',
        body: JSON.stringify({ finePaid: true }),
      });
      notify(
        'success',
        res.transaction.fineAmount > 0
          ? `Book returned. Overdue fine: INR ${res.transaction.fineAmount}.`
          : 'Book returned on time.',
      );
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Return failed');
    }
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Library Inventory & Circulation"
        subtitle="ISBN catalog, real-time copy availability, issue/return desk, and overdue fine tracking."
        action={
          canManage ? (
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setBookOpen(true)} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 whitespace-nowrap">
                Add Book
              </button>
              <button type="button" onClick={() => setIssueOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
                <BookOpen className="w-3.5 h-3.5" /> Issue Book
              </button>
            </div>
          ) : undefined
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Book Catalog</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">ISBN</th>
              <th className="py-2.5 px-4 font-medium">Title & Author</th>
              <th className="py-2.5 px-4 font-medium">Category</th>
              <th className="py-2.5 px-4 font-medium">Shelf</th>
              <th className="py-2.5 px-4 font-medium text-right">Available / Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {libraryData.books.map((b) => (
              <tr key={b.id}>
                <td className="py-2.5 px-4 font-mono text-xs">{b.isbn}</td>
                <td className="py-2.5 px-4">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{b.title}</div>
                  <div className="text-xs text-slate-500">{b.author}</div>
                </td>
                <td className="py-2.5 px-4 text-xs">{b.category}</td>
                <td className="py-2.5 px-4 font-mono text-xs">{b.shelfLocation}</td>
                <td className="py-2.5 px-4 text-right font-mono">{b.availableCopies} / {b.totalCopies}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Borrowing History & Active Loans</div>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Book</th>
              <th className="py-2.5 px-4 font-medium">Student</th>
              <th className="py-2.5 px-4 font-medium">Issued / Due</th>
              <th className="py-2.5 px-4 font-medium text-right">Fine (INR)</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              {canManage && <th className="py-2.5 px-4 font-medium text-right">Action</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {libraryData.transactions.map((t) => (
              <tr key={t.id}>
                <td className="py-2.5 px-4 text-xs font-medium">{t.bookTitle}</td>
                <td className="py-2.5 px-4 text-xs">{t.studentCode} · {t.studentName}</td>
                <td className="py-2.5 px-4 font-mono text-xs">{t.issueDate} → {t.dueDate}</td>
                <td className="py-2.5 px-4 text-right font-mono">{t.fineAmount}</td>
                <td className="py-2.5 px-4"><StatusLabel status={t.status} /></td>
                {canManage && (
                  <td className="py-2.5 px-4 text-right">
                    {t.status !== 'RETURNED' && (
                      <button type="button" onClick={() => handleReturn(t.id)} className="text-xs text-indigo-600 hover:underline">
                        Process Return
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={bookOpen} title="Add Book to Catalog" onClose={() => setBookOpen(false)}>
        <form onSubmit={handleAddBook} className="space-y-3 text-sm">
          <input required placeholder="ISBN" value={bookForm.isbn} onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input required placeholder="Book Title" value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Author" value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Publisher" value={bookForm.publisher} onChange={(e) => setBookForm({ ...bookForm, publisher: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <input required placeholder="Category" value={bookForm.category} onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="Shelf" value={bookForm.shelfLocation} onChange={(e) => setBookForm({ ...bookForm, shelfLocation: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="number" min={1} required value={bookForm.totalCopies} onChange={(e) => setBookForm({ ...bookForm, totalCopies: Number(e.target.value) })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBookOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Add Book</button>
          </div>
        </form>
      </Modal>

      <Modal open={issueOpen} title="Issue Book to Student" onClose={() => setIssueOpen(false)}>
        <form onSubmit={handleIssue} className="space-y-3 text-sm">
          <select value={issueForm.bookId} onChange={(e) => setIssueForm({ ...issueForm, bookId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            {libraryData.books.filter((b) => b.availableCopies > 0).map((b) => (
              <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} avail.)</option>
            ))}
          </select>
          <select value={issueForm.studentId} onChange={(e) => setIssueForm({ ...issueForm, studentId: Number(e.target.value) })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            {students.map((s) => <option key={s.id} value={s.id}>{s.studentCode} — {s.name}</option>)}
          </select>
          <input type="date" required value={issueForm.dueDate} onChange={(e) => setIssueForm({ ...issueForm, dueDate: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setIssueOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Confirm Issue</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DocumentsModule({
  user,
  docs,
  onRefresh,
  notify,
}: {
  user: AuthUser;
  docs: Array<{ id: number; ownerName: string; title: string; docType: string; originalFilename: string; sizeBytes: number; verificationStatus: string }>;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState('CERTIFICATE');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const canVerify = ['SUPER_ADMIN', 'PRINCIPAL', 'HOD'].includes(user.role);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    try {
      const buf = await selectedFile.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      const contentBase64 = btoa(binary);

      await apiRequest('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          title,
          docType,
          filename: selectedFile.name,
          mimeType: selectedFile.type || 'application/pdf',
          contentBase64,
        }),
      });
      notify('success', 'Document uploaded securely.');
      setUploadOpen(false);
      setTitle('');
      setSelectedFile(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const handleVerify = async (id: number, status: 'VERIFIED' | 'REJECTED') => {
    try {
      await apiRequest(`/api/documents/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify('success', `Document ${status.toLowerCase()}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Verification failed');
    }
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Document Vault & Verification"
        subtitle="Validated PDF/Image/CSV document uploads stored outside public directories."
        action={
          <button type="button" onClick={() => setUploadOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" /> Upload Document
          </button>
        }
      />

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2.5 px-4 font-medium">Title</th>
              <th className="py-2.5 px-4 font-medium">Owner</th>
              <th className="py-2.5 px-4 font-medium">Type & File</th>
              <th className="py-2.5 px-4 font-medium">Status</th>
              <th className="py-2.5 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {docs.map((d) => (
              <tr key={d.id}>
                <td className="py-2.5 px-4 font-medium">{d.title}</td>
                <td className="py-2.5 px-4 text-xs text-slate-500">{d.ownerName}</td>
                <td className="py-2.5 px-4 text-xs">{d.docType} · {d.originalFilename}</td>
                <td className="py-2.5 px-4"><StatusLabel status={d.verificationStatus} /></td>
                <td className="py-2.5 px-4 text-right space-x-2">
                  <a href={`/api/documents/${d.id}/download`} className="text-xs text-indigo-600 hover:underline">
                    Download
                  </a>
                  {canVerify && d.verificationStatus === 'PENDING' && (
                    <>
                      <button type="button" onClick={() => handleVerify(d.id, 'VERIFIED')} className="text-xs text-emerald-600 hover:underline">Verify</button>
                      <button type="button" onClick={() => handleVerify(d.id, 'REJECTED')} className="text-xs text-rose-600 hover:underline">Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={uploadOpen} title="Upload Verified Document (Max 5MB)" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleUpload} className="space-y-3 text-sm">
          <input required placeholder="Document Title" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
            <option value="CERTIFICATE">CERTIFICATE</option>
            <option value="TRANSCRIPT">TRANSCRIPT</option>
            <option value="ID_CARD">ID CARD</option>
            <option value="SYLLABUS">SYLLABUS</option>
            <option value="OTHER">OTHER</option>
          </select>
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.csv" required onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} className="w-full text-xs" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUploadOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Upload</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminAndWorkflowsModule({
  mode,
  user,
  usersList,
  approvals,
  auditLogs,
  notificationsList,
  structure,
  onRefresh,
  notify,
}: {
  mode: 'users' | 'approvals' | 'audit' | 'notifications' | 'security';
  user: AuthUser;
  usersList: Array<{ id: number; email: string; name: string; role: string; departmentId: number | null; isActive: boolean; mfaEnabled: boolean }>;
  approvals: Array<{ id: number; requestType: string; title: string; description: string; status: string; requesterName: string }>;
  auditLogs: Array<{ id: number; actorEmail: string | null; actorRole: string | null; action: string; resourceType: string; details: string | null; status: string; createdAt: string }>;
  notificationsList: Array<{ id: number; title: string; message: string; category: string; isRead: boolean; createdAt: string }>;
  structure: StructureCatalog | null;
  onRefresh: () => Promise<void>;
  notify: (type: 'success' | 'error' | 'info', message: string) => void;
}) {
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [userForm, setUserForm] = useState({ email: '', name: '', role: 'FACULTY', departmentId: '', password: '' });
  const [toggleTarget, setToggleTarget] = useState<{ id: number; isActive: boolean; name: string } | null>(null);

  const [annOpen, setAnnOpen] = useState(false);
  const [annForm, setAnnForm] = useState({ title: '', message: '', targetRole: 'ALL', category: 'ANNOUNCEMENT' });

  const [mfaSecret, setMfaSecret] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          ...userForm,
          departmentId: userForm.departmentId ? Number(userForm.departmentId) : null,
        }),
      });
      notify('success', 'User account created.');
      setNewUserOpen(false);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to create user');
    }
  };

  const handleToggleUser = async () => {
    if (!toggleTarget) return;
    try {
      await apiRequest(`/api/admin/users/${toggleTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !toggleTarget.isActive }),
      });
      notify('success', `Account ${toggleTarget.isActive ? 'deactivated' : 'activated'}.`);
      setToggleTarget(null);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update account');
    }
  };

  const handleApproval = async (id: number, status: 'HOD_APPROVED' | 'APPROVED' | 'REJECTED') => {
    try {
      await apiRequest(`/api/admin/approvals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notify('success', `Approval updated to ${status}.`);
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Approval action failed');
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/notifications', { method: 'POST', body: JSON.stringify(annForm) });
      notify('success', 'Announcement broadcast.');
      setAnnOpen(false);
      setAnnForm({ title: '', message: '', targetRole: 'ALL', category: 'ANNOUNCEMENT' });
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Broadcast failed');
    }
  };

  const handleSetupMfa = async () => {
    try {
      const res = await apiRequest<{ secret: string }>('/api/auth/mfa/setup', { method: 'POST' });
      setMfaSecret(res.secret);
      notify('info', 'Enter the 6-digit code from your authenticator app to confirm 2FA.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'MFA setup failed');
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/mfa/verify', { method: 'POST', body: JSON.stringify({ code: mfaCode }) });
      notify('success', 'Two-factor authentication enabled on your account.');
      setMfaSecret('');
      setMfaCode('');
      await onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Invalid 2FA code');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/auth/change-password', { method: 'POST', body: JSON.stringify(pwForm) });
      notify('success', 'Password updated successfully.');
      setPwForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Password change failed');
    }
  };

  if (mode === 'users') {
    return (
      <div className="space-y-5">
        <SectionHeader
          title="User Accounts & Role Governance"
          subtitle="Manage institutional accounts, role assignments, 2FA status, and account activation."
          action={
            <div className="flex items-center gap-2">
              <a href="/api/admin/backup-export" className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900">
                Backup Snapshot JSON
              </a>
              <button type="button" onClick={() => setNewUserOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                <Plus className="w-3.5 h-3.5" /> Create User
              </button>
            </div>
          }
        />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">User</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
                <th className="py-2.5 px-4 font-medium">2FA</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {usersList.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-4">
                    <div className="font-medium">{u.name}</div>
                    <div className="text-xs font-mono text-slate-500">{u.email}</div>
                  </td>
                  <td className="py-2.5 px-4 text-xs font-medium">{u.role.replace(/_/g, ' ')}</td>
                  <td className="py-2.5 px-4 text-xs">{u.mfaEnabled ? 'Enabled' : 'Off'}</td>
                  <td className="py-2.5 px-4"><StatusLabel status={u.isActive ? 'ACTIVE' : 'SUSPENDED'} /></td>
                  <td className="py-2.5 px-4 text-right">
                    {u.id !== user.id && (
                      <button type="button" onClick={() => setToggleTarget({ id: u.id, isActive: u.isActive, name: u.name })} className="text-xs text-indigo-600 hover:underline">
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Modal open={newUserOpen} title="Provision New User" onClose={() => setNewUserOpen(false)}>
          <form onSubmit={handleCreateUser} className="space-y-3 text-sm">
            <input required placeholder="Full Name" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="email" required placeholder="Institutional Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input type="password" required minLength={8} placeholder="Temporary Password" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-3">
              <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                {['SUPER_ADMIN', 'PRINCIPAL', 'HOD', 'FACULTY', 'STUDENT', 'LIBRARY_ADMIN', 'ACCOUNTANT'].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={userForm.departmentId} onChange={(e) => setUserForm({ ...userForm, departmentId: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="">Institution-Wide</option>
                {structure?.departments.map((d) => <option key={d.id} value={d.id}>{d.code}</option>)}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setNewUserOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Create User</button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(toggleTarget)}
          title="Confirm Account Status Change"
          message={`Are you sure you want to ${toggleTarget?.isActive ? 'deactivate' : 'activate'} ${toggleTarget?.name}?`}
          onConfirm={handleToggleUser}
          onCancel={() => setToggleTarget(null)}
        />
      </div>
    );
  }

  if (mode === 'approvals') {
    return (
      <div className="space-y-5">
        <SectionHeader title="Academic & Institutional Approvals" subtitle="Review curriculum updates, result publications, and departmental requests." />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {approvals.map((a) => (
            <div key={a.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">{a.requestType.replace(/_/g, ' ')} · Requested by {a.requesterName}</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{a.title}</div>
                <div className="text-xs text-slate-600 dark:text-slate-400 mt-1">{a.description}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusLabel status={a.status} />
                {user.role === 'HOD' && a.status === 'PENDING' && (
                  <button type="button" onClick={() => handleApproval(a.id, 'HOD_APPROVED')} className="px-3 py-1.5 text-xs rounded-lg bg-indigo-600 text-white">HOD Approve</button>
                )}
                {(user.role === 'PRINCIPAL' || user.role === 'SUPER_ADMIN') && a.status !== 'APPROVED' && a.status !== 'REJECTED' && (
                  <>
                    <button type="button" onClick={() => handleApproval(a.id, 'APPROVED')} className="p-1.5 rounded-lg bg-emerald-600 text-white" aria-label="Approve">
                      <Check className="w-4 h-4" />
                    </button>
                    <button type="button" onClick={() => handleApproval(a.id, 'REJECTED')} className="p-1.5 rounded-lg bg-rose-600 text-white" aria-label="Reject">
                      <X className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'audit') {
    return (
      <div className="space-y-5">
        <SectionHeader title="Security & System Audit Trail" subtitle="Immutable server-recorded trail of authentication, RBAC denials, and administrative mutations." />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Action & Resource</th>
                <th className="py-2.5 px-4 font-medium">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-xs">{l.actorEmail || 'system'} ({l.actorRole || 'ANON'})</td>
                  <td className="py-2.5 px-4 text-xs font-medium">{l.action} · {l.resourceType}</td>
                  <td className="py-2.5 px-4"><StatusLabel status={l.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (mode === 'notifications') {
    const canSend = user.role !== 'STUDENT';
    return (
      <div className="space-y-5">
        <SectionHeader
          title="Notifications & Campus Announcements"
          subtitle="Role-targeted alerts, attendance notices, examination updates, and fee reminders."
          action={
            canSend ? (
              <button type="button" onClick={() => setAnnOpen(true)} className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
                Publish Announcement
              </button>
            ) : undefined
          }
        />
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
          {notificationsList.map((n) => (
            <div key={n.id} className="p-4 flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">{n.category}</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{n.title}</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={async () => {
                    await apiRequest(`/api/notifications/${n.id}/read`, { method: 'PATCH' });
                    await onRefresh();
                  }}
                  className="text-xs text-slate-500 hover:text-indigo-600 whitespace-nowrap"
                >
                  Mark read
                </button>
              )}
            </div>
          ))}
        </div>

        <Modal open={annOpen} title="Broadcast Announcement" onClose={() => setAnnOpen(false)}>
          <form onSubmit={handlePublishAnnouncement} className="space-y-3 text-sm">
            <input required placeholder="Headline" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <textarea required rows={3} placeholder="Announcement message..." value={annForm.message} onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid grid-cols-2 gap-3">
              <select value={annForm.targetRole} onChange={(e) => setAnnForm({ ...annForm, targetRole: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="ALL">All Campus Roles</option>
                <option value="STUDENT">Students Only</option>
                <option value="FACULTY">Faculty Only</option>
                <option value="HOD">HODs Only</option>
              </select>
              <select value={annForm.category} onChange={(e) => setAnnForm({ ...annForm, category: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="ANNOUNCEMENT">ANNOUNCEMENT</option>
                <option value="EXAM">EXAM</option>
                <option value="ATTENDANCE">ATTENDANCE</option>
                <option value="FEE">FEE</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAnnOpen(false)} className="px-4 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 text-xs rounded-lg bg-indigo-600 text-white">Broadcast</button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // security & profile
  return (
    <div className="space-y-6">
      <SectionHeader title="Account Security & 2FA Settings" subtitle="Update your password and configure TOTP multi-factor authentication." />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handlePasswordChange} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold">Change Password</h3>
          <input type="password" required placeholder="Current Password" value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <input type="password" required minLength={8} placeholder="New Password (min 8 chars)" value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
            Update Password
          </button>
        </form>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold flex items-center gap-2"><Shield className="w-4 h-4 text-indigo-600" /> Two-Factor Authentication (TOTP)</h3>
            <StatusLabel status={user.mfaEnabled ? 'VERIFIED' : 'PENDING'} />
          </div>
          {!mfaSecret ? (
            <button type="button" onClick={handleSetupMfa} className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800">
              {user.mfaEnabled ? 'Rotate 2FA Secret' : 'Enable TOTP 2FA'}
            </button>
          ) : (
            <form onSubmit={handleVerifyMfa} className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs break-all">
                Secret Key: {mfaSecret}
              </div>
              <input required maxLength={6} placeholder="Enter 6-digit code from Authenticator" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 text-white">Verify & Activate</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
