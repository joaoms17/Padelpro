// Desktop only (a mouse, not a finger): the main button leans up to 10 px
// towards the cursor, and a card shows a soft light where the cursor is.
// One listener for the whole page; the CSS lives in index.css.

const MAX = 10;
const PULL = 0.3;

export function installPointerFx(): void {
  if (typeof window === "undefined" || !window.matchMedia) return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let pulled: HTMLElement | null = null;
  const release = () => {
    if (pulled) pulled.style.translate = "";
    pulled = null;
  };

  document.addEventListener(
    "pointermove",
    (e) => {
      const target = e.target as Element | null;
      if (!target?.closest) return;

      const card = target.closest<HTMLElement>(".card");
      if (card) {
        const r = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - r.left}px`);
        card.style.setProperty("--my", `${e.clientY - r.top}px`);
      }

      const btn = target.closest<HTMLElement>(".btn-primary, [data-magnetic]");
      if (pulled && pulled !== btn) release();
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      const r = btn.getBoundingClientRect();
      const clamp = (v: number) => Math.max(-MAX, Math.min(MAX, v));
      const dx = clamp((e.clientX - (r.left + r.width / 2)) * PULL);
      const dy = clamp((e.clientY - (r.top + r.height / 2)) * PULL);
      btn.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
      pulled = btn;
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", release);
  window.addEventListener("blur", release);
}
