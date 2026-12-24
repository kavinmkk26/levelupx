import { useEffect, useState } from 'react';
import { ArrowLeft, Info } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { ResultSummary, ReviewQuestionItem } from '../types/models.ts';

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

export function ResultsPage({
  sessionId,
  onBack,
}: {
  sessionId: number;
  onBack: () => void;
}) {
  const [result, setResult] = useState<ResultSummary | null>(null);
  const [review, setReview] = useState<ReviewQuestionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ result: ResultSummary; review: ReviewQuestionItem[] }>(
      `/api/exams/results/${sessionId}`,
    )
      .then((res) => {
        setResult(res.result);
        setReview(res.review ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load result.'))
      .finally(() => setLoading(false));
  }, [sessionId]);

  if (loading) {
    return <div className="h-64 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />;
  }

  if (error || !result) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm text-[#00E5FF]">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="p-5 rounded-xl bg-red-500/10 border border-red-500/35 text-sm text-red-200">
          {error || 'Result not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#94A3B8] hover:text-[#F4FAFC]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to dashboard</span>
        </button>
        <p className="text-xs text-[#94A3B8] tabular-nums">
          {result.studentName} · {result.subjectCode} · {new Date(result.createdAt).toLocaleString()}
        </p>
      </div>

      {/* Primary Score Summary */}
      <section className="bg-[#111820] border border-[rgba(0,229,255,0.2)] rounded-xl p-6 sm:p-8 grid md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-5">
          <p className="text-xs text-[#94A3B8] mb-1">{result.subjectName}</p>
          <h2 className="font-display text-2xl font-bold text-[#F4FAFC] mb-2">{result.testTitle}</h2>
          <p className="font-mono tabular-nums text-4xl font-bold text-[#00E5FF]">
            {Number(result.obtainedMarks)} / {result.maxMarks}
            <span className="text-lg font-medium text-[#94A3B8] ml-3">
              ({Number(result.percentage)}%)
            </span>
          </p>
        </div>

        <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: 'Correct', value: String(result.correctCount), color: 'text-[#00E5FF]' },
            { label: 'Incorrect', value: String(result.incorrectCount), color: 'text-red-300' },
            { label: 'Unanswered', value: String(result.unansweredCount), color: 'text-[#94A3B8]' },
            { label: 'Time taken', value: formatDuration(result.timeTakenSeconds), color: 'text-[#F4FAFC]' },
          ].map((m) => (
            <div key={m.label} className="p-3.5 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.12)]">
              <p className="text-xs text-[#94A3B8] mb-1">{m.label}</p>
              <p className={`font-mono tabular-nums text-lg font-semibold ${m.color}`}>{m.value}</p>
            </div>
          ))}
        </div>
      </section>

      {result.aiEvaluationNote && (
        <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.2)] text-xs text-[#94A3B8] leading-relaxed">
          <Info className="w-4 h-4 text-[#00E5FF] shrink-0 mt-0.5" />
          <span>{result.aiEvaluationNote}</span>
        </div>
      )}

      {/* Section-wise Breakdown */}
      <section className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
        <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Section-wise performance</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                <th className="pb-2.5 pr-4 font-medium">Section</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Questions</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Attempted</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Correct / Satisfactory</th>
                <th className="pb-2.5 font-medium text-right">Marks</th>
              </tr>
            </thead>
            <tbody>
              {(result.sectionBreakdown ?? []).map((sec) => (
                <tr key={sec.marks} className="border-b border-[rgba(0,229,255,0.08)] last:border-0">
                  <td className="py-3 pr-4 font-medium text-[#F4FAFC]">{sec.label}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#94A3B8]">{sec.questionCount}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#94A3B8]">{sec.attemptedCount}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#F4FAFC]">{sec.correctCount}</td>
                  <td className="py-3 text-right font-mono tabular-nums text-[#00E5FF]">
                    {sec.obtainedMarks} / {sec.maxMarks}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Question-by-question Review */}
      <section className="space-y-4">
        <h3 className="font-display text-base font-semibold text-[#F4FAFC]">Question-wise review</h3>
        {review.map((q) => {
          const statusLabel =
            q.isCorrect === true
              ? 'Correct'
              : q.isCorrect === false
                ? 'Incorrect'
                : 'Unanswered / Pending';
          const statusColor =
            q.isCorrect === true
              ? 'text-[#00E5FF]'
              : q.isCorrect === false
                ? 'text-red-300'
                : 'text-[#94A3B8]';

          return (
            <div
              key={q.id}
              className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[rgba(0,229,255,0.1)] text-xs">
                <div className="text-[#94A3B8]">
                  <span className="font-mono font-semibold text-[#F4FAFC]">Q{q.orderIndex}</span>
                  <span className="mx-2">·</span>
                  <span>{q.topic}</span>
                  <span className="mx-2">·</span>
                  <span>{q.marks}M</span>
                  {q.isAiEstimated && (
                    <>
                      <span className="mx-2">·</span>
                      <span className="text-[#67F5FF]">AI-estimated mark</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums">
                  <span className={statusColor}>{statusLabel}</span>
                  <span className="text-[#F4FAFC] font-semibold">
                    {q.marksAwarded} / {q.marks}
                  </span>
                </div>
              </div>

              <p className="text-sm text-[#F4FAFC] leading-relaxed whitespace-pre-wrap">{q.prompt}</p>

              <div className="grid md:grid-cols-2 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.1)]">
                  <p className="text-[#94A3B8] mb-1.5 font-medium">Your answer</p>
                  <p className="text-[#F4FAFC] whitespace-pre-wrap leading-relaxed">
                    {q.questionType === 'MCQ'
                      ? q.selectedOption || 'Not answered'
                      : q.descriptiveText || 'Not answered'}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#0D131B] border border-[rgba(0,229,255,0.2)]">
                  <p className="text-[#00B8D4] mb-1.5 font-medium">Correct / model answer</p>
                  <p className="text-[#F4FAFC] whitespace-pre-wrap leading-relaxed">{q.correctAnswer}</p>
                </div>
              </div>

              {(q.evaluationFeedback || q.explanation) && (
                <div className="text-xs text-[#94A3B8] space-y-1.5 leading-relaxed">
                  {q.evaluationFeedback && (
                    <p>
                      <span className="text-[#F4FAFC] font-medium">Evaluation feedback: </span>
                      {q.evaluationFeedback}
                    </p>
                  )}
                  {q.explanation && (
                    <p>
                      <span className="text-[#F4FAFC] font-medium">Explanation: </span>
                      {q.explanation}
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
