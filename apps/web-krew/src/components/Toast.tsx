import React, { createContext, useCallback, useContext, useState } from 'react';
import { AlertTriangle, CircleCheck, Info } from './icons';

type ToastType = 'success' | 'error' | 'info';
type ToastItem = { id: number; message: string; type: ToastType };

const Ctx = createContext<{ show: (msg: string, type?: ToastType) => void }>({ show: () => {} });

let globalShow: (msg: string, type?: ToastType) => void = () => {};
export const toast = { show: (msg: string, type: ToastType = 'info') => globalShow(msg, type) };

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  let counter = 0;

  const show = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++counter;
    setToasts(p => [...p, { id, message, type }]);
    setTimeout(() => setToasts(p => p.filter(t => t.id !== id)), 3000);
  }, []);

  globalShow = show;

  const styles: Record<ToastType, { accent: string; iconColor: string; icon: React.ReactNode }> = {
    success: { accent: 'border-l-success', iconColor: 'text-success', icon: <CircleCheck size={18} /> },
    error:   { accent: 'border-l-primary', iconColor: 'text-primary', icon: <AlertTriangle size={18} /> },
    info:    { accent: 'border-l-info',    iconColor: 'text-info',    icon: <Info size={18} /> },
  };

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => {
          const s = styles[t.type];
          return (
            <div
              key={t.id}
              role="status"
              className={`flex items-start gap-3 bg-surface border border-border border-l-4 ${s.accent} text-text text-sm font-medium pl-3.5 pr-4 py-3 rounded-xl shadow-lift animate-toast-in max-w-sm`}
            >
              <span className={`${s.iconColor} mt-px`}>{s.icon}</span>
              <span className="leading-snug">{t.message}</span>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
