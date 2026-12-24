import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import type { ExamQuestionClient, SavedAnswerClient } from '../types/models.ts';
import { BrandMark } from '../components/ui/BrandMark.tsx';

interface ExamInterfaceProps {
  sessionId: number;
  onSubmitted: (sessionId: number) => void;
  onExit: () => void;
}

interface SessionResponse {
  status?: string;
  redirectedToResults?: boolean;
  session?: {
    id: number;
    expiresAt: string;
    currentQuestionIndex: number;
    status: string;
  };
  test?: {
    id: number;
    title: string;
    subjectName: string;
    subjectCode: string;
    totalQuestions: number;
    maxMarks: number;
    durationMinutes: number;
  };
  questions?: ExamQuestionClient[];
  answers?: SavedAnswerClient[];
  serverNow?: string;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ExamInterface({ sessionId, onSubmitted, onExit }: ExamInterfaceProps) {
  const { pushToast } = useAuth();
  const [loading, setLoading] = useState(true);
  const [testInfo, setTestInfo] = useState<NonNullable<SessionResponse['test']> | null>(null);
  const [questions, setQuestions] = useState<ExamQuestionClient[]>([]);
  const [answers, setAnswers] = useState<Record<number, SavedAnswerClient>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(3600);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const autoSubmitTriggered = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<SessionResponse>(`/api/exams/sessions/${sessionId}`)
      .then((res) => {
        if (res.redirectedToResults) {
          onSubmitted(sessionId);
          return;
        }
        if (!res.session || !res.test || !res.questions) {
          setLoadError('Incomplete examination session data.');
          return;
        }
        setTestInfo(res.test);
        setQuestions(res.questions);
        setCurrentIndex(Math.min(res.session.currentQuestionIndex || 0, Math.max(0, res.questions.length - 1)));

        const map: Record<number, SavedAnswerClient> = {};
        for (const a of res.answers ?? []) {
          map[a.testQuestionId] = a;
        }
        setAnswers(map);

        const serverMs = res.serverNow ? new Date(res.serverNow).getTime() : Date.now();
        const expiryMs = new Date(res.session.expiresAt).getTime();
        setRemainingSeconds(Math.max(0, Math.floor((expiryMs - serverMs) / 1000)));
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load examination session.');
      })
      .finally(() => setLoading(false));
  }, [sessionId, onSubmitted]);

  const handleSubmitExam = useCallback(
    async (isAuto = false) => {
      if (submitting) return;
      setSubmitting(true);
      try {
        await apiRequest(`/api/exams/sessions/${sessionId}/submit`, {
          method: 'POST',
          body: JSON.stringify({ autoSubmit: isAuto }),
        });
        pushToast(
          'success',
          isAuto ? 'Time expired — examination submitted automatically.' : 'Examination submitted and evaluated.',
        );
        onSubmitted(sessionId);
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Could not submit examination.');
        setSubmitting(false);
      }
    },
    [sessionId, onSubmitted, pushToast, submitting],
  );

  useEffect(() => {
    if (loading || !testInfo) return;
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (!autoSubmitTriggered.current) {
            autoSubmitTriggered.current = true;
            void handleSubmitExam(true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [loading, testInfo, handleSubmitExam]);

  const persistAnswer = useCallback(
    async (entry: SavedAnswerClient, indexOverride?: number) => {
      setSaveState('saving');
      try {
        await apiRequest(`/api/exams/sessions/${sessionId}/answer`, {
          method: 'PUT',
          body: JSON.stringify({
            testQuestionId: entry.testQuestionId,
            selectedOption: entry.selectedOption,
            descriptiveText: entry.descriptiveText,
            isMarkedForReview: entry.isMarkedForReview,
            currentQuestionIndex: indexOverride ?? currentIndex,
          }),
        });
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        if (err && typeof err === 'object' && 'data' in err) {
          const data = (err as { data?: { autoSubmitted?: boolean } }).data;
          if (data?.autoSubmitted) {
            onSubmitted(sessionId);
          }
        }
      }
    },
    [sessionId, currentIndex, onSubmitted],
  );

  function updateAnswerLocal(qId: number, patch: Partial<SavedAnswerClient>, immediate = false) {
    setAnswers((prev) => {
      const current: SavedAnswerClient = prev[qId] ?? {
        testQuestionId: qId,
        selectedOption: null,
        descriptiveText: null,
        isMarkedForReview: false,
      };
      const next = { ...current, ...patch };
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (immediate) {
        void persistAnswer(next);
      } else {
        saveTimerRef.current = setTimeout(() => {
          void persistAnswer(next);
        }, 450);
      }
      return { ...prev, [qId]: next };
    });
  }

  function jumpToQuestion(idx: number) {
    setCurrentIndex(idx);
    const q = questions[idx];
    if (q) {
      const existing = answers[q.id] ?? {
        testQuestionId: q.id,
        selectedOption: null,
        descriptiveText: null,
        isMarkedForReview: false,
      };
      void persistAnswer(existing, idx);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#080B10] flex items-center justify-center text-[#94A3B8] text-sm">
        Loading examination paper...
      </div>
    );
  }

  if (loadError || !testInfo || questions.length === 0) {
    return (
      <div className="min-h-screen bg-[#080B10] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111820] border border-red-500/35 rounded-xl p-6 text-center space-y-4">
          <p className="text-sm text-red-200">{loadError || 'No questions available.'}</p>
          <button
            type="button"
            onClick={onExit}
            className="px-4 py-2 rounded-lg border border-[rgba(0,229,255,0.2)] text-sm text-[#F4FAFC]"
          >
            Back to Mock Exams
          </button>
        </div>
      </div>
    );
  }

  const activeQ = questions[currentIndex];
  const activeAns = answers[activeQ.id] ?? {
    testQuestionId: activeQ.id,
    selectedOption: null,
    descriptiveText: null,
    isMarkedForReview: false,
  };

  const isAnswered = (qId: number) => {
    const a = answers[qId];
    return Boolean(a?.selectedOption?.trim() || a?.descriptiveText?.trim());
  };

  const answeredCount = questions.filter((q) => isAnswered(q.id)).length;
  const reviewedCount = questions.filter((q) => answers[q.id]?.isMarkedForReview).length;
  const unansweredCount = questions.length - answeredCount;
  const timerUrgent = remainingSeconds <= 300;

  return (
    <div className="min-h-screen bg-[#080B10] text-[#F4FAFC] flex flex-col">
      {/* Examination Top Header */}
      <header className="h-16 px-4 sm:px-6 border-b border-[rgba(0,229,255,0.16)] bg-[#0A1017] flex items-center justify-between gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-4 min-w-0">
          <BrandMark compact />
          <div className="hidden md:block h-5 w-px bg-[rgba(0,229,255,0.18)]" />
          <div className="hidden md:block min-w-0">
            <p className="text-sm font-semibold text-[#F4FAFC] truncate">{testInfo.title}</p>
            <p className="text-[11px] text-[#94A3B8] truncate">
              {testInfo.subjectCode} · {testInfo.totalQuestions} questions · {testInfo.maxMarks} marks
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline text-xs text-[#94A3B8]">
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'saved'
                ? 'Saved'
                : saveState === 'error'
                  ? 'Save error'
                  : ''}
          </span>
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border font-mono tabular-nums text-sm font-semibold ${
              timerUrgent
                ? 'border-red-500/50 bg-red-500/10 text-red-300'
                : 'border-[rgba(0,229,255,0.3)] bg-[#111820] text-[#00E5FF]'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>{formatTimer(remainingSeconds)}</span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-xs hover:bg-[#67F5FF] transition-colors whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Submit</span>
          </button>
        </div>
      </header>

      {/* Main Split Examination Stage */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 grid lg:grid-cols-12 gap-6">
        {/* Question Canvas */}
        <section className="lg:col-span-8 xl:col-span-9 flex flex-col justify-between gap-6">
          <div className="bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[rgba(0,229,255,0.12)]">
              <div className="text-xs text-[#94A3B8]">
                <span className="font-mono tabular-nums text-[#00E5FF] font-semibold">
                  Question {activeQ.orderIndex} of {questions.length}
                </span>
                <span className="mx-2">·</span>
                <span>{activeQ.topic}</span>
                {activeQ.unitLabel && activeQ.unitLabel !== 'General' && (
                  <>
                    <span className="mx-2">·</span>
                    <span>{activeQ.unitLabel}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono tabular-nums text-xs font-semibold text-[#F4FAFC]">
                  {activeQ.marks} mark{activeQ.marks > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateAnswerLocal(
                      activeQ.id,
                      { isMarkedForReview: !activeAns.isMarkedForReview },
                      true,
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    activeAns.isMarkedForReview
                      ? 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                      : 'bg-[#0D131B] border-[rgba(0,229,255,0.16)] text-[#94A3B8] hover:text-[#F4FAFC]'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>{activeAns.isMarkedForReview ? 'Marked for review' : 'Mark for review'}</span>
                </button>
              </div>
            </div>

            <div className="text-[17px] leading-relaxed text-[#F4FAFC] whitespace-pre-wrap">
              {activeQ.prompt}
            </div>

            {activeQ.questionType === 'MCQ' ? (
              <div className="space-y-3 pt-2">
                {activeQ.options.map((opt, idx) => {
                  const selected = activeAns.selectedOption === opt;
                  const letter = String.fromCharCode(65 + idx);
                  return (
                    <button
                      key={`${activeQ.id}-${idx}`}
                      type="button"
                      onClick={() =>
                        updateAnswerLocal(activeQ.id, { selectedOption: opt }, true)
                      }
                      className={`w-full text-left flex items-start gap-3.5 p-4 rounded-lg border transition-colors ${
                        selected
                          ? 'bg-[#00E5FF]/12 border-[#00E5FF] text-[#F4FAFC]'
                          : 'bg-[#0D131B] border-[rgba(0,229,255,0.14)] text-[#F4FAFC] hover:border-[rgba(0,229,255,0.35)]'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-md font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 ${
                          selected
                            ? 'bg-[#00E5FF] text-[#080B10]'
                            : 'bg-[#111820] border border-[rgba(0,229,255,0.2)] text-[#94A3B8]'
                        }`}
                      >
                        {letter}
                      </span>
                      <span className="text-sm leading-relaxed">{opt}</span>
                    </button>
                  );
                })}
                {activeAns.selectedOption && (
                  <button
                    type="button"
                    onClick={() =>
                      updateAnswerLocal(activeQ.id, { selectedOption: null }, true)
                    }
                    className="text-xs text-[#94A3B8] hover:text-[#F4FAFC] underline pt-1"
                  >
                    Clear selection
                  </button>
                )}
              </div>
            ) : (
              <div className="pt-2 space-y-2">
                <label className="block text-xs text-[#94A3B8]">
                  Write your response ({activeQ.marks} marks descriptive answer)
                </label>
                <textarea
                  rows={10}
                  value={activeAns.descriptiveText ?? ''}
                  onChange={(e) =>
                    updateAnswerLocal(activeQ.id, { descriptiveText: e.target.value }, false)
                  }
                  placeholder="Structure your explanation clearly with key definitions, steps, or examples..."
                  className="w-full bg-[#0D131B] border border-[rgba(0,229,255,0.18)] rounded-lg px-4 py-3.5 text-sm text-[#F4FAFC] leading-relaxed placeholder:text-[#94A3B8]/50 focus:outline-none focus:border-[#00E5FF] resize-y"
                />
                <p className="text-[11px] text-[#94A3B8] font-mono tabular-nums">
                  {(activeAns.descriptiveText ?? '').trim().split(/\s+/).filter(Boolean).length} words
                </p>
              </div>
            )}
          </div>

          {/* Prev / Next Controls */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => jumpToQuestion(Math.max(0, currentIndex - 1))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111820] border border-[rgba(0,229,255,0.18)] text-sm font-medium text-[#F4FAFC] hover:border-[#00E5FF]/50 disabled:opacity-35 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="text-xs text-[#94A3B8] hover:text-[#F4FAFC]"
            >
              Save & exit temporarily
            </button>

            <button
              type="button"
              disabled={currentIndex === questions.length - 1}
              onClick={() => jumpToQuestion(Math.min(questions.length - 1, currentIndex + 1))}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111820] border border-[rgba(0,229,255,0.28)] text-sm font-medium text-[#00E5FF] hover:bg-[#00E5FF]/10 disabled:opacity-35 transition-colors"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* Right Question Navigation Panel */}
        <aside className="lg:col-span-4 xl:col-span-3">
          <div className="bg-[#111820] border border-[rgba(0,229,255,0.16)] rounded-xl p-5 sticky top-24 space-y-5">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#F4FAFC] mb-1">Question Navigator</h3>
              <p className="text-xs text-[#94A3B8] font-mono tabular-nums">
                {answeredCount} answered · {unansweredCount} left · {reviewedCount} review
              </p>
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const answered = isAnswered(q.id);
                const reviewed = Boolean(answers[q.id]?.isMarkedForReview);
                const isCurrent = idx === currentIndex;
                let cls = 'bg-[#0D131B] border-[rgba(0,229,255,0.14)] text-[#94A3B8]';
                if (reviewed) {
                  cls = 'bg-amber-500/20 border-amber-400/60 text-amber-200';
                } else if (answered) {
                  cls = 'bg-[#00E5FF]/20 border-[#00E5FF]/60 text-[#F4FAFC]';
                }
                if (isCurrent) {
                  cls += ' ring-2 ring-[#00E5FF] ring-offset-1 ring-offset-[#111820]';
                }
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => jumpToQuestion(idx)}
                    className={`h-9 rounded-md border font-mono tabular-nums text-xs font-medium transition-colors ${cls}`}
                    title={`Q${q.orderIndex} (${q.marks}M)`}
                  >
                    {q.orderIndex}
                  </button>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[rgba(0,229,255,0.12)] space-y-2 text-xs text-[#94A3B8]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-[#00E5FF]/25 border border-[#00E5FF]/60" />
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-amber-500/25 border border-amber-400/60" />
                <span>Marked for review</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-sm bg-[#0D131B] border border-[rgba(0,229,255,0.18)]" />
                <span>Unanswered</span>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Submission Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-[#111820] border border-[rgba(0,229,255,0.25)] rounded-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#00E5FF] shrink-0 mt-0.5" />
              <div>
                <h3 className="font-display text-lg font-bold text-[#F4FAFC]">Submit examination?</h3>
                <p className="text-sm text-[#94A3B8] mt-1 leading-relaxed">
                  Once submitted, your answers cannot be modified. Objective questions are evaluated automatically and descriptive responses are reviewed against the marking rubric.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)] text-center">
              <div>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#00E5FF]">{answeredCount}</p>
                <p className="text-[11px] text-[#94A3B8]">Answered</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg font-semibold text-[#F4FAFC]">{unansweredCount}</p>
                <p className="text-[11px] text-[#94A3B8]">Unanswered</p>
              </div>
              <div>
                <p className="font-mono tabular-nums text-lg font-semibold text-amber-300">{reviewedCount}</p>
                <p className="text-[11px] text-[#94A3B8]">Review</p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-lg border border-[rgba(0,229,255,0.18)] text-sm text-[#F4FAFC] hover:bg-white/5"
              >
                Continue exam
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitExam(false)}
                className="px-5 py-2 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] disabled:opacity-50"
              >
                {submitting ? 'Evaluating...' : 'Confirm submit'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
