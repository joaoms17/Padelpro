import { useEffect, type ReactNode } from "react";
import { CloseIcon, usePresence } from "./motion";

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { mounted, closing } = usePresence(open, 240);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div className="fixed inset-0 !m-0 z-40 flex items-end sm:items-center justify-center">
      <div
        className={`absolute inset-0 bg-tinta/40 backdrop-blur-sm ${closing ? "fade-out" : "fade-in"}`}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl bg-creme dark:bg-tinta border-t sm:border border-areia/60 dark:border-white/10 shadow-card ${closing ? "sheet-out pointer-events-none" : "sheet-in"}`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="sticky top-0 bg-creme/95 dark:bg-tinta/95 backdrop-blur px-5 py-4 flex items-center justify-between border-b border-areia/50 dark:border-white/5">
          <h2 className="text-lg font-display">{title}</h2>
          <button
            onClick={onClose}
            className="press w-9 h-9 rounded-full hover:bg-areia/50 dark:hover:bg-white/5 flex items-center justify-center text-tinta/60 dark:text-creme/60"
            aria-label="Fechar"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
