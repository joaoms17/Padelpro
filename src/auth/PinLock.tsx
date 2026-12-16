import { useRef, useState, type ReactNode } from "react";
import { Swap } from "@/components/motion";

// Optional local lock with a 4-digit PIN, checked when the app opens.
// The PIN is stored only as a SHA-256 hash in localStorage (never sent anywhere).
const KEY = "cad.pin";

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isPinSet(): boolean {
  try {
    return Boolean(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export async function setPin(pin: string): Promise<void> {
  localStorage.setItem(KEY, await sha256(pin));
}

export function clearPin(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

async function checkPin(pin: string): Promise<boolean> {
  try {
    return localStorage.getItem(KEY) === (await sha256(pin));
  } catch {
    return false;
  }
}

/** A short side-to-side shake: the usual sign of a wrong PIN. */
function shake(el: HTMLElement | null) {
  if (!el) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  el.getAnimations().forEach((a) => a.cancel());
  el.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-10px)" },
      { transform: "translateX(9px)" },
      { transform: "translateX(-6px)" },
      { transform: "translateX(4px)" },
      { transform: "translateX(-2px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 300, easing: "ease-out" },
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

export function PinLock({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(() => !isPinSet());
  const [pin, setPinInput] = useState("");
  const [error, setError] = useState(false);
  const dots = useRef<HTMLDivElement>(null);

  if (unlocked) return <>{children}</>;

  async function submit(value: string) {
    if (await checkPin(value)) {
      setUnlocked(true);
    } else {
      setError(true);
      setPinInput("");
      shake(dots.current);
    }
  }

  function press(d: string) {
    setError(false);
    const next = (pin + d).slice(0, 4);
    setPinInput(next);
    if (next.length === 4) void submit(next);
  }

  return (
    <div className="min-h-full flex flex-col items-center justify-center gap-10 px-8 py-10">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-display">Contas a Dois</h1>
        <p className={`h-6 ${error ? "text-terracota" : "text-tinta/60 dark:text-creme/60"}`} aria-live="polite">
          <Swap id={error}>{error ? "PIN errado. Tenta outra vez." : "Introduz o PIN"}</Swap>
        </p>
      </div>

      <div ref={dots} className="flex gap-4" aria-label={`${pin.length} de 4 algarismos`}>
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className={`w-4 h-4 rounded-full border-2 transition-colors duration-150 ${
              i < pin.length
                ? "bg-terracota border-terracota"
                : error
                  ? "border-terracota/60"
                  : "border-areia dark:border-white/20"
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-x-6 gap-y-4">
        {KEYS.map((d, i) =>
          d === "" ? (
            <div key={i} />
          ) : d === "del" ? (
            <button
              key={i}
              type="button"
              aria-label="Apagar o último algarismo"
              disabled={pin.length === 0}
              onClick={() => setPinInput((p) => p.slice(0, -1))}
              className="press w-[4.5rem] h-[4.5rem] rounded-full flex items-center justify-center text-tinta/60 dark:text-creme/60 disabled:opacity-30"
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-7 h-7">
                <path
                  d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path d="m12 9.5 5 5m0-5-5 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          ) : (
            <button
              key={i}
              type="button"
              onClick={() => press(d)}
              className="press w-[4.5rem] h-[4.5rem] rounded-full text-2xl font-display bg-white/70 dark:bg-white/[0.06] border border-areia/60 dark:border-white/10 active:bg-areia/50 dark:active:bg-white/10"
            >
              {d}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
