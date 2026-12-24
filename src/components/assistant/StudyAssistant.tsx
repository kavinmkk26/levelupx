import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquare, Send, ShieldAlert, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../services/api.ts';
import type { SubjectSummary } from '../../types/models.ts';

interface ChatMessage {
  id: number | string;
  role: 'user' | 'assistant';
  message: string;
  blockedForExamIntegrity?: boolean;
}

interface StudyAssistantProps {
  activeExamSessionId: number | null;
  subjects: SubjectSummary[];
}

export function StudyAssistant({ activeExamSessionId, subjects }: StudyAssistantProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [subjectId, setSubjectId] = useState<number | ''>('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && !loaded) {
      apiRequest<{ history: ChatMessage[] }>('/api/assistant/history')
        .then((res) => {
          setMessages(res.history ?? []);
          setLoaded(true);
        })
        .catch(() => {
          setLoaded(true);
        });
    }
  }, [open, loaded]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;

    setError(null);
    setDraft('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', message: text }]);
    setSending(true);

    try {
      const res = await apiRequest<{ reply: string; blockedForExamIntegrity: boolean }>(
        '/api/assistant/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            message: text,
            subjectId: subjectId ? Number(subjectId) : null,
            activeSessionId: activeExamSessionId,
          }),
        },
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          message: res.reply,
          blockedForExamIntegrity: res.blockedForExamIntegrity,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Study Assistant.');
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    try {
      await apiRequest('/api/assistant/history', { method: 'DELETE' });
      setMessages([]);
    } catch {
      setError('Could not clear conversation.');
    }
  }

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="mb-3 w-[360px] max-w-[calc(100vw-2.5rem)] h-[460px] max-h-[70vh] bg-[#0D131B] border border-[rgba(0,229,255,0.22)] rounded-xl flex flex-col overflow-hidden shadow-2xl shadow-black/60"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(0,229,255,0.12)] bg-[#0A1017]">
              <div>
                <h3 className="text-sm font-semibold text-[#F4FAFC]">Study Assistant</h3>
                <p className="text-[11px] text-[#94A3B8]">
                  {activeExamSessionId ? 'Paused during active exam' : 'Concept explanations & study help'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="p-1.5 rounded-md text-[#94A3B8] hover:text-[#F4FAFC] hover:bg-white/5 transition-colors"
                    title="Clear conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-md text-[#94A3B8] hover:text-[#F4FAFC] hover:bg-white/5 transition-colors"
                  aria-label="Close study assistant"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {activeExamSessionId ? (
              <div className="px-4 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex items-start gap-2 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                <span>Exam integrity mode is active. Answers and hints are restricted until you submit.</span>
              </div>
            ) : (
              subjects.length > 0 && (
                <div className="px-3.5 py-2 border-b border-[rgba(0,229,255,0.1)] bg-[#0A1017]/60">
                  <select
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full bg-[#111820] border border-[rgba(0,229,255,0.15)] rounded-md px-2.5 py-1.5 text-xs text-[#F4FAFC] focus:outline-none focus:border-[#00E5FF]"
                  >
                    <option value="">General study context</option>
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {messages.length === 0 && (
                <div className="h-full flex flex-col justify-center text-center px-4">
                  <p className="text-sm text-[#F4FAFC] font-medium mb-1">Ask a study question</p>
                  <p className="text-xs text-[#94A3B8] leading-relaxed">
                    Clarify difficult concepts, review weak topics, summarize units, or explore examples after completing a mock exam.
                  </p>
                </div>
              )}
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-lg px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#00E5FF]/15 border border-[#00E5FF]/30 text-[#F4FAFC]'
                        : m.blockedForExamIntegrity
                          ? 'bg-amber-500/10 border border-amber-500/30 text-amber-100'
                          : 'bg-[#111820] border border-[rgba(0,229,255,0.12)] text-[#F4FAFC]'
                    }`}
                  >
                    {m.message}
                  </div>
                </div>
              ))}
              {sending && (
                <div className="text-xs text-[#94A3B8] px-1">Thinking...</div>
              )}
              {error && (
                <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-md px-3 py-2">
                  {error}
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            <form
              onSubmit={handleSend}
              className="p-3 border-t border-[rgba(0,229,255,0.12)] bg-[#0A1017] flex items-center gap-2"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={activeExamSessionId ? 'Restricted during exam...' : 'Ask about a topic or concept...'}
                className="flex-1 bg-[#111820] border border-[rgba(0,229,255,0.15)] rounded-lg px-3 py-2 text-xs text-[#F4FAFC] placeholder:text-[#94A3B8]/60 focus:outline-none focus:border-[#00E5FF]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="p-2 rounded-lg bg-[#00E5FF] text-[#080B10] hover:bg-[#67F5FF] disabled:opacity-40 transition-colors shrink-0"
                aria-label="Send message"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111820] border border-[rgba(0,229,255,0.32)] text-[#F4FAFC] hover:border-[#00E5FF] hover:bg-[#0D131B] transition-colors shadow-lg shadow-black/50 text-sm font-medium whitespace-nowrap"
      >
        <MessageSquare className="w-4 h-4 text-[#00E5FF]" />
        <span>Study Help</span>
      </button>
    </div>
  );
}
