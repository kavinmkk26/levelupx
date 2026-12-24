import { useEffect, useState } from 'react';
import { Check, Clock, Play } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import { getBlueprintForSections, OFFICIAL_BLUEPRINT } from '../shared/blueprint.ts';
import type { MockTestItem, SubjectSummary } from '../types/models.ts';

interface MockTestConfiguratorProps {
  initialSubjectId?: number | null;
  onStartSession: (sessionId: number) => void;
  onViewResult: (sessionId: number) => void;
}

interface ActiveSessionRow {
  sessionId: number;
  mockTestId: number;
  testTitle: string;
  subjectName: string;
  subjectCode: string;
  maxMarks: number;
  totalQuestions: number;
  expiresAt: string;
}

export function MockTestConfigurator({
  initialSubjectId,
  onStartSession,
  onViewResult,
}: MockTestConfiguratorProps) {
  const { pushToast } = useAuth();
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [publishedTests, setPublishedTests] = useState<MockTestItem[]>([]);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [subjectId, setSubjectId] = useState<number | ''>(initialSubjectId ?? '');
  const [selectedSections, setSelectedSections] = useState<number[]>([1, 2, 3, 5]);
  const [difficulty, setDifficulty] = useState<'BALANCED' | 'EASY' | 'MEDIUM' | 'HARD'>('BALANCED');
  const [durationMinutes, setDurationMinutes] = useState<number>(130);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blueprint = getBlueprintForSections(selectedSections);

  useEffect(() => {
    Promise.all([
      apiRequest<{ subjects: SubjectSummary[] }>('/api/subjects'),
      apiRequest<{ tests: MockTestItem[] }>('/api/exams/tests'),
      apiRequest<{ activeSessions: ActiveSessionRow[] }>('/api/exams/history'),
    ])
      .then(([sRes, tRes, hRes]) => {
        setSubjects(sRes.subjects ?? []);
        setPublishedTests(tRes.tests ?? []);
        setActiveSessions(hRes.activeSessions ?? []);
        if (!initialSubjectId && sRes.subjects.length > 0) {
          setSubjectId(sRes.subjects[0].id);
        }
      })
      .finally(() => setLoading(false));
  }, [initialSubjectId]);

  useEffect(() => {
    if (blueprint.suggestedMinutes > 0) {
      setDurationMinutes(blueprint.suggestedMinutes);
    }
  }, [blueprint.suggestedMinutes]);

  function toggleSection(marks: number) {
    setSelectedSections((prev) => {
      if (prev.includes(marks)) {
        if (prev.length === 1) return prev;
        return prev.filter((m) => m !== marks);
      }
      return [...prev, marks].sort((a, b) => a - b);
    });
  }

  async function handleGenerateAndStart(e: React.FormEvent) {
    e.preventDefault();
    if (!subjectId) {
      setError('Please select a subject first.');
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const genRes = await apiRequest<{ mockTest: MockTestItem }>('/api/exams/generate', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: Number(subjectId),
          selectedSections,
          difficultyPreference: difficulty,
          durationMinutes,
          publishImmediately: true,
        }),
      });
      pushToast('success', `Generated ${genRes.mockTest.totalQuestions}-question mock exam.`);
      const startRes = await apiRequest<{ session: { id: number } }>(
        `/api/exams/tests/${genRes.mockTest.id}/start`,
        { method: 'POST' },
      );
      onStartSession(startRes.session.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate mock examination.');
    } finally {
      setGenerating(false);
    }
  }

  async function launchExistingTest(testId: number) {
    try {
      const res = await apiRequest<{ session: { id: number } }>(`/api/exams/tests/${testId}/start`, {
        method: 'POST',
      });
      onStartSession(res.session.id);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not start examination.');
    }
  }

  if (loading) {
    return <div className="h-64 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />;
  }

  return (
    <div className="space-y-8">
      {/* Resumable Active Sessions */}
      {activeSessions.length > 0 && (
        <section className="bg-[#111820] border border-[#00E5FF]/35 rounded-xl p-5">
          <h3 className="font-display text-sm font-semibold text-[#00E5FF] mb-3">
            In-progress examinations
          </h3>
          <div className="space-y-2.5">
            {activeSessions.map((s) => (
              <div
                key={s.sessionId}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.15)]"
              >
                <div>
                  <p className="text-sm font-medium text-[#F4FAFC]">{s.testTitle}</p>
                  <p className="text-xs text-[#94A3B8]">
                    {s.subjectCode} · {s.totalQuestions} questions · {s.maxMarks} marks
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onViewResult(s.sessionId)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => onStartSession(s.sessionId)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#00E5FF] text-[#080B10] text-xs font-semibold hover:bg-[#67F5FF]"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume exam</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Generator & Official Blueprint */}
      <section className="grid lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerateAndStart}
          className="lg:col-span-7 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6 space-y-6"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-[#F4FAFC]">Configure new mock test</h2>
            <p className="text-sm text-[#94A3B8] mt-1">
              Questions are generated strictly against the official 32-question, 70-mark examination pattern.
            </p>
          </div>

          {error && (
            <div className="px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/35 text-xs text-red-200">
              {error}
            </div>
          )}

          {subjects.length === 0 ? (
            <p className="text-sm text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3">
              No subjects are enabled yet. Ask your administrator to add a subject before generating a mock exam.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Subject</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(Number(e.target.value))}
                  className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-[#94A3B8]">Question sections</label>
                  <button
                    type="button"
                    onClick={() => setSelectedSections([1, 2, 3, 5])}
                    className="text-xs text-[#00B8D4] hover:text-[#67F5FF]"
                  >
                    Select full 70-mark paper
                  </button>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  {OFFICIAL_BLUEPRINT.map((sec) => {
                    const active = selectedSections.includes(sec.marks);
                    return (
                      <button
                        key={sec.marks}
                        type="button"
                        onClick={() => toggleSection(sec.marks)}
                        className={`text-left p-3.5 rounded-lg border transition-colors ${
                          active
                            ? 'bg-[#00E5FF]/10 border-[#00E5FF]/45 text-[#F4FAFC]'
                            : 'bg-[#0D131B] border-[rgba(0,229,255,0.12)] text-[#94A3B8] hover:border-[rgba(0,229,255,0.3)]'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-medium text-sm">{sec.marks} Mark{sec.marks > 1 ? 's' : ''}</span>
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center ${
                              active ? 'bg-[#00E5FF] border-[#00E5FF] text-[#080B10]' : 'border-[#94A3B8]/40'
                            }`}
                          >
                            {active && <Check className="w-3 h-3" />}
                          </span>
                        </div>
                        <p className="text-xs opacity-80 font-mono tabular-nums">
                          {sec.questionCount} questions · {sec.totalMarks} marks
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Difficulty preference</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  >
                    <option value="BALANCED">Balanced (exam standard)</option>
                    <option value="EASY">Foundational</option>
                    <option value="MEDIUM">Intermediate</option>
                    <option value="HARD">Challenging</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Duration (minutes)</label>
                  <input
                    type="number"
                    min={10}
                    max={240}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Math.max(10, Math.min(240, Number(e.target.value) || 30)))}
                    className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={generating}
                className="w-full py-3 px-5 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-60 transition-colors"
              >
                {generating
                  ? `Generating ${blueprint.totalQuestions} questions (${blueprint.maxMarks}M)...`
                  : `Generate & Start Exam (${blueprint.totalQuestions}Q / ${blueprint.maxMarks}M)`}
              </button>
              {generating && (
                <p className="text-xs text-[#94A3B8] text-center">
                  Building your structured paper — usually takes 15 to 45 seconds. Please keep this page open.
                </p>
              )}
            </>
          )}
        </form>

        {/* Official Blueprint Summary Table */}
        <aside className="lg:col-span-5 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-1">
              Official Examination Blueprint
            </h3>
            <p className="text-xs text-[#94A3B8] mb-5">
              Validated strictly on the server before saving any examination paper.
            </p>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                  <th className="pb-2 font-medium">Section</th>
                  <th className="pb-2 font-medium text-right">Questions</th>
                  <th className="pb-2 font-medium text-right">Marks</th>
                </tr>
              </thead>
              <tbody>
                {OFFICIAL_BLUEPRINT.map((sec) => {
                  const included = selectedSections.includes(sec.marks);
                  return (
                    <tr
                      key={sec.marks}
                      className={`border-b border-[rgba(0,229,255,0.08)] ${included ? 'text-[#F4FAFC]' : 'text-[#94A3B8]/40'}`}
                    >
                      <td className="py-3">{sec.marks} Mark{sec.marks > 1 ? 's' : ''}</td>
                      <td className="py-3 text-right font-mono tabular-nums">{sec.questionCount}</td>
                      <td className="py-3 text-right font-mono tabular-nums">{sec.totalMarks}</td>
                    </tr>
                  );
                })}
                <tr className="text-[#00E5FF] font-semibold">
                  <td className="pt-3.5">Selected total</td>
                  <td className="pt-3.5 text-right font-mono tabular-nums">{blueprint.totalQuestions}</td>
                  <td className="pt-3.5 text-right font-mono tabular-nums">{blueprint.maxMarks}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="pt-4 border-t border-[rgba(0,229,255,0.1)] flex items-center gap-2 text-xs text-[#94A3B8]">
            <Clock className="w-4 h-4 text-[#00B8D4] shrink-0" />
            <span>Answers auto-save to PostgreSQL as you work and restore cleanly after page refresh.</span>
          </div>
        </aside>
      </section>

      {/* Published Mock Tests Library */}
      {publishedTests.length > 0 && (
        <section className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Available mock papers</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publishedTests.map((t) => (
              <div
                key={t.id}
                className="p-4 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)] flex flex-col justify-between gap-4"
              >
                <div>
                  <p className="font-mono text-xs text-[#00E5FF] mb-1">{t.subjectCode}</p>
                  <p className="text-sm font-semibold text-[#F4FAFC] mb-1">{t.title}</p>
                  <p className="text-xs text-[#94A3B8] font-mono tabular-nums">
                    {t.totalQuestions}Q · {t.maxMarks}M · {t.durationMinutes} min
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => launchExistingTest(t.id)}
                  className="w-full py-2 px-3 rounded-lg border border-[#00E5FF]/35 text-[#00E5FF] hover:bg-[#00E5FF]/10 text-xs font-medium transition-colors"
                >
                  Start exam
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
