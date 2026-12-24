import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Check,
  Download,
  FileText,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import { getBlueprintForSections, OFFICIAL_BLUEPRINT } from '../shared/blueprint.ts';
import type {
  ExtractedQuestionItem,
  MockTestItem,
  PYQDocumentItem,
  SubjectSummary,
  SyllabusItem,
  UnitItem,
} from '../types/models.ts';

type AdminTab = 'reports' | 'subjects' | 'pyq' | 'bank' | 'tests' | 'students';

interface AdminReports {
  kpis: {
    totalStudents: number;
    activeStudents: number;
    totalExams: number;
    averagePerformance: number;
    questionBankCount: number;
  };
  subjectStats: Array<{
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    attempts: number;
    averagePercentage: number;
  }>;
  recentActivity: Array<{
    resultId: number;
    sessionId: number;
    studentName: string;
    subjectName: string;
    testTitle: string;
    obtainedMarks: string;
    maxMarks: number;
    percentage: string;
    createdAt: string;
  }>;
}

interface StudentRow {
  id: number;
  fullName: string;
  email: string;
  username: string;
  isActive: boolean;
  examCount: number;
  averagePercentage: number;
  createdAt: string;
}

interface QuestionBankRow {
  id: number;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  prompt: string;
  marks: number;
  questionType: 'MCQ' | 'DESCRIPTIVE';
  options: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
  difficulty: string;
}

