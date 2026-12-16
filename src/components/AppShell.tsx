import { Outlet, useLocation } from "react-router-dom";
import { BottomNav } from "./BottomNav";
import { IconButton } from "./kit";

// The four main screens show the way to the settings (top right).
const MAIN = [/^\/$/, /^\/meses/, /^\/plano/, /^\/movimentos/];

export function AppShell() {
  const { pathname } = useLocation();
  const main = MAIN.some((r) => r.test(pathname));
  return (
    <div className="min-h-full flex flex-col">
      <main className="relative flex-1 w-full max-w-xl mx-auto px-4 sm:px-5 py-6 pb-24">
        {main && (
          <IconButton to="/definicoes" label="Definições" className="absolute right-4 top-6 z-10">
            <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6" aria-hidden>
              <path
                d="M10.3 2.9h3.4l.5 2.6a7 7 0 0 1 1.7 1l2.5-.9 1.7 2.9-2 1.7a7 7 0 0 1 0 2l2 1.7-1.7 2.9-2.5-.9a7 7 0 0 1-1.7 1l-.5 2.6h-3.4l-.5-2.6a7 7 0 0 1-1.7-1l-2.5.9-1.7-2.9 2-1.7a7 7 0 0 1 0-2l-2-1.7 1.7-2.9 2.5.9a7 7 0 0 1 1.7-1z"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </IconButton>
        )}
        <Outlet />
      </main>
      <BottomNav />
    </div>
  );
}
