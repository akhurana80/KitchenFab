import React, { createContext, useCallback, useContext, useState } from 'react';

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

  const bg: Record<ToastType, string> = {
    success: 'bg-success',
    error:   'bg-primary',
    info:    'bg-info',
  };

  return (
    <Ctx.Provider value={{ show }}>
      {children}
      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div key={t.id} className={`${bg[t.type]} text-white text-sm font-semibold px-4 py-3 rounded-xl shadow-lg animate-in slide-in-from-right-4 duration-200 max-w-sm`}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
