import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../services/api.ts';
import type { DashboardAnalytics } from '../types/models.ts';

interface StudentDashboardProps {
  onStartMockTest: () => void;
  onViewResult: (sessionId: number) => void;
  onOpenAnalytics: () => void;
}

export function StudentDashboard({
  onStartMockTest,
  onViewResult,
  onOpenAnalytics,
}: StudentDashboardProps) {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<DashboardAnalytics>('/api/analytics/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-44 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-xl bg-red-500/10 border border-red-500/35 text-sm text-red-200">
        {error}
      </div>
    );
  }

  const summary = data?.summary ?? {
    totalExams: 0,
    averageMarks: 0,
    highestMarks: 0,
    overallPercentage: 0,
    accuracyPercentage: 0,
  };

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <section className="relative overflow-hidden rounded-xl border border-[rgba(0,229,255,0.18)] bg-[#0D131B] min-h-[180px] flex items-center">
        <img
          src="/src/assets/images/hero_exam_workspace_1798007379609.jpg"
          alt="Academic examination hall"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080B10] via-[#080B10]/85 to-[#080B10]/35" />
        <div className="relative z-10 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6 w-full">
          <div className="max-w-xl">
            <p className="text-xs text-[#94A3B8] mb-1.5">
              Official 32-question · 70-mark blueprint
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F4FAFC] tracking-tight">
              Welcome back, {user?.fullName}
            </h2>
            <p className="text-sm text-[#94A3B8] mt-2 leading-relaxed">
              {summary.totalExams === 0
                ? 'Attempt your first mock examination to generate real performance trends, accuracy breakdowns, and topic insights.'
                : `You have completed ${summary.totalExams} examination${summary.totalExams === 1 ? '' : 's'} with an overall average of ${summary.overallPercentage}%.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onStartMockTest}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] transition-colors shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Start New Mock Test</span>
          </button>
        </div>
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Examinations attempted', value: String(summary.totalExams), accent: false },
          { label: 'Average marks', value: summary.totalExams > 0 ? String(summary.averageMarks) : '—', accent: false },
          { label: 'Highest marks', value: summary.totalExams > 0 ? String(summary.highestMarks) : '—', accent: true },
          { label: 'Overall percentage', value: summary.totalExams > 0 ? `${summary.overallPercentage}%` : '—', accent: true },
          { label: 'Accuracy', value: summary.totalExams > 0 ? `${summary.accuracyPercentage}%` : '—', accent: false },
        ].map((metric) => (
          <div
            key={metric.label}
            className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-5"
          >
            <p className="text-xs text-[#94A3B8] mb-2">{metric.label}</p>
            <p
              className={`font-mono tabular-nums text-2xl font-semibold ${
                metric.accent ? 'text-[#00E5FF]' : 'text-[#F4FAFC]'
              }`}
            >
              {metric.value}
            </p>
          </div>
        ))}
      </section>

      {summary.totalExams === 0 ? (
        <section className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-10 text-center">
          <h3 className="font-display text-lg font-semibold text-[#F4FAFC] mb-2">
            No examination records yet
          </h3>
          <p className="text-sm text-[#94A3B8] max-w-md mx-auto mb-6 leading-relaxed">
            Configure a full 70-mark mock paper or focus on specific mark sections (1M, 2M, 3M, 5M). Every score and topic metric shown here is computed directly from your database records.
          </p>
          <button
            type="button"
            onClick={onStartMockTest}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#00E5FF]/40 text-[#00E5FF] hover:bg-[#00E5FF]/10 text-sm font-medium transition-colors"
          >
            <span>Configure your first exam</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      ) : (
        <>
          {/* Charts Grid */}
          <section className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="font-display text-base font-semibold text-[#F4FAFC]">Score progression</h3>
                <button
                  type="button"
                  onClick={onOpenAnalytics}
                  className="text-xs text-[#00B8D4] hover:text-[#67F5FF] whitespace-nowrap"
                >
                  Full analytics
                </button>
              </div>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data?.scoreTrend ?? []}>
                    <defs>
                      <linearGradient id="cyanFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#00E5FF" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#00E5FF" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="date" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis domain={[0, 100]} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D131B',
                        border: '1px solid rgba(0,229,255,0.25)',
                        borderRadius: '8px',
                        color: '#F4FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="percentage"
                      name="Score"
                      stroke="#00E5FF"
                      strokeWidth={2}
                      fill="url(#cyanFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-5">Weekly activity</h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.weeklyActivity ?? []}>
                    <CartesianGrid stroke="rgba(148,163,184,0.12)" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="day" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0D131B',
                        border: '1px solid rgba(0,229,255,0.25)',
                        borderRadius: '8px',
                        color: '#F4FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="tests" name="Exams" fill="#00B8D4" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>

          {/* Topic Mastery & Subject Performance */}
          <section className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6 space-y-6">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-3">Strong topics</h3>
                {(data?.strongTopics ?? []).length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">Topics with 70%+ accuracy will appear here.</p>
                ) : (
                  <ul className="space-y-2 text-sm text-[#F4FAFC]">
                    {(data?.strongTopics ?? []).map((t) => (
                      <li key={t} className="flex items-center justify-between py-1.5 border-b border-[rgba(0,229,255,0.08)] last:border-0">
                        <span>{t}</span>
                        <span className="text-xs text-[#00E5FF]">Strong</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-3">Weak topics</h3>
                {(data?.weakTopics ?? []).length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">No weak topics flagged yet.</p>
                ) : (
                  <ul className="space-y-2 text-sm text-[#F4FAFC]">
                    {(data?.weakTopics ?? []).map((t) => (
                      <li key={t} className="flex items-center justify-between py-1.5 border-b border-[rgba(0,229,255,0.08)] last:border-0">
                        <span>{t}</span>
                        <span className="text-xs text-amber-300">Needs review</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-6">
              <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-4">Recent examinations</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-[#94A3B8] border-b border-[rgba(0,229,255,0.12)]">
                      <th className="pb-2.5 pr-4 font-medium">Examination</th>
                      <th className="pb-2.5 pr-4 font-medium">Date</th>
                      <th className="pb-2.5 pr-4 font-medium text-right">Marks</th>
                      <th className="pb-2.5 font-medium text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.recentExams ?? []).map((exam) => (
                      <tr
                        key={exam.id}
                        onClick={() => onViewResult(exam.sessionId)}
                        className="border-b border-[rgba(0,229,255,0.07)] last:border-0 hover:bg-white/[0.02] cursor-pointer transition-colors"
                      >
                        <td className="py-3 pr-4">
                          <p className="font-medium text-[#F4FAFC]">{exam.testTitle}</p>
                          <p className="text-xs text-[#94A3B8]">{exam.subjectCode} · {exam.subjectName}</p>
                        </td>
                        <td className="py-3 pr-4 text-xs text-[#94A3B8] whitespace-nowrap tabular-nums">
                          {new Date(exam.createdAt).toLocaleDateString()}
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
            </div>
          </section>
        </>
      )}
    </div>
  );
}
