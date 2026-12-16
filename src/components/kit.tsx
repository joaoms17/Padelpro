// Small building blocks shared by the screens (Este mês, Meses, Plano, Movimentos).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatEuros } from "@/lib/format";
import { Chevron, EASE, Expand, reducedMotion, useCountUp } from "./motion";

/**
 * An amount to the euro; `signed` adds "+"/"−", `tone` colours it. When the
 * amount changes it runs from the old value to the new one, so you see which
 * way it moved. (`countIn`, counting up from 0 on mount, is decoration: the
 * screens don't use it.)
 */
export function Eur({
  cents,
  signed = false,
  tone = "none",
  className = "",
  countIn = false,
}: {
  cents: number;
  signed?: boolean;
  tone?: "none" | "auto" | "pos" | "neg";
  className?: string;
  countIn?: boolean;
}) {
  const shown = Math.round(useCountUp(cents, { from: countIn ? 0 : undefined }));
  const t = tone === "auto" ? (cents < 0 ? "neg" : "pos") : tone;
  const color = t === "pos" ? "text-petroleo" : t === "neg" ? "text-terracota" : "";
  const text = signed
    ? `${shown > 0 ? "+" : shown < 0 ? "−" : ""}${formatEuros(Math.abs(shown))}`
    : formatEuros(shown).replace("-", "−");
  return <span className={`tnum ${color} ${className}`}>{text}</span>;
}

/** A whole number that runs to its new value (counts, days). */
export function Num({ value, className = "", countIn = false }: { value: number; className?: string; countIn?: boolean }) {
  const shown = Math.round(useCountUp(value, { from: countIn ? 0 : undefined, duration: 450 }));
  return <span className={`tnum ${className}`}>{shown.toLocaleString("pt-PT")}</span>;
}

