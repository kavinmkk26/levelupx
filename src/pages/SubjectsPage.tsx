import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, X } from 'lucide-react';
import { apiRequest } from '../services/api.ts';
import type { SubjectSummary, SyllabusItem, UnitItem } from '../types/models.ts';

export function SubjectsPage({ onStartForSubject }: { onStartForSubject: (subjectId: number) => void }) {
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<{
    subject: SubjectSummary;
    units: UnitItem[];
    syllabus: SyllabusItem[];
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    apiRequest<{ subjects: SubjectSummary[] }>('/api/subjects')
      .then((res) => setSubjects(res.subjects ?? []))
      .finally(() => setLoading(false));
  }, []);

  async function openSubject(subject: SubjectSummary) {
    setDetailLoading(true);
    try {
      const res = await apiRequest<{
        subject: SubjectSummary;
        units: UnitItem[];
        syllabus: SyllabusItem[];
      }>(`/api/subjects/${subject.id}`);
      setSelected({ subject, units: res.units, syllabus: res.syllabus });
    } finally {
      setDetailLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-36 rounded-xl bg-[#111820] border border-[rgba(0,229,255,0.12)] animate-pulse" />
        ))}
      </div>
    );
  }

  if (subjects.length === 0) {
    return (
      <div className="bg-[#111820] border border-[rgba(0,229,255,0.14)] rounded-xl p-10 text-center">
        <BookOpen className="w-8 h-8 text-[#00E5FF] mx-auto mb-3 opacity-80" />
        <h3 className="font-display text-lg font-semibold text-[#F4FAFC] mb-1">No subjects available yet</h3>
        <p className="text-sm text-[#94A3B8]">
          Once your administrator creates and enables subjects, their units and syllabus will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {subjects.map((s) => (
          <div
            key={s.id}
            onClick={() => openSubject(s)}
            className="bg-[#111820] border border-[rgba(0,229,255,0.14)] hover:border-[#00E5FF]/40 rounded-xl p-5 cursor-pointer transition-colors flex flex-col justify-between gap-4"
          >
            <div>
              <p className="font-mono text-xs text-[#00E5FF] mb-1">{s.code}</p>
              <h3 className="font-display text-base font-semibold text-[#F4FAFC] mb-1.5">{s.name}</h3>
              <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed">
                {s.description || 'Structured syllabus and mock examination curriculum.'}
              </p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-[rgba(0,229,255,0.08)] text-xs text-[#94A3B8]">
              <span>
                {s.unitCount} units · {s.questionBankCount} questions
              </span>
              <ChevronRight className="w-4 h-4 text-[#00B8D4]" />
            </div>
          </div>
        ))}
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/65" onClick={() => setSelected(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-[#0D131B] border-l border-[rgba(0,229,255,0.18)] h-full overflow-y-auto p-6 sm:p-8 flex flex-col gap-6"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#00E5FF] mb-1">{selected.subject.code}</p>
                <h2 className="font-display text-2xl font-bold text-[#F4FAFC]">{selected.subject.name}</h2>
                <p className="text-sm text-[#94A3B8] mt-1">{selected.subject.description}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 text-[#94A3B8] hover:text-[#F4FAFC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => onStartForSubject(selected.subject.id)}
              className="w-full py-2.5 px-4 rounded-lg bg-[#00E5FF] text-[#080B10] font-semibold text-sm hover:bg-[#67F5FF] transition-colors"
            >
              Configure mock exam for {selected.subject.code}
            </button>

            <div>
              <h3 className="font-display text-sm font-semibold text-[#F4FAFC] mb-3">Units</h3>
              {detailLoading ? (
                <p className="text-xs text-[#94A3B8]">Loading...</p>
              ) : selected.units.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No units added yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {selected.units.map((u) => (
                    <div key={u.id} className="p-3.5 rounded-lg bg-[#111820] border border-[rgba(0,229,255,0.12)]">
                      <p className="text-sm font-medium text-[#F4FAFC]">
                        Unit {u.unitNumber}: {u.title}
                      </p>
                      {u.description && <p className="text-xs text-[#94A3B8] mt-1">{u.description}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-[#F4FAFC] mb-3">Syllabus reference</h3>
              {selected.syllabus.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">No syllabus entries published yet.</p>
              ) : (
                <div className="space-y-3">
                  {selected.syllabus.map((sy) => (
                    <div key={sy.id} className="p-4 rounded-lg bg-[#111820] border border-[rgba(0,229,255,0.12)]">
                      <p className="text-sm font-medium text-[#F4FAFC] mb-1.5">{sy.title}</p>
                      <p className="text-xs text-[#94A3B8] whitespace-pre-wrap leading-relaxed">{sy.content}</p>
                      {sy.keyTopics.length > 0 && (
                        <p className="text-xs text-[#00B8D4] mt-2.5">
                          Key topics: {sy.keyTopics.join(' · ')}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
