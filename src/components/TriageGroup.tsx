// One row per group of movements: "Por categorizar" (choose a category once
// for the whole group) and "Por validar" (confirm what the app filed). The
// group being worked on is open; the others wait as one line each. A saved
// group shows its check, then leaves in place.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CategoryPicker } from "./CategoryPicker";
import { Toggle } from "./TransactionSheet";
import { Eur } from "./kit";
import { Chevron, Expand, Swap, reducedMotion, usePulse } from "./motion";
import { setCategoryMany, confirmSuggested } from "@/data/transactions";
import { learnKeywordRule, previewKeyword } from "@/data/rules";
import { normalizeKeyword } from "@shared/categorize";
import { errorMessage } from "@/lib/errors";
import { formatSigned } from "@/lib/format";
import { ruleReach, rowTitle, type CategoryRows, type TriageGroup as Group } from "@/lib/triage";
import type { EngineTx } from "@/lib/month";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a group tells the screen once it is saved. */
export interface Saved {
  /** Every movement of the group (the screen counts them as done). */
  ids: string[];
  /** For the toast. */
  message: string;
  /** Saved, but something on top of it failed (stays on screen). */
  error?: string;
}

type Phase = "idle" | "busy" | "saved" | "gone";

/**
 * After the check has shown for a moment, the group leaves, and the screen is
 * told so the next group opens in the same move (they trade places).
 */
function useLeave(phase: Phase, setPhase: (p: Phase) => void, onLeave: () => void) {
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    if (phase !== "saved") return;
    const t = setTimeout(
      () => {
        setPhase("gone");
        leave.current();
      },
      reducedMotion() ? 0 : 450,
    );
    return () => clearTimeout(t);
  }, [phase, setPhase]);
}

/**
 * When a group opens (tapped, or next in line after a save), its confirm
 * button is brought into reach above the tab bar and the toast, once the
 * rows around it have settled.
 */
function useActionInReach(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const opened = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opened) return;
    // A group leaving above folds in the same move, so this waits for both.
    const reduce = reducedMotion();
    const t = setTimeout(() => ref.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }), reduce ? 0 : 340);
    return () => clearTimeout(t);
  }, [open]);
  return ref;
}