export function Pill({ tone = "grey", children }: { tone?: "green" | "amber" | "grey" | "red"; children: ReactNode }) {
  const cls = {
    green: "bg-petroleo/10 text-petroleo",
    amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    grey: "bg-tinta/5 text-tinta/60 dark:bg-white/10 dark:text-creme/60",
    red: "bg-terracota/10 text-terracota",
  }[tone];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

/**
 * A row of choices, only one active, with a mark that slides (place and width
 * together) to the one tapped. `scroll` lets a long row scroll sideways
 * (months), keeping the active one in view.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  scroll = false,
  label,
}: {
  options: { value: T; label: ReactNode }[];
  value: T | null;
  onChange: (v: T) => void;
  scroll?: boolean;
  label?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  // `glide` is on when the choice changed (the mark slides there) and off when
  // only the sizes changed (fonts loading, a resize: it lands at once).
  const [mark, setMark] = useState<{ left: number; width: number; glide: boolean } | null>(null);
  const first = useRef(true);
  const measure = (glide: boolean) => {
    const el = wrap.current?.querySelector<HTMLElement>('[data-active="true"]');
    setMark(el ? { left: el.offsetLeft, width: el.offsetWidth, glide } : null);
  };
  const seen = useRef(false);
  useLayoutEffect(() => {
    measure(seen.current);
    seen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, options.length]);
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure(false));
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!scroll) return;
    const el = wrap.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: first.current || reducedMotion() ? "auto" : "smooth" });
    first.current = false;
  }, [value, scroll]);
  return (
    <div
      className={scroll ? "-mx-4 px-4 overflow-x-auto [scroll-padding-inline:1rem] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "inline-flex"}
    >
      <div
        ref={wrap}
        role="radiogroup"
        aria-label={label}
        className={`relative inline-flex ${scroll ? "gap-1" : "rounded-full border border-areia dark:border-white/10 p-0.5"} text-sm`}
      >
        {mark && (
          <span
            aria-hidden
            className={`absolute rounded-full bg-tinta dark:bg-creme ${scroll ? "top-0 bottom-0" : "top-0.5 bottom-0.5"} ${
              mark.glide ? "transition-[left,width] duration-300 motion-reduce:transition-none" : ""
            }`}
            style={{ left: mark.left, width: mark.width, transitionTimingFunction: EASE }}
          />
        )}
        {options.map((o) => {
          const active = value === o.value;
          return (
            <button
              key={o.value}
              role="radio"
              aria-checked={active}
              data-active={active}
              onClick={() => onChange(o.value)}
              className={`press relative shrink-0 whitespace-nowrap rounded-full min-h-10 ${scroll ? "px-3.5 py-2.5" : "px-3.5 py-2"} transition-colors duration-300 ${
                active ? "text-creme dark:text-tinta font-medium" : "text-tinta/60 dark:text-creme/60"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** An on/off chip (a filter that can be on with others). */
export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`press shrink-0 rounded-full min-h-10 px-3.5 py-2 text-sm border ${
        active
          ? "bg-tinta text-creme border-tinta dark:bg-creme dark:text-tinta dark:border-creme"
          : "border-areia dark:border-white/10 text-tinta/70 dark:text-creme/70"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * A small round icon button; its label shows only on hover or keyboard focus
 * (always read out by screen readers).
 */
export function IconButton({
  label,
  children,
  to,
  onClick,
  className = "",
}: {
  label: string;
  children: ReactNode;
  to?: string;
  onClick?: () => void;
  className?: string;
}) {
  const cls = `compact press inline-flex items-center h-10 min-w-10 px-2 rounded-full text-tinta/60 dark:text-creme/60 hover:bg-areia/50 dark:hover:bg-white/5 ${className}`;
  const inner = (
    <>
      <span className="compact-label text-sm font-medium order-first">{label}</span>
      <span className="w-6 h-6 flex items-center justify-center">{children}</span>
    </>
  );
  if (to)
    return (
      <Link to={to} aria-label={label} className={cls}>
        {inner}
      </Link>
    );
  return (
    <button onClick={onClick} aria-label={label} className={cls}>
      {inner}
    </button>
  );
}

/** A titled block of a screen (with an anchor for links like /plano#mesadas). */
export function Section({ id, title, right, children }: { id?: string; title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h2 className="text-lg font-display font-semibold text-tinta/80 dark:text-creme/80">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Label … amount, on one line. */
export function Row({
  label,
  sub,
  right,
  strong = false,
  muted = false,
  to,
  onClick,
}: {
  label: ReactNode;
  sub?: ReactNode;
  right: ReactNode;
  strong?: boolean;
  muted?: boolean;
  to?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="min-w-0">
        <span className={`block truncate ${strong ? "font-semibold" : ""}`}>{label}</span>
        {sub && <span className="block text-xs text-tinta/60 dark:text-creme/50 truncate">{sub}</span>}
      </span>
      <span className={`shrink-0 text-right ${strong ? "font-semibold" : ""}`}>{right}</span>
    </>
  );
  const cls = `flex items-start justify-between gap-3 py-1.5 ${muted ? "text-tinta/60 dark:text-creme/60" : ""}`;
  if (to) return <Link to={to} className={`${cls} press-row`}>{inner}</Link>;
  if (onClick) return <button onClick={onClick} className={`${cls} press-row w-full text-left`}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}

/** Progress against a limit; `tick` (0–1) marks where the month is. */
export function Bar({ value, max, tick, level = "ok" }: { value: number; max: number; tick?: number; level?: "ok" | "warn" | "over" }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const color = level === "over" ? "bg-terracota" : level === "warn" ? "bg-amber-500" : "bg-petroleo";
  return (
    <div className="relative h-2 rounded-full bg-areia/70 dark:bg-white/10 overflow-hidden">
      <div
        className={`h-full ${color} transition-[width,background-color] duration-300 motion-reduce:transition-none`}
        style={{ width: `${pct}%`, transitionTimingFunction: EASE }}
      />
      {tick != null && <div className="absolute top-0 h-full w-0.5 bg-tinta/40 dark:bg-creme/50" style={{ left: `${Math.min(100, tick * 100)}%` }} />}
    </div>
  );
}

export const AREA_COLORS = {
  fixa: "rgb(var(--petroleo))",
  dia: "rgb(var(--terracota))",
  trabalho: "#C99A3B",
  voces: "#6B5B95",
  sem: "#9AA3A6",
} as const;

/** One bar split into parts (where the money went). */
export function StackedBar({ parts }: { parts: { key: string; label: string; cents: number; color: string }[] }) {
  const shown = parts.filter((p) => p.cents > 0);
  const total = shown.reduce((a, p) => a + p.cents, 0);
  if (total <= 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex h-3 rounded-full overflow-hidden">
        {shown.map((p) => (
          <div
            key={p.key}
            className="transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${(p.cents / total) * 100}%`, background: p.color, transitionTimingFunction: EASE }}
            title={p.label}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-tinta/60 dark:text-creme/60">
        {shown.map((p) => (
          <span key={p.key} className="inline-flex items-center gap-1">
            <span className="inline-block w-2 h-2 rounded-full" style={{ background: p.color }} />
            {p.label} <Eur cents={p.cents} /> ({Math.round((p.cents / total) * 100)}%)
          </span>
        ))}
      </div>
    </div>
  );
}

