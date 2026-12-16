// A short message at the bottom of the screen, with an optional action
// ("Apagado" + "Anular"). One at a time: a new one replaces the last.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ToastInput {
  message: string;
  action?: { label: string; onClick: () => void };
  /** How long it stays, in ms (default 4 s, 6 s with an action). */
  ms?: number;
}

const Ctx = createContext<(t: ToastInput) => void>(() => {});

/** `const toast = useToast(); toast({ message: "Apagado", action: { label: "Anular", onClick: undo } })` */
export function useToast() {
  return useContext(Ctx);
}

interface Shown extends ToastInput {
  n: number;
  leaving: boolean;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Shown | null>(null);
  const count = useRef(0);
  const show = useCallback((t: ToastInput) => {
    count.current += 1;
    setToast({ ...t, n: count.current, leaving: false });
  }, []);
  const close = useCallback((n: number) => {
    setToast((t) => (t && t.n === n ? { ...t, leaving: true } : t));
    setTimeout(() => setToast((t) => (t && t.n === n ? null : t)), 220);
  }, []);
  useEffect(() => {
    if (!toast || toast.leaving) return;
    const t = setTimeout(() => close(toast.n), toast.ms ?? (toast.action ? 6000 : 4000));
    return () => clearTimeout(t);
  }, [toast, close]);

  return (
    <Ctx.Provider value={show}>
      {children}
      {createPortal(
      <div
        className="pointer-events-none fixed inset-x-0 z-50 flex justify-center px-4"
        style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.25rem)" }}
        aria-live="polite"
      >
        {toast && (
          <div
            key={toast.n}
            className={`${toast.action && !toast.leaving ? "pointer-events-auto" : ""} flex max-w-md w-full items-center gap-3 rounded-2xl bg-tinta text-creme dark:bg-creme dark:text-tinta pl-4 pr-1.5 py-1.5 shadow-card ${
              toast.leaving ? "toast-out" : "toast-in"
            }`}
            role="status"
          >
            <span className="flex-1 min-w-0 py-1.5 text-[0.9375rem]">{toast.message}</span>
            {toast.action && (
              <button
                className="press shrink-0 rounded-xl min-h-11 px-4 font-semibold bg-creme/15 dark:bg-tinta/10"
                disabled={toast.leaving}
                onClick={() => {
                  // Once only: a second tap while it leaves does nothing.
                  if (toast.leaving) return;
                  close(toast.n);
                  toast.action!.onClick();
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        )}
      </div>,
      document.body,
      )}
    </Ctx.Provider>
  );
}
