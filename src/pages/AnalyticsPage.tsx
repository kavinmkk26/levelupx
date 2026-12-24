import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../services/api.ts';
import type { DashboardAnalytics } from '../types/models.ts';

export function AnalyticsPage({ onViewResult }: { onViewResult: (sessionId: number) => void }) {
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<DashboardAnalytics>('/api/analytics/dashboard')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-72 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />;
  }

  if (!data || data.summary.totalExams === 0) {
    return (
      <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-10 text-center">
        <h3 className="font-display text-lg font-semibold text-[#F4FAFC] mb-2">No analytics data yet</h3>
        <p className="text-sm text-[#94A3B8]">
          Complete mock examinations to unlock subject comparisons, monthly trends, and topic mastery breakdowns.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total examinations', value: String(data.summary.totalExams) },
          { label: 'Average percentage', value: `${data.summary.overallPercentage}%` },
          { label: 'Highest score', value: `${data.summary.highestMarks}M` },
          { label: 'Overall accuracy', value: `${data.summary.accuracyPercentage}%` },
        ].map((k) => (
          <div key={k.label} className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5">
            <p className="text-xs text-[#94A3B8] mb-1.5">{k.label}</p>
            <p className="font-mono tabular-nums text-2xl font-semibold text-[#00E5FF]">{k.value}</p>
          </div>
        ))}
      </section>

      <section className="grid lg:grid-cols-2 gap-6">
        <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Subject-wise performance</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.subjectPerformance}>
                <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="subjectCode" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D131B',
                    border: '1px solid rgba(0,229,255,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="averagePercentage" name="Avg Score %" fill="#00E5FF" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
          <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Monthly score trend</h3>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.monthlyPerformance}>
                <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0D131B',
                    border: '1px solid rgba(0,229,255,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="avgPct"
                  name="Avg Score %"
                  stroke="#67F5FF"
                  strokeWidth={2}
                  dot={{ fill: '#00E5FF', r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Complete Examination History */}
      <section className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
        <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Complete test history</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                <th className="pb-2.5 pr-4 font-medium">Examination</th>
                <th className="pb-2.5 pr-4 font-medium">Date</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Correct / Wrong / Skip</th>
                <th className="pb-2.5 pr-4 font-medium text-right">Marks</th>
                <th className="pb-2.5 font-medium text-right">Score</th>
              </tr>
            </thead>
            <tbody>
              {data.allExams.map((exam) => (
                <tr
                  key={exam.id}
                  onClick={() => onViewResult(exam.sessionId)}
                  className="border-b border-[rgba(0,229,255,0.08)] last:border-0 hover:bg-white/[0.02] cursor-pointer"
                >
                  <td className="py-3 pr-4">
                    <p className="font-medium text-[#F4FAFC]">{exam.testTitle}</p>
                    <p className="text-xs text-[#94A3B8]">{exam.subjectCode} · {exam.subjectName}</p>
                  </td>
                  <td className="py-3 pr-4 text-xs text-[#94A3B8] tabular-nums whitespace-nowrap">
                    {new Date(exam.createdAt).toLocaleDateString()}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-xs text-[#94A3B8] whitespace-nowrap">
                    {exam.correctCount} / {exam.incorrectCount} / {exam.unansweredCount}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-[#F4FAFC] whitespace-nowrap">
                    {Number(exam.obtainedMarks)} / {exam.maxMarks}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-[#00E5FF] whitespace-nowrap">
                    {Number(exam.percentage)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
