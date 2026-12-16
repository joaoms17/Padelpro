// Motion building blocks shared by every screen. One rule for all of them:
// an animation starts from where things are now, so a new tap never waits
// for the last animation to end and nothing jumps. With "reduce motion" on,
// everything lands at once.
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";

export const EASE = "cubic-bezier(.2,.8,.2,1)";

export function reducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * A number that runs to its new value. It starts from the value on screen,
 * so a second change mid-way carries on from there. `from` sets where it
 * starts on the first render (default: no run on mount).
 */
export function useCountUp(target: number, { duration = 450, from }: { duration?: number; from?: number } = {}): number {
  const [shown, setShown] = useState(() => (from != null && !reducedMotion() ? from : target));
  const current = useRef(shown);
  const raf = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    const start = current.current;
    if (start === target || reducedMotion()) {
      current.current = target;
      setShown(target);
      return;
    }
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      const v = p >= 1 ? target : start + (target - start) * e;
      current.current = v;
      setShown(v);
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  return shown;
}

/**
 * Opens and closes its content in place (height from 0), right under what was
 * tapped, so the page around it doesn't move. The content is only built the
 * first time it opens. `appear` makes it open from 0 when it mounts (an item
 * coming back after "Anular").
 */
export function Expand({
  open,
  appear = false,
  children,
  className = "",
  id,
}: {
  open: boolean;
  appear?: boolean;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  const [shown, setShown] = useState(appear ? false : open);
  const [built, setBuilt] = useState(open);
  useEffect(() => {
    if (open) setBuilt(true);
    if (!appear || !open) {
      setShown(open);
      return;
    }
    const f = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(f);
  }, [open, appear]);
  const closedProps = shown ? {} : ({ inert: "" } as Record<string, string>);
  return (
    <div
      id={id}
      className={`grid transition-[grid-template-rows,opacity] duration-300 motion-reduce:transition-none ${className}`}
      style={{ gridTemplateRows: shown ? "1fr" : "0fr", opacity: shown ? 1 : 0, transitionTimingFunction: EASE }}
      aria-hidden={!shown}
      {...closedProps}
    >
      <div className="min-h-0 overflow-hidden">{built || open ? children : null}</div>
    </div>
  );
}

/**
 * Crossfades one thing into the next (an icon, a word, a number's label) with
 * a short blur, instead of swapping it at once. `id` says when it changed.
 */
export function Swap({ id, children, className = "" }: { id: string | number | boolean; children: ReactNode; className?: string }) {
  const last = useRef<{ id: unknown; node: ReactNode }>({ id, node: children });
  const [prev, setPrev] = useState<{ id: unknown; node: ReactNode } | null>(null);
  useLayoutEffect(() => {
    if (last.current.id === id) return;
    setPrev(last.current);
    const t = setTimeout(() => setPrev(null), 300);
    return () => clearTimeout(t);
  }, [id]);
  useLayoutEffect(() => {
    last.current = { id, node: children };
  });
  return (
    <span className={`inline-grid ${className}`}>
      {prev && (
        <span key={`out-${String(prev.id)}`} className="swap-out [grid-area:1/1]" aria-hidden>
          {prev.node}
        </span>
      )}
      <span key={`in-${String(id)}`} className={`[grid-area:1/1] ${prev ? "swap-in" : ""}`}>
        {children}
      </span>
    </span>
  );
}

/** A chevron that turns to point the other way (open/closed). */
export function Chevron({ open, className = "w-4 h-4" }: { open: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={`shrink-0 transition-transform duration-300 motion-reduce:transition-none ${open ? "rotate-180" : ""} ${className}`}
      style={{ transitionTimingFunction: EASE }}
    >
      <path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A plus that turns 45° into an ×. */
export function PlusX({ open, className = "w-5 h-5" }: { open: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={`shrink-0 transition-transform duration-300 motion-reduce:transition-none ${open ? "rotate-45" : ""} ${className}`}
      style={{ transitionTimingFunction: EASE }}
    >
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The × of a close button. */
export function CloseIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * When the items of a list change order, each one glides to its new place.
 * Give the list `ref={useFlip()}` and each item `data-flip={its key}`.
 * A new reorder mid-glide starts from where each item is on screen.
 */
export function useFlip<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  const places = useRef(new Map<string, { x: number; y: number }>());
  const watched = useRef<HTMLElement | null>(null);
  // A row that opens, closes or leaves in place (Expand) moves the others by
  // itself, without a render. When that is over, read the places again so the
  // next reorder starts from where the rows really are.
  useEffect(() => {
    const list = ref.current;
    if (!list || watched.current === list) return;
    watched.current = list;
    const reread = (e: Event) => {
      if (e.target === list || (e.target as HTMLElement).dataset?.flip != null) return;
      const next = new Map<string, { x: number; y: number }>();
      for (const el of Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-flip]"))) {
        next.set(el.dataset.flip!, { x: el.offsetLeft, y: el.offsetTop });
      }
      places.current = next;
    };
    list.addEventListener("transitionend", reread);
    return () => {
      list.removeEventListener("transitionend", reread);
      watched.current = null;
    };
  });
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const items = Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-flip]"));
    const next = new Map<string, { x: number; y: number }>();
    const reduce = reducedMotion();
    for (const el of items) {
      const key = el.dataset.flip!;
      const was = places.current.get(key);
      // Where it is on screen now: its last place plus any glide still running.
      let seen = was;
      if (was && el.getAnimations().length) {
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform === "none" ? undefined : getComputedStyle(el).transform);
        seen = { x: was.x + m.m41, y: was.y + m.m42 };
      }
      el.getAnimations().forEach((a) => a.cancel());
      const now = { x: el.offsetLeft, y: el.offsetTop };
      next.set(key, now);
      if (!seen || reduce) continue;
      const dx = seen.x - now.x;
      const dy = seen.y - now.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], {
        duration: 320,
        easing: EASE,
      });
    }
    places.current = next;
  });
  return ref;
}

/**
 * A short pulse on something that was just confirmed or saved.
 * `const [pulse, fire] = usePulse()` then `className={pulse}` and `fire()`.
 */
export function usePulse(): [string, () => void] {
  const [on, setOn] = useState(false);
  const fire = useCallback(() => {
    setOn(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
  }, []);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(false), 520);
    return () => clearTimeout(t);
  }, [on]);
  return [on ? "pulse-once" : "", fire];
}

/**
 * A step of a flow: forward comes in from the right, back from the left.
 * `step` is what changes; `dir` is 1 (forward) or -1 (back).
 */
export function StepSlide({ step, dir, children, className = "" }: { step: string | number; dir: 1 | -1; children: ReactNode; className?: string }) {
  return (
    <div key={String(step)} className={`${dir > 0 ? "step-from-right" : "step-from-left"} ${className}`}>
      {children}
    </div>
  );
}

/** Keeps something on screen for its closing animation after `open` turns false. */
export function usePresence(open: boolean, ms = 260): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (reducedMotion()) {
      setMounted(false);
      return;
    }
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted: open || mounted, closing: !open && mounted };
}

/** Text or a block that is uncovered from the bottom up by a mask when it first shows. */
export function Reveal({ children, className = "", delay = 0, ...rest }: { children: ReactNode; className?: string; delay?: number } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`reveal ${className}`} style={{ animationDelay: delay ? `${delay}ms` : undefined }} {...rest}>
      {children}
    </div>
  );
}