/** A grey placeholder of the size of what is coming. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/**
 * Loading / error states for a screen that reads the engine data: the shape
 * of a screen (title, one big number, a few lines) shows at once.
 */
export function Loading({ error, onRetry }: { error?: string | null; onRetry?: () => void }) {
  if (error)
    return (
      <div className="py-10 space-y-4 text-center">
        <p className="text-sm text-terracota">Não consegui carregar: {error}</p>
        <button className="btn-ghost w-full min-h-12" onClick={onRetry ?? (() => window.location.reload())}>
          Tentar outra vez
        </button>
      </div>
    );
  // Only shows if the data takes longer than a moment, so a fast load doesn't flash grey.
  return (
    <div className="space-y-6 pt-2 skeleton-wait" role="status" aria-label="A carregar">
      <Skeleton className="h-4 w-28" />
      <Skeleton className="h-12 w-44" />
      <div className="space-y-3 pt-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center justify-between gap-6">
            <Skeleton className="h-4 flex-1 max-w-[12rem]" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}

const LEVEL_STROKE = { ok: "rgb(var(--petroleo))", warn: "#f5b942", over: "rgb(var(--terracota))" } as const;

/**
 * A ring filled up to value/max, with what matters written in the middle.
 * `tick` (0–1) marks where the month is, to compare the pace at a glance.
 */
export function Ring({
  value,
  max,
  tick,
  level = "ok",
  size = 176,
  stroke = 14,
  children,
}: {
  value: number;
  max: number;
  tick?: number;
  level?: "ok" | "warn" | "over";
  size?: number;
  stroke?: number;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // When the value changes, the ring runs from where it is to the new fill.
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const angle = tick != null ? Math.min(1, Math.max(0, tick)) * 2 * Math.PI - Math.PI / 2 : null;
  const mid = size / 2;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={mid} cy={mid} r={r} fill="none" strokeWidth={stroke} className="stroke-areia/80 dark:stroke-white/10" />
        {pct > 0 && (
          <circle
            cx={mid}
            cy={mid}
            r={r}
            fill="none"
            stroke={LEVEL_STROKE[level]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${pct * c} ${c}`}
            transform={`rotate(-90 ${mid} ${mid})`}
            style={{ transition: "stroke-dasharray 450ms cubic-bezier(.2,.8,.2,1), stroke 300ms" }}
          />
        )}
        {angle != null && (
          <line
            x1={mid + (r - stroke / 2 - 2) * Math.cos(angle)}
            y1={mid + (r - stroke / 2 - 2) * Math.sin(angle)}
            x2={mid + (r + stroke / 2 + 2) * Math.cos(angle)}
            y2={mid + (r + stroke / 2 + 2) * Math.sin(angle)}
            strokeWidth={2.5}
            strokeLinecap="round"
            className="stroke-tinta dark:stroke-creme"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5">{children}</div>
    </div>
  );
}

/**
 * One line that opens in place for the detail (the page doesn't jump).
 * `card` boxes it; otherwise it is a plain row with a line under it.
 */
export function Fold({
  title,
  right,
  sub,
  defaultOpen = false,
  card = false,
  children,
}: {
  title: ReactNode;
  right?: ReactNode;
  sub?: ReactNode;
  defaultOpen?: boolean;
  card?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={card ? "card" : "border-b border-areia/70 dark:border-white/10"}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`press-row w-full text-left select-none flex items-center gap-3 ${card ? "px-5 py-4" : "py-3.5"}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium truncate">{title}</span>
          {sub && <span className="block text-xs text-tinta/60 dark:text-creme/50 truncate">{sub}</span>}
        </span>
        {right && <span className="shrink-0 text-right">{right}</span>}
        <Chevron open={open} className="w-4 h-4 text-tinta/60 dark:text-creme/50" />
      </button>
      <Expand open={open}>
        <div className={card ? "px-5 pb-5" : "pb-4"}>{children}</div>
      </Expand>
    </div>
  );
}
