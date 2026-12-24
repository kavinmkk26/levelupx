import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';

export function ToastStack() {
  const { toasts, dismissToast } = useAuth();

  return (
    <div className="fixed top-4 right-4 z-[80] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map((t) => {
          const border =
            t.tone === 'success'
              ? 'border-[#00E5FF]/40'
              : t.tone === 'error'
                ? 'border-red-500/45'
                : 'border-[rgba(0,229,255,0.2)]';
          const Icon =
            t.tone === 'success'
              ? CheckCircle2
              : t.tone === 'error'
                ? AlertCircle
                : Info;
          const iconColor =
            t.tone === 'success'
              ? 'text-[#00E5FF]'
              : t.tone === 'error'
                ? 'text-red-400'
                : 'text-[#67F5FF]';

          return (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.18 }}
              className={`pointer-events-auto flex items-start gap-3 bg-[#111820] border ${border} px-4 py-3 rounded-lg text-sm text-[#F4FAFC] shadow-lg shadow-black/40`}
            >
              <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
              <span className="flex-1 leading-snug">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#94A3B8] hover:text-[#F4FAFC] transition-colors shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
