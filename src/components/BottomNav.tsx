import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { EASE } from "./motion";
import { useHousehold } from "@/data/household";
import { countToReview, REVIEW_CHANGED } from "@/data/transactions";

interface Item {
  to: string;
  label: string;
  icon: (active: boolean) => JSX.Element;
}

const stroke = (active: boolean) =>
  active ? "rgb(var(--nav-active))" : "currentColor";

const ITEMS: Item[] = [
  {
    to: "/",
    label: "Este mês",
    icon: (a) => (
      <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6">
        <path d="M3 10.5 12 3l9 7.5M5 9.5V20h14V9.5" stroke={stroke(a)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    to: "/meses",
    label: "Meses",
    icon: (a) => (
      <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6">
        <rect x="4" y="5" width="16" height="15" rx="2" stroke={stroke(a)} strokeWidth="1.8" />
        <path d="M4 10h16M9 3v4M15 3v4" stroke={stroke(a)} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    to: "/plano",
    label: "Plano",
    icon: (a) => (
      <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6">
        <circle cx="9" cy="12" r="5" stroke={stroke(a)} strokeWidth="1.8" />
        <circle cx="15" cy="12" r="5" stroke={stroke(a)} strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    to: "/movimentos",
    label: "Movimentos",
    icon: (a) => (
      <svg viewBox="0 0 24 24" fill="none" className="w-6 h-6">
        <path d="M4 7h16M4 12h16M4 17h10" stroke={stroke(a)} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    ),
  },
];

/** How many movements wait for a category or a confirmation (the Movimentos badge). */
function useToReview(): number {
  const { householdId } = useHousehold();
  const { pathname } = useLocation();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!householdId) return;
    let active = true;
    const load = () => countToReview(householdId).then((c) => active && setN(c)).catch(() => {});
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    // Filing or confirming movements updates the badge at once.
    window.addEventListener(REVIEW_CHANGED, load);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(REVIEW_CHANGED, load);
    };
  }, [householdId, pathname]);
  return n;
}

/** Which tab is open (-1 on screens outside the four, like Definições). */
function activeIndex(pathname: string): number {
  if (pathname === "/") return 0;
  return ITEMS.findIndex((it) => it.to !== "/" && pathname.startsWith(it.to));
}

export function BottomNav() {
  const toReview = useToReview();
  const { pathname } = useLocation();
  const index = activeIndex(pathname);
  // Off the four tabs (Definições…) the mark stays where it was and fades, so
  // coming back it slides from the right place.
  const last = useRef(Math.max(0, index));
  if (index >= 0) last.current = index;
  return (
    <nav
      className="sticky bottom-0 z-20 border-t border-areia bg-creme/95 dark:bg-tinta/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="relative max-w-xl mx-auto grid grid-cols-4">
        {/* The mark over the open tab slides to the next one. */}
        <span
          aria-hidden
          className="absolute -top-px left-0 h-0.5 w-1/4 transition-[transform,opacity] duration-300 motion-reduce:transition-none"
          style={{
            transform: `translateX(${last.current * 100}%)`,
            opacity: index < 0 ? 0 : 1,
            transitionTimingFunction: EASE,
          }}
        >
          <span className="block mx-auto h-full w-10 rounded-full" style={{ background: "rgb(var(--nav-active))" }} />
        </span>
        {ITEMS.map((it) => (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.to === "/"}
            className="press flex flex-col items-center gap-1 pt-2.5 pb-2 font-display text-[0.8125rem] tracking-[0.1em] uppercase [&_path]:transition-colors [&_rect]:transition-colors [&_circle]:transition-colors [&_path]:duration-300 [&_rect]:duration-300 [&_circle]:duration-300"
          >
            {({ isActive }) => (
              <>
                <span className="relative">
                  {it.icon(isActive)}
                  {it.to === "/movimentos" && toReview > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[18px] h-[18px] px-1 rounded-full bg-terracota text-creme dark:text-tinta text-[10px] font-semibold leading-[18px] text-center tnum">
                      {toReview > 99 ? "99+" : toReview}
                    </span>
                  )}
                </span>
                <span className={`transition-colors duration-300 ${isActive ? "font-bold text-tinta dark:text-petroleo" : "font-semibold text-tinta/60 dark:text-creme/60"}`}>
                  {it.label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