export function AdminDashboard() {
  const { pushToast } = useAuth();
  const [tab, setTab] = useState<AdminTab>('reports');

  // Shared subjects
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);

  // Reports
  const [reports, setReports] = useState<AdminReports | null>(null);

  // Subject detail / creation
  const [newSubjName, setNewSubjName] = useState('');
  const [newSubjCode, setNewSubjCode] = useState('');
  const [newSubjDesc, setNewSubjDesc] = useState('');
  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [unitList, setUnitList] = useState<UnitItem[]>([]);
  const [syllabusList, setSyllabusList] = useState<SyllabusItem[]>([]);
  const [unitNum, setUnitNum] = useState(1);
  const [unitTitle, setUnitTitle] = useState('');
  const [unitDesc, setUnitDesc] = useState('');
  const [sylTitle, setSylTitle] = useState('');
  const [sylContent, setSylContent] = useState('');
  const [sylTopics, setSylTopics] = useState('');

  // PYQ Management
  const [pyqDocs, setPyqDocs] = useState<PYQDocumentItem[]>([]);
  const [pyqSubjectId, setPyqSubjectId] = useState<number | ''>('');
  const [pyqYear, setPyqYear] = useState('2025-26');
  const [pyqFiles, setPyqFiles] = useState<FileList | null>(null);
  const [uploadingPyq, setUploadingPyq] = useState(false);
  const [analyzingId, setAnalyzingId] = useState<number | null>(null);
  const [activePyq, setActivePyq] = useState<PYQDocumentItem | null>(null);
  const [extracted, setExtracted] = useState<ExtractedQuestionItem[]>([]);

  // Question Bank
  const [bankRows, setBankRows] = useState<QuestionBankRow[]>([]);
  const [bankSearch, setBankSearch] = useState('');
  const [bankSubjectFilter, setBankSubjectFilter] = useState<string>('');
  const [bankMarksFilter, setBankMarksFilter] = useState<string>('');
  const [qPrompt, setQPrompt] = useState('');
  const [qSubjectId, setQSubjectId] = useState<number | ''>('');
  const [qMarks, setQMarks] = useState<1 | 2 | 3 | 5>(1);
  const [qAnswer, setQAnswer] = useState('');
  const [qTopic, setQTopic] = useState('');
  const [qOptions, setQOptions] = useState('');

  // Mock Tests
  const [mockTests, setMockTests] = useState<MockTestItem[]>([]);
  const [genSubjId, setGenSubjId] = useState<number | ''>('');
  const [genSections, setGenSections] = useState<number[]>([1, 2, 3, 5]);
  const [genTitle, setGenTitle] = useState('');
  const [genLoading, setGenLoading] = useState(false);

  // Students
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [studentQuery, setStudentQuery] = useState('');
  const [selectedStudent, setSelectedStudent] = useState<{
    student: StudentRow;
    history: Array<{
      resultId: number;
      testTitle: string;
      subjectName: string;
      obtainedMarks: string;
      maxMarks: number;
      percentage: string;
      createdAt: string;
    }>;
  } | null>(null);

  const loadSubjects = useCallback(async () => {
    const res = await apiRequest<{ subjects: SubjectSummary[] }>('/api/subjects');
    setSubjects(res.subjects ?? []);
    if (res.subjects.length > 0) {
      setPyqSubjectId((p) => p || res.subjects[0].id);
      setQSubjectId((p) => p || res.subjects[0].id);
      setGenSubjId((p) => p || res.subjects[0].id);
    }
  }, []);

  const loadReports = useCallback(async () => {
    const res = await apiRequest<AdminReports>('/api/admin/reports');
    setReports(res);
  }, []);

  const loadPyq = useCallback(async () => {
    const res = await apiRequest<{ documents: PYQDocumentItem[] }>('/api/pyq');
    setPyqDocs(res.documents ?? []);
  }, []);

  const loadBank = useCallback(async () => {
    const params = new URLSearchParams();
    if (bankSearch.trim()) params.set('q', bankSearch.trim());
    if (bankSubjectFilter) params.set('subjectId', bankSubjectFilter);
    if (bankMarksFilter) params.set('marks', bankMarksFilter);
    const res = await apiRequest<{ questions: QuestionBankRow[] }>(
      `/api/admin/question-bank?${params.toString()}`,
    );
    setBankRows(res.questions ?? []);
  }, [bankSearch, bankSubjectFilter, bankMarksFilter]);

  const loadTests = useCallback(async () => {
    const res = await apiRequest<{ tests: MockTestItem[] }>('/api/exams/tests');
    setMockTests(res.tests ?? []);
  }, []);

  const loadStudents = useCallback(async () => {
    const q = studentQuery.trim() ? `?q=${encodeURIComponent(studentQuery.trim())}` : '';
    const res = await apiRequest<{ students: StudentRow[] }>(`/api/admin/students${q}`);
    setStudents(res.students ?? []);
  }, [studentQuery]);

  useEffect(() => {
    void loadSubjects();
  }, [loadSubjects]);

  useEffect(() => {
    if (tab === 'reports') void loadReports();
    if (tab === 'pyq') void loadPyq();
    if (tab === 'bank') void loadBank();
    if (tab === 'tests') void loadTests();
    if (tab === 'students') void loadStudents();
  }, [tab, loadReports, loadPyq, loadBank, loadTests, loadStudents]);

  async function inspectSubject(id: number) {
    setEditingSubjectId(id);
    const res = await apiRequest<{ units: UnitItem[]; syllabus: SyllabusItem[] }>(`/api/subjects/${id}`);
    setUnitList(res.units ?? []);
    setSyllabusList(res.syllabus ?? []);
    setUnitNum((res.units?.length ?? 0) + 1);
  }

  async function handleCreateSubject(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: newSubjName, code: newSubjCode, description: newSubjDesc, isEnabled: true }),
      });
      setNewSubjName('');
      setNewSubjCode('');
      setNewSubjDesc('');
      await loadSubjects();
      pushToast('success', 'Subject created.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not create subject.');
    }
  }

  async function toggleSubjectEnabled(s: SubjectSummary) {
    try {
      await apiRequest(`/api/subjects/${s.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isEnabled: !s.isEnabled }),
      });
      await loadSubjects();
      pushToast('success', `${s.code} ${s.isEnabled ? 'disabled' : 'enabled'}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function deleteSubjectSafe(id: number) {
    try {
      await apiRequest(`/api/subjects/${id}`, { method: 'DELETE' });
      if (editingSubjectId === id) setEditingSubjectId(null);
      await loadSubjects();
      pushToast('success', 'Subject deleted.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Cannot delete subject.');
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSubjectId) return;
    try {
      await apiRequest(`/api/subjects/${editingSubjectId}/units`, {
        method: 'POST',
        body: JSON.stringify({ unitNumber: unitNum, title: unitTitle, description: unitDesc }),
      });
      setUnitTitle('');
      setUnitDesc('');
      await inspectSubject(editingSubjectId);
      await loadSubjects();
      pushToast('success', 'Unit added.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not add unit.');
    }
  }

  async function handleAddSyllabus(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSubjectId) return;
    try {
      await apiRequest(`/api/subjects/${editingSubjectId}/syllabus`, {
        method: 'POST',
        body: JSON.stringify({
          title: sylTitle,
          content: sylContent,
          keyTopics: sylTopics.split(',').map((t) => t.trim()).filter(Boolean),
        }),
      });
      setSylTitle('');
      setSylContent('');
      setSylTopics('');
      await inspectSubject(editingSubjectId);
      pushToast('success', 'Syllabus entry added.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not add syllabus.');
    }
  }

  async function handleUploadPyq(e: React.FormEvent) {
    e.preventDefault();
    if (!pyqSubjectId || !pyqFiles || pyqFiles.length === 0) {
      pushToast('error', 'Choose a subject and at least one PDF file.');
      return;
    }
    setUploadingPyq(true);
    try {
      for (const file of Array.from(pyqFiles)) {
        if (file.size > 4 * 1024 * 1024) {
          throw new Error(`${file.name} is larger than 4 MB. Please upload smaller PDFs.`);
        }
        const formData = new FormData();
        formData.append('subjectId', String(pyqSubjectId));
        formData.append('academicYear', pyqYear);
        formData.append('files', file);
        await apiRequest('/api/pyq/upload', { method: 'POST', body: formData });
      }
      setPyqFiles(null);
      await loadPyq();
      pushToast('success', 'PYQ PDF uploaded.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingPyq(false);
    }
  }

  async function handleAnalyzePyq(doc: PYQDocumentItem) {
    setAnalyzingId(doc.id);
    try {
      const res = await apiRequest<{ document: PYQDocumentItem; extractedCount: number }>(
        `/api/pyq/${doc.id}/analyze`,
        { method: 'POST' },
      );
      pushToast('success', `Extracted ${res.extractedCount} questions and generated analysis report.`);
      await loadPyq();
      setActivePyq(res.document);
      const qRes = await apiRequest<{ questions: ExtractedQuestionItem[] }>(`/api/pyq/${doc.id}/extracted`);
      setExtracted(qRes.questions ?? []);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Analysis failed.');
      await loadPyq();
    } finally {
      setAnalyzingId(null);
    }
  }

  async function openPyqReview(doc: PYQDocumentItem) {
    setActivePyq(doc);
    const res = await apiRequest<{ questions: ExtractedQuestionItem[] }>(`/api/pyq/${doc.id}/extracted`);
    setExtracted(res.questions ?? []);
  }

  async function reviewExtracted(qId: number, action: 'APPROVE' | 'REJECT') {
    try {
      await apiRequest(`/api/pyq/extracted/${qId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      setExtracted((prev) =>
        prev.map((q) =>
          q.id === qId ? { ...q, reviewStatus: action === 'APPROVE' ? 'APPROVED' : 'REJECTED' } : q,
        ),
      );
      pushToast('success', action === 'APPROVE' ? 'Approved and added to Question Bank.' : 'Question rejected.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Action failed.');
    }
  }

  async function handleAddBankQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!qSubjectId) return;
    try {
      await apiRequest('/api/admin/question-bank', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: Number(qSubjectId),
          prompt: qPrompt,
          marks: qMarks,
          questionType: qMarks === 1 ? 'MCQ' : 'DESCRIPTIVE',
          options:
            qMarks === 1
              ? qOptions.split('\n').map((o) => o.trim()).filter(Boolean)
              : [],
          correctAnswer: qAnswer,
          topic: qTopic || 'General',
        }),
      });
      setQPrompt('');
      setQAnswer('');
      setQTopic('');
      setQOptions('');
      await loadBank();
      pushToast('success', 'Question added to bank.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not add question.');
    }
  }

  async function handleAdminGenerateTest(e: React.FormEvent) {
    e.preventDefault();
    if (!genSubjId) return;
    setGenLoading(true);
    try {
      await apiRequest('/api/exams/generate', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: Number(genSubjId),
          selectedSections: genSections,
          title: genTitle.trim() || undefined,
          publishImmediately: false,
        }),
      });
      setGenTitle('');
      await loadTests();
      pushToast('success', 'Draft mock test generated for review.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenLoading(false);
    }
  }

  async function updateTestStatus(id: number, status: 'PUBLISHED' | 'REJECTED') {
    try {
      await apiRequest(`/api/admin/mock-tests/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadTests();
      pushToast('success', `Mock test marked ${status.toLowerCase()}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  }

  async function toggleStudentActive(s: StudentRow) {
    try {
      await apiRequest(`/api/admin/students/${s.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !s.isActive }),
      });
      await loadStudents();
      pushToast('success', `Account ${s.isActive ? 'deactivated' : 'activated'}.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not update student.');
    }
  }

  async function viewStudentProfile(id: number) {
    const res = await apiRequest<typeof selectedStudent>(`/api/admin/students/${id}`);
    setSelectedStudent(res);
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: 'reports', label: 'Reports' },
    { id: 'subjects', label: 'Subjects' },
    { id: 'pyq', label: 'PYQ Papers' },
    { id: 'bank', label: 'Question Bank' },
    { id: 'tests', label: 'Mock Tests' },
    { id: 'students', label: 'Students' },
  ];

  const genBp = getBlueprintForSections(genSections);

  return (
    <div className="space-y-6">
      {/* Segmented Admin Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0D131B] border border-[rgba(0,229,255,0.14)] rounded-lg">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#111820] text-[#00E5FF] border border-[#00E5FF]/30'
                  : 'text-[#94A3B8] hover:text-[#F4FAFC]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <a
          href="/api/download-zip"
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[rgba(0,229,255,0.28)] text-xs font-medium text-[#00E5FF] hover:bg-[#00E5FF]/10 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Project ZIP</span>
        </a>
      </div>

      {/* REPORTS TAB */}
      {tab === 'reports' && reports && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total students', value: reports.kpis.totalStudents },
              { label: 'Active students', value: reports.kpis.activeStudents },
              { label: 'Completed exams', value: reports.kpis.totalExams },
              { label: 'Average score', value: `${reports.kpis.averagePerformance}%` },
              { label: 'Question bank', value: reports.kpis.questionBankCount },
            ].map((k) => (
              <div key={k.label} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5">
                <p className="text-xs text-[#94A3B8] mb-1.5">{k.label}</p>
                <p className="font-mono tabular-nums text-2xl font-semibold text-[#F4FAFC]">{k.value}</p>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Subject performance</h3>
              {reports.subjectStats.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">Create subjects to view statistics.</p>
              ) : (
                <div className="h-[250px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={reports.subjectStats}>
                      <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="subjectCode" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} unit="%" />
                      <Tooltip contentStyle={{ backgroundColor: '#0D131B', border: '1px solid rgba(0,229,255,0.25)', borderRadius: '8px', fontSize: '12px' }} />
                      <Bar dataKey="averagePercentage" name="Avg %" fill="#00E5FF" radius={[4, 4, 0, 0]} maxBarSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Recent examination activity</h3>
              {reports.recentActivity.length === 0 ? (
                <p className="text-sm text-[#94A3B8]">No student examinations submitted yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                        <th className="pb-2 pr-3">Student</th>
                        <th className="pb-2 pr-3">Exam</th>
                        <th className="pb-2 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reports.recentActivity.map((a) => (
                        <tr key={a.resultId} className="border-b border-[rgba(0,229,255,0.08)] last:border-0">
                          <td className="py-2.5 pr-3 text-[#F4FAFC] font-medium">{a.studentName}</td>
                          <td className="py-2.5 pr-3 text-[#94A3B8]">{a.testTitle}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#00E5FF]">
                            {Number(a.obtainedMarks)}/{a.maxMarks} ({Number(a.percentage)}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBJECTS TAB */}
      {tab === 'subjects' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-5">
            <form onSubmit={handleCreateSubject} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5 space-y-3.5">
              <h3 className="font-display text-sm font-semibold text-[#F4FAFC]">Create subject</h3>
              <input
                type="text"
                required
                placeholder="Subject name (e.g. Data Structures)"
                value={newSubjName}
                onChange={(e) => setNewSubjName(e.target.value)}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
              />
              <input
                type="text"
                required
                placeholder="Subject code (e.g. CS201)"
                value={newSubjCode}
                onChange={(e) => setNewSubjCode(e.target.value)}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-sm font-mono text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
              />
              <textarea
                rows={2}
                placeholder="Short subject description"
                value={newSubjDesc}
                onChange={(e) => setNewSubjDesc(e.target.value)}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs hover:bg-[#67F5FF]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add subject</span>
              </button>
            </form>

            <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl divide-y divide-[rgba(0,229,255,0.1)]">
              {subjects.length === 0 ? (
                <p className="p-5 text-sm text-[#94A3B8]">No subjects created yet.</p>
              ) : (
                subjects.map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void inspectSubject(s.id)}
                      className="text-left min-w-0 flex-1"
                    >
                      <p className="font-mono text-xs text-[#00E5FF]">{s.code} · {s.isEnabled ? 'Enabled' : 'Disabled'}</p>
                      <p className="text-sm font-medium text-[#F4FAFC] truncate">{s.name}</p>
                      <p className="text-[11px] text-[#94A3B8]">{s.unitCount} units · {s.pyqCount} PYQs · {s.questionBankCount} bank Qs</p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void toggleSubjectEnabled(s)}
                        className="text-[11px] px-2.5 py-1 rounded border border-[rgba(0,229,255,0.2)] text-[#94A3B8] hover:text-[#F4FAFC]"
                      >
                        {s.isEnabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteSubjectSafe(s.id)}
                        className="p-1.5 text-[#94A3B8] hover:text-red-300"
                        title="Delete subject"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6 space-y-6">
            {!editingSubjectId ? (
              <p className="text-sm text-[#94A3B8]">Select a subject on the left to manage its units and syllabus.</p>
            ) : (
              <>
                <h3 className="font-display text-base font-semibold text-[#F4FAFC]">
                  Manage Units & Syllabus ({subjects.find((s) => s.id === editingSubjectId)?.code})
                </h3>

                <form onSubmit={handleAddUnit} className="grid sm:grid-cols-12 gap-3">
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={unitNum}
                    onChange={(e) => setUnitNum(Number(e.target.value) || 1)}
                    className="sm:col-span-2 bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs font-mono text-[#F4FAFC]"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Unit title"
                    value={unitTitle}
                    onChange={(e) => setUnitTitle(e.target.value)}
                    className="sm:col-span-5 bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
                  />
                  <input
                    type="text"
                    placeholder="Brief description"
                    value={unitDesc}
                    onChange={(e) => setUnitDesc(e.target.value)}
                    className="sm:col-span-3 bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
                  />
                  <button type="submit" className="sm:col-span-2 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs py-2">
                    Add unit
                  </button>
                </form>

                <div className="space-y-2">
                  {unitList.map((u) => (
                    <div key={u.id} className="flex items-center justify-between p-3 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.1)] text-xs">
                      <span className="text-[#F4FAFC]">Unit {u.unitNumber}: {u.title}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/subjects/units/${u.id}`, { method: 'DELETE' });
                          await inspectSubject(editingSubjectId);
                        }}
                        className="text-[#94A3B8] hover:text-red-300"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddSyllabus} className="space-y-3 pt-4 border-t border-[rgba(0,229,255,0.12)]">
                  <h4 className="text-xs font-semibold text-[#F4FAFC]">Add syllabus document</h4>
                  <input
                    type="text"
                    required
                    placeholder="Syllabus heading"
                    value={sylTitle}
                    onChange={(e) => setSylTitle(e.target.value)}
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
                  />
                  <textarea
                    rows={3}
                    required
                    placeholder="Detailed syllabus content..."
                    value={sylContent}
                    onChange={(e) => setSylContent(e.target.value)}
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
                  />
                  <input
                    type="text"
                    placeholder="Key topics (comma-separated)"
                    value={sylTopics}
                    onChange={(e) => setSylTopics(e.target.value)}
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
                  />
                  <button type="submit" className="px-4 py-2 rounded-lg border border-[#00E5FF]/35 text-[#00E5FF] text-xs font-medium hover:bg-[#00E5FF]/10">
                    Save syllabus
                  </button>
                </form>

                {syllabusList.length > 0 && (
                  <div className="space-y-2">
                    {syllabusList.map((sy) => (
                      <div key={sy.id} className="p-3 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.1)] text-xs flex justify-between gap-3">
                        <div>
                          <p className="font-medium text-[#F4FAFC]">{sy.title}</p>
                          <p className="text-[#94A3B8] line-clamp-2 mt-0.5">{sy.content}</p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiRequest(`/api/subjects/syllabus/${sy.id}`, { method: 'DELETE' });
                            await inspectSubject(editingSubjectId);
                          }}
                          className="text-[#94A3B8] hover:text-red-300 shrink-0"
                        >
                          Delete
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* PYQ PAPERS TAB */}
      {tab === 'pyq' && (
        <div className="space-y-6">
          <form onSubmit={handleUploadPyq} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5 grid sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-4">
              <label className="block text-xs text-[#94A3B8] mb-1">Subject</label>
              <select
                value={pyqSubjectId}
                onChange={(e) => setPyqSubjectId(Number(e.target.value))}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs text-[#94A3B8] mb-1">Academic year</label>
              <input
                type="text"
                required
                value={pyqYear}
                onChange={(e) => setPyqYear(e.target.value)}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs font-mono text-[#F4FAFC]"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs text-[#94A3B8] mb-1">PDF question papers (up to 5, max 4MB each)</label>
              <input
                type="file"
                accept="application/pdf"
                multiple
                onChange={(e) => setPyqFiles(e.target.files)}
                className="w-full text-xs text-[#94A3B8] file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:bg-[#0D131B] file:text-[#00E5FF]"
              />
            </div>
            <button
              type="submit"
              disabled={uploadingPyq}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs hover:bg-[#67F5FF] disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingPyq ? 'Uploading...' : 'Upload PDF'}</span>
            </button>
          </form>

          <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl divide-y divide-[rgba(0,229,255,0.1)]">
            {pyqDocs.length === 0 ? (
              <p className="p-6 text-sm text-[#94A3B8]">No previous-year question papers uploaded yet.</p>
            ) : (
              pyqDocs.map((doc) => (
                <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-[#00B8D4] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#F4FAFC] truncate">{doc.title}</p>
                      <p className="text-xs text-[#94A3B8]">
                        {doc.subjectCode} · {doc.academicYear} · {Math.round(doc.fileSizeBytes / 1024)} KB · Status: {doc.processingStatus}
                      </p>
                      {doc.errorMessage && <p className="text-xs text-red-300 mt-1">{doc.errorMessage}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={analyzingId === doc.id}
                      onClick={() => void handleAnalyzePyq(doc)}
                      className="px-3 py-1.5 rounded-lg bg-[#00E5FF]/15 border border-[#00E5FF]/40 text-[#00E5FF] text-xs font-medium hover:bg-[#00E5FF]/25 disabled:opacity-50"
                    >
                      {analyzingId === doc.id ? 'Analyzing...' : 'Analyze with AI'}
                    </button>
                    {doc.processingStatus === 'PROCESSED' && (
                      <button
                        type="button"
                        onClick={() => void openPyqReview(doc)}
                        className="px-3 py-1.5 rounded-lg border border-[rgba(0,229,255,0.2)] text-[#F4FAFC] text-xs"
                      >
                        Review report
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/pyq/${doc.id}`, { method: 'DELETE' });
                        await loadPyq();
                        if (activePyq?.id === doc.id) setActivePyq(null);
                      }}
                      className="p-1.5 text-[#94A3B8] hover:text-red-300"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {activePyq && (
            <div className="bg-[#111820] border border-[rgba(0,229,255,0.22)] rounded-xl p-6 space-y-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#F4FAFC]">{activePyq.title} — Analysis & Review</h3>
                  <p className="text-xs text-[#94A3B8] mt-1">{activePyq.analysisReport?.summary}</p>
                </div>
                <button type="button" onClick={() => setActivePyq(null)} className="text-[#94A3B8] hover:text-[#F4FAFC]">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {activePyq.analysisReport && (
                <div className="grid md:grid-cols-3 gap-4 text-xs">
                  <div className="p-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)]">
                    <p className="font-semibold text-[#00E5FF] mb-2">Frequently asked topics</p>
                    <ul className="space-y-1.5 text-[#F4FAFC]">
                      {activePyq.analysisReport.frequentlyAskedTopics.map((t, idx) => (
                        <li key={idx} className="flex justify-between gap-2">
                          <span>{t.topic}</span>
                          <span className="font-mono text-[#94A3B8]">{t.count}×</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)]">
                    <p className="font-semibold text-[#00E5FF] mb-2">Repeated patterns</p>
                    <ul className="space-y-1.5 text-[#94A3B8] list-disc pl-4">
                      {activePyq.analysisReport.repeatedPatterns.map((p, idx) => (
                        <li key={idx}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)]">
                    <p className="font-semibold text-[#00E5FF] mb-2">Difficulty split</p>
                    <p className="font-mono text-[#F4FAFC]">
                      Easy: {activePyq.analysisReport.difficultyDistribution.EASY} · Medium: {activePyq.analysisReport.difficultyDistribution.MEDIUM} · Hard: {activePyq.analysisReport.difficultyDistribution.HARD}
                    </p>
                    <p className="font-semibold text-[#00E5FF] mt-4 mb-1.5">Question styles</p>
                    <p className="text-[#94A3B8]">{activePyq.analysisReport.questionStyles.join(' · ')}</p>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                <h4 className="font-display text-sm font-semibold text-[#F4FAFC]">Extracted questions ({extracted.length})</h4>
                {extracted.map((q) => (
                  <div key={q.id} className="p-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1 text-xs flex-1">
                      <p className="text-[#94A3B8] font-mono">
                        Q{q.questionNumber} · {q.marks}M · {q.questionType} · {q.topic} · {q.difficulty} · {q.reviewStatus}
                      </p>
                      <p className="text-sm text-[#F4FAFC]">{q.prompt}</p>
                    </div>
                    {q.reviewStatus === 'PENDING_REVIEW' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void reviewExtracted(q.id, 'APPROVE')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#00E5FF] text-[#080B10] font-semibold text-xs"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void reviewExtracted(q.id, 'REJECT')}
                          className="px-3 py-1.5 rounded border border-red-500/40 text-red-300 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* QUESTION BANK TAB */}
      {tab === 'bank' && (
        <div className="space-y-6">
          <form onSubmit={handleAddBankQuestion} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5 space-y-3.5">
            <h3 className="font-display text-sm font-semibold text-[#F4FAFC]">Add approved question manually</h3>
            <div className="grid sm:grid-cols-4 gap-3">
              <select
                value={qSubjectId}
                onChange={(e) => setQSubjectId(Number(e.target.value))}
                className="bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
              <select
                value={qMarks}
                onChange={(e) => setQMarks(Number(e.target.value) as 1 | 2 | 3 | 5)}
                className="bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs font-mono text-[#F4FAFC]"
              >
                <option value={1}>1 Mark (MCQ)</option>
                <option value={2}>2 Marks</option>
                <option value={3}>3 Marks</option>
                <option value={5}>5 Marks</option>
              </select>
              <input
                type="text"
                placeholder="Topic"
                value={qTopic}
                onChange={(e) => setQTopic(e.target.value)}
                className="sm:col-span-2 bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              />
            </div>
            <textarea
              rows={2}
              required
              placeholder="Question prompt..."
              value={qPrompt}
              onChange={(e) => setQPrompt(e.target.value)}
              className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
            />
            {qMarks === 1 && (
              <textarea
                rows={2}
                placeholder="Options (one per line for MCQ)"
                value={qOptions}
                onChange={(e) => setQOptions(e.target.value)}
                className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              />
            )}
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                required
                placeholder="Correct / model answer"
                value={qAnswer}
                onChange={(e) => setQAnswer(e.target.value)}
                className="flex-1 bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              />
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs">
                Save question
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder="Search question bank..."
                className="w-full bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-lg pl-9 pr-3 py-2 text-xs text-[#F4FAFC]"
              />
            </div>
            <select
              value={bankSubjectFilter}
              onChange={(e) => setBankSubjectFilter(e.target.value)}
              className="bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
            >
              <option value="">All subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>{s.code}</option>
              ))}
            </select>
            <select
              value={bankMarksFilter}
              onChange={(e) => setBankMarksFilter(e.target.value)}
              className="bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
            >
              <option value="">All marks</option>
              <option value="1">1M</option>
              <option value="2">2M</option>
              <option value="3">3M</option>
              <option value="5">5M</option>
            </select>
          </div>

          <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl divide-y divide-[rgba(0,229,255,0.1)]">
            {bankRows.length === 0 ? (
              <p className="p-6 text-sm text-[#94A3B8]">No questions match your current filter.</p>
            ) : (
              bankRows.map((q) => (
                <div key={q.id} className="p-4 flex items-start justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <p className="font-mono text-[#00E5FF]">{q.subjectCode} · {q.marks}M · {q.topic} · {q.difficulty}</p>
                    <p className="text-sm text-[#F4FAFC]">{q.prompt}</p>
                    <p className="text-[#94A3B8]">Answer: {q.correctAnswer}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/admin/question-bank/${q.id}`, { method: 'DELETE' });
                      await loadBank();
                    }}
                    className="p-1.5 text-[#94A3B8] hover:text-red-300 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MOCK TESTS TAB */}
      {tab === 'tests' && (
        <div className="space-y-6">
          <form onSubmit={handleAdminGenerateTest} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5 space-y-4">
            <h3 className="font-display text-sm font-semibold text-[#F4FAFC]">Generate draft mock paper ({genBp.totalQuestions}Q / {genBp.maxMarks}M)</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <select
                value={genSubjId}
                onChange={(e) => setGenSubjId(Number(e.target.value))}
                className="bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Optional custom title"
                value={genTitle}
                onChange={(e) => setGenTitle(e.target.value)}
                className="bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC]"
              />
              <button
                type="submit"
                disabled={genLoading}
                className="rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs py-2 disabled:opacity-50"
              >
                {genLoading ? 'Generating...' : 'Generate Draft'}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {OFFICIAL_BLUEPRINT.map((s) => {
                const active = genSections.includes(s.marks);
                return (
                  <button
                    key={s.marks}
                    type="button"
                    onClick={() =>
                      setGenSections((prev) =>
                        prev.includes(s.marks)
                          ? prev.length > 1 ? prev.filter((x) => x !== s.marks) : prev
                          : [...prev, s.marks].sort((a, b) => a - b),
                      )
                    }
                    className={`px-3 py-1.5 rounded-md border text-xs font-mono ${
                      active ? 'bg-[#00E5FF]/15 border-[#00E5FF]/45 text-[#00E5FF]' : 'border-[rgba(0,229,255,0.15)] text-[#94A3B8]'
                    }`}
                  >
                    {s.marks}M ({s.questionCount}Q)
                  </button>
                );
              })}
            </div>
          </form>

          <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl divide-y divide-[rgba(0,229,255,0.1)]">
            {mockTests.length === 0 ? (
              <p className="p-6 text-sm text-[#94A3B8]">No mock tests generated yet.</p>
            ) : (
              mockTests.map((t) => (
                <div key={t.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-[#F4FAFC]">{t.title}</p>
                    <p className="text-xs text-[#94A3B8] font-mono tabular-nums">
                      {t.subjectCode} · {t.totalQuestions}Q / {t.maxMarks}M · {t.durationMinutes} min · {t.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {t.status !== 'PUBLISHED' && (
                      <button
                        type="button"
                        onClick={() => void updateTestStatus(t.id, 'PUBLISHED')}
                        className="px-3 py-1.5 rounded bg-[#00E5FF] text-[#080B10] font-semibold text-xs"
                      >
                        Publish
                      </button>
                    )}
                    {t.status !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => void updateTestStatus(t.id, 'REJECTED')}
                        className="px-3 py-1.5 rounded border border-red-500/40 text-red-300 text-xs"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* STUDENTS TAB */}
      {tab === 'students' && (
        <div className="space-y-5">
          <div className="relative max-w-sm">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentQuery}
              onChange={(e) => setStudentQuery(e.target.value)}
              placeholder="Search students by name, email, or username..."
              className="w-full bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-lg pl-9 pr-3 py-2 text-xs text-[#F4FAFC]"
            />
          </div>

          <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                  <th className="py-3 px-4 font-medium">Student</th>
                  <th className="py-3 px-4 font-medium">Username</th>
                  <th className="py-3 px-4 font-medium text-right">Exams</th>
                  <th className="py-3 px-4 font-medium text-right">Avg score</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {students.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-sm text-[#94A3B8]">
                      No registered students found.
                    </td>
                  </tr>
                ) : (
                  students.map((s) => (
                    <tr key={s.id} className="border-b border-[rgba(0,229,255,0.08)] last:border-0">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void viewStudentProfile(s.id)}
                          className="text-left hover:text-[#00E5FF]"
                        >
                          <p className="font-medium text-[#F4FAFC]">{s.fullName}</p>
                          <p className="text-xs text-[#94A3B8]">{s.email}</p>
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#94A3B8]">{s.username}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{s.examCount}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#00E5FF]">{s.averagePercentage}%</td>
                      <td className="py-3 px-4 text-xs text-[#94A3B8]">{s.isActive ? 'Active' : 'Deactivated'}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => void toggleStudentActive(s)}
                          className="px-3 py-1 rounded border border-[rgba(0,229,255,0.2)] text-xs text-[#F4FAFC] hover:border-[#00E5FF]"
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {selectedStudent && (
            <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setSelectedStudent(null)}>
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-[#111820] border border-[rgba(0,229,255,0.22)] rounded-xl max-w-xl w-full p-6 space-y-4 max-h-[80vh] overflow-y-auto"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#F4FAFC]">{selectedStudent.student.fullName}</h3>
                    <p className="text-xs text-[#94A3B8]">{selectedStudent.student.email} · @{selectedStudent.student.username}</p>
                  </div>
                  <button type="button" onClick={() => setSelectedStudent(null)} className="text-[#94A3B8] hover:text-[#F4FAFC]">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <h4 className="text-xs font-semibold text-[#00E5FF]">Examination history</h4>
                {selectedStudent.history.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No examinations completed yet.</p>
                ) : (
                  <div className="divide-y divide-[rgba(0,229,255,0.1)]">
                    {selectedStudent.history.map((h) => (
                      <div key={h.resultId} className="py-2.5 flex justify-between text-xs">
                        <div>
                          <p className="text-[#F4FAFC] font-medium">{h.testTitle}</p>
                          <p className="text-[#94A3B8]">{h.subjectName} · {new Date(h.createdAt).toLocaleDateString()}</p>
                        </div>
                        <span className="font-mono tabular-nums text-[#00E5FF]">
                          {Number(h.obtainedMarks)}/{h.maxMarks} ({Number(h.percentage)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