export function CheckIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={className}>
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** "21/09" (and the year when it isn't this one). */
function shortDate(iso: string, today: string): string {
  const d = `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? d : `${d}/${iso.slice(2, 4)}`;
}

/** Σ |amount|, with the sign when money came in. */
function GroupTotal({ total, net, hasCredits }: { total: number; net: number; hasCredits: boolean }) {
  if (!hasCredits) return <Eur cents={total} />;
  return <Eur cents={net} signed tone={net > 0 ? "pos" : "none"} />;
}

/** "Continente, Lidl e mais 3": who the movements are with, at a glance. */
function names(rows: EngineTx[]): string {
  const seen: string[] = [];
  for (const t of rows) {
    const n = t.merchant_clean || rowTitle(t.description_raw) || "Sem descrição";
    if (!seen.includes(n)) seen.push(n);
  }
  if (seen.length <= 2) return seen.join(" e ");
  return `${seen.slice(0, 2).join(", ")} e mais ${seen.length - 2}`;
}

function TxLine({ t, today, onOpen }: { t: EngineTx; today: string; onOpen: (t: EngineTx) => void }) {
  return (
    <button onClick={() => onOpen(t)} className="press-row w-full flex items-center gap-3 py-2.5 text-left text-sm">
      <span className="shrink-0 tnum text-tinta/50 dark:text-creme/50">{shortDate(t.booking_date, today)}</span>
      <span className="min-w-0 flex-1 flex items-center gap-1.5">
        <span className="truncate">{t.description_raw || "Sem descrição"}</span>
        {t.pontual && (
          <span className="shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4 bg-tinta/5 text-tinta/60 dark:bg-white/10 dark:text-creme/60">
            pontual
          </span>
        )}
      </span>
      <span className={`shrink-0 tnum ${t.amount_cents > 0 ? "text-petroleo" : ""}`}>{formatSigned(t.amount_cents)}</span>
    </button>
  );
}

/** The group's movements (tap one to open it); the rest open in place. */
function TxLines({ rows, today, first, onOpen }: { rows: EngineTx[]; today: string; first: number; onOpen: (t: EngineTx) => void }) {
  const [more, setMore] = useState(false);
  const rest = rows.length - first;
  return (
    <div className="rounded-2xl bg-areia/25 dark:bg-white/[0.04] px-3">
      <div className="divide-y divide-areia/70 dark:divide-white/10">
        {rows.slice(0, first).map((t) => (
          <TxLine key={t.id} t={t} today={today} onOpen={onOpen} />
        ))}
      </div>
      {rest > 0 && (
        <>
          <Expand open={more}>
            <div className="divide-y divide-areia/70 dark:divide-white/10 border-t border-areia/70 dark:border-white/10">
              {rows.slice(first).map((t) => (
                <TxLine key={t.id} t={t} today={today} onOpen={onOpen} />
              ))}
            </div>
          </Expand>
          <button
            onClick={() => setMore((v) => !v)}
            aria-expanded={more}
            className="press-row w-full flex items-center justify-between gap-2 py-2.5 text-left text-sm font-medium text-petroleo border-t border-areia/70 dark:border-white/10"
          >
            <Swap id={more}>{more ? "Mostrar menos" : `Mostrar os outros ${rest}`}</Swap>
            <Chevron open={more} className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
}

/** The line that names the group; tapping it opens the group under it. */
function GroupHead({
  title,
  sub,
  right,
  open,
  onToggle,
}: {
  title: string;
  sub: string;
  right: ReactNode;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="press-row w-full flex items-center gap-3 py-3.5 text-left select-none"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium truncate">{title}</span>
        <span className="block text-xs text-tinta/50 dark:text-creme/50 truncate">{sub}</span>
      </span>
      <span className="shrink-0 font-medium">{right}</span>
      <Chevron open={open} className="w-4 h-4 text-tinta/40 dark:text-creme/40" />
    </button>
  );
}

/** The big confirm of the open group: "A guardar…", then a check. */
function ConfirmButton({
  phase,
  label,
  busyLabel,
  doneLabel,
  disabled = false,
  pulse,
  onClick,
}: {
  phase: Phase;
  label: string;
  busyLabel: string;
  doneLabel: string;
  disabled?: boolean;
  pulse: string;
  onClick: () => void;
}) {
  const state = phase === "busy" ? "busy" : phase === "idle" ? "idle" : "done";
  return (
    <button
      className={`btn-primary w-full min-h-12 ${pulse}`}
      // Busy and done keep full colour (they are answers, not a dead button).
      disabled={state === "idle" && disabled}
      aria-disabled={state !== "idle" || undefined}
      onClick={() => state === "idle" && !disabled && onClick()}
    >
      <Swap id={state}>
        {state === "done" ? (
          <span className="inline-flex items-center gap-2">
            <CheckIcon /> {doneLabel}
          </span>
        ) : state === "busy" ? (
          busyLabel
        ) : (
          label
        )}
      </Swap>
    </button>
  );
}

/** A group without a category: one choice files every movement in it. */
export function TriageGroup({
  group,
  open,
  leaving,
  onToggle,
  today,
  categoryName,
  quick,
  householdId,
  createdBy,
  onOpen,
  onSaved,
  onLeave,
}: {
  group: Group<EngineTx>;
  /** The group being worked on. */
  open: boolean;
  /** Already filed (the screen knows before the reload). */
  leaving: boolean;
  onToggle: () => void;
  today: string;
  categoryName: (id: string) => string;
  /** Quick choices for a transfer (Para o João, Para a Joana, Poupança). */
  quick: { id: string; label: string }[];
  householdId: string;
  createdBy: string | null;
  onOpen: (t: EngineTx) => void;
  onSaved: (s: Saved) => void;
  /** The saved group starts to leave (the next one can open). */
  onLeave: (ids: string[]) => void;
}) {
  const [catId, setCatId] = useState<string | null>(group.suggestion);
  // A rule is only made when asked (and never for transfers: a person's name
  // is in money in and out alike).
  const [applyRule, setApplyRule] = useState(false);
  const [preview, setPreview] = useState<{ keyword: string; matches: number } | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pulse, fire] = usePulse();
  const ids = group.rows.map((r) => r.id);
  useLeave(phase, setPhase, () => onLeave(ids));
  // The saved group stays open with its check, and leaves as a whole.
  const shown = open || phase === "saved" || phase === "gone";
  const actionRef = useActionInReach(open);
  const n = group.rows.length;
  const hasCredits = group.rows.some((r) => r.amount_cents > 0);
  const ruleKeyword = group.keyword && !group.transfer ? group.keyword : "";
  const busy = phase !== "idle";

  // Like the movement sheet: how many movements the word catches today, so a
  // too broad one shows before it files what is to come.
  useEffect(() => {
    if (!applyRule || !ruleKeyword) return;
    setPreview(null);
    let active = true;
    previewKeyword(householdId, ruleKeyword)
      .then((p) => active && setPreview(p))
      .catch(() => active && setPreview("error"));
    return () => {
      active = false;
    };
  }, [applyRule, ruleKeyword, householdId, attempt]);

  // The rule is only saved once the count shown is for this word.
  const previewFresh = preview != null && preview !== "error" && preview.keyword === normalizeKeyword(ruleKeyword);
  const ruleBlocked = applyRule && !!ruleKeyword && !previewFresh;

  async function save(categoryId: string) {
    if (busy) return;
    setPhase("busy");
    setError(null);
    let saved = 0;
    try {
      saved = await setCategoryMany(ids, categoryId);
    } catch (e) {
      setError(errorMessage(e));
      setPhase("idle");
      return;
    }
    const skipped = n - saved;
    let message = `${plural(saved, "movimento guardado", "movimentos guardados")} em ${categoryName(categoryId)}.`;
    if (skipped > 0) {
      message +=
        skipped === 1
          ? " 1 já tinha sido categorizado por um de vocês e ficou como estava."
          : ` ${skipped} já tinham sido categorizados por um de vocês e ficaram como estavam.`;
    }
    let failed: string | undefined;
    if (applyRule && ruleKeyword) {
      try {
        // Only the movements still to come: the past is never re-filed from here.
        await learnKeywordRule({ householdId, keyword: ruleKeyword, categoryId, createdBy, applyToPast: false });
        message += ` Os próximos que contêm “${ruleKeyword}” ficam já nesta categoria.`;
      } catch (e) {
        failed = `Guardei os movimentos, mas a regra para “${ruleKeyword}” falhou: ${errorMessage(e)}`;
      }
    }
    setPhase("saved");
    fire();
    onSaved({ ids, message, error: failed });
  }

  const sub = [
    plural(n, "movimento", "movimentos"),
    group.transfer ? (group.incoming ? "transferência recebida" : "transferência enviada") : null,
    // Open, the suggestion is in the picker itself.
    group.suggestion && !shown ? `sugestão: ${categoryName(group.suggestion)}` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Expand open={!(phase === "gone" || (leaving && phase !== "saved"))}>
      <div className="border-b border-areia/70 dark:border-white/10">
        <GroupHead
          title={group.label}
          sub={sub}
          right={<GroupTotal total={group.totalCents} net={group.netCents} hasCredits={hasCredits} />}
          open={shown}
          onToggle={onToggle}
        />
        <Expand open={shown}>
          <div className="pb-5 space-y-4">
            <TxLines rows={group.rows} today={today} first={3} onOpen={onOpen} />

            {group.transfer && quick.length > 0 && (
              <div>
                {/* A transfer: one tap files the group with that person (or savings). */}
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(quick.length, 3)}, minmax(0, 1fr))` }}>
                  {quick.map((q) => (
                    <button
                      key={q.id}
                      disabled={busy}
                      onClick={() => {
                        setCatId(q.id);
                        void save(q.id);
                      }}
                      className={`btn-ghost min-h-12 px-2 text-sm ${catId === q.id && phase !== "idle" ? "border-tinta dark:border-creme" : ""}`}
                    >
                      <span className="truncate">{q.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <CategoryPicker value={catId} onChange={setCatId} allowNone={false} placeholder="Escolher categoria…" />
              {catId && catId === group.suggestion && (
                <p className="text-xs text-amber-700 dark:text-amber-300">Sugerida pela app. Muda se não for esta.</p>
              )}
            </div>

            {ruleKeyword && (
              <div>
                <Toggle
                  on={applyRule}
                  onChange={setApplyRule}
                  label="Aplicar também aos próximos"
                  sub={`Os próximos que contêm “${ruleKeyword}” ficam nesta categoria.`}
                />
                <Expand open={applyRule}>
                  <p className="pl-9 pt-1 text-xs text-tinta/50 dark:text-creme/50" aria-live="polite">
                    {preview === "error" ? (
                      <>
                        Não consegui contar os movimentos.{" "}
                        <button type="button" className="press font-medium text-petroleo" onClick={() => setAttempt((a) => a + 1)}>
                          Tentar outra vez
                        </button>
                      </>
                    ) : !previewFresh ? (
                      "A contar…"
                    ) : (
                      ruleReach(preview.matches, n)
                    )}
                  </p>
                </Expand>
              </div>
            )}

            {error && <p className="text-sm text-terracota">Não consegui guardar: {error}</p>}

            <div ref={actionRef} className="scroll-mb-40">
              <ConfirmButton
                phase={phase}
                label={n === 1 ? "Guardar" : `Guardar os ${n}`}
                busyLabel="A guardar…"
                doneLabel="Guardado"
                disabled={!catId || ruleBlocked}
                pulse={pulse}
                onClick={() => catId && !ruleBlocked && save(catId)}
              />
            </div>
          </div>
        </Expand>
      </div>
    </Expand>
  );
}

/** Movements the app filed in one category: confirm them all, or open one to change it. */
export function ValidateGroup({
  group,
  name,
  open,
  leaving,
  onToggle,
  today,
  onOpen,
  onSaved,
  onLeave,
}: {
  group: CategoryRows<EngineTx>;
  name: string;
  open: boolean;
  /** Already confirmed (this group or "every group at once"). */
  leaving: boolean;
  onToggle: () => void;
  today: string;
  onOpen: (t: EngineTx) => void;
  onSaved: (s: Saved) => void;
  onLeave: (ids: string[]) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [pulse, fire] = usePulse();
  const ids = group.rows.map((r) => r.id);
  useLeave(phase, setPhase, () => onLeave(ids));
  const shown = open || phase === "saved" || phase === "gone";
  const actionRef = useActionInReach(open);
  const n = group.rows.length;
  const hasCredits = group.rows.some((r) => r.amount_cents > 0);

  async function confirm() {
    if (phase !== "idle") return;
    setPhase("busy");
    setError(null);
    try {
      await confirmSuggested(ids);
    } catch (e) {
      setError(errorMessage(e));
      setPhase("idle");
      return;
    }
    setPhase("saved");
    fire();
    onSaved({ ids, message: `${plural(n, "movimento confirmado", "movimentos confirmados")} em ${name}.` });
  }

  return (
    <Expand open={!(phase === "gone" || (leaving && phase !== "saved"))}>
      <div className="border-b border-areia/70 dark:border-white/10">
        <GroupHead
          title={name}
          sub={`${plural(n, "movimento", "movimentos")}: ${names(group.rows)}`}
          right={<GroupTotal total={group.totalCents} net={group.netCents} hasCredits={hasCredits} />}
          open={shown}
          onToggle={onToggle}
        />
        <Expand open={shown}>
          <div className="pb-5 space-y-3">
            <TxLines rows={group.rows} today={today} first={5} onOpen={onOpen} />
            <p className="text-xs text-tinta/50 dark:text-creme/50">Toca num movimento para o mudar.</p>
            {error && <p className="text-sm text-terracota">Não consegui confirmar: {error}</p>}
            <div ref={actionRef} className="scroll-mb-40">
              <ConfirmButton
                phase={phase}
                label={n === 1 ? "Confirmar" : `Confirmar os ${n}`}
                busyLabel="A confirmar…"
                doneLabel="Confirmado"
                pulse={pulse}
                onClick={confirm}
              />
            </div>
          </div>
        </Expand>
      </div>
    </Expand>
  );
}
