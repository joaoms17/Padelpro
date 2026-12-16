import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseIcon, usePresence } from "./motion";

// While a sheet is open the page behind it can't be reached (by touch, Tab or
// a screen reader). Counted, so a sheet opened from a sheet works too.
let openSheets = 0;
function setPageInert(on: boolean) {
  const root = document.getElementById("root");
  if (!root) return;
  openSheets = Math.max(0, openSheets + (on ? 1 : -1));
  if (openSheets > 0) root.setAttribute("inert", "");
  else root.removeAttribute("inert");
}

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
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    // Focus goes into the sheet, and back to what opened it when it closes.
    const before = document.activeElement as HTMLElement | null;
    setPageInert(true);
    dialog.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      setPageInert(false);
      before?.focus?.({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center">
      <div
        className={`absolute inset-0 bg-tinta/40 backdrop-blur-sm ${closing ? "fade-out" : "fade-in"}`}
        onClick={onClose}
      />
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative w-full sm:max-w-md max-h-[90vh] overflow-y-auto overscroll-contain outline-none rounded-t-3xl sm:rounded-3xl bg-creme dark:bg-tinta border-t sm:border border-areia/60 dark:border-white/10 shadow-card ${closing ? "sheet-out pointer-events-none" : "sheet-in"}`}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="sticky top-0 bg-creme/95 dark:bg-tinta/95 backdrop-blur px-5 py-4 flex items-center justify-between border-b border-areia/50 dark:border-white/5">
          <h2 className="text-lg font-display">{title}</h2>
          <button
            onClick={onClose}
            className="press w-10 h-10 -mr-1.5 rounded-full hover:bg-areia/50 dark:hover:bg-white/5 flex items-center justify-center text-tinta/60 dark:text-creme/60"
            aria-label="Fechar"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
