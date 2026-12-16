import { useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { CategoryPicker } from "./CategoryPicker";
import { Skeleton } from "./kit";
import { Expand, Swap, usePulse } from "./motion";
import { useToast } from "./Toast";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import { restoreFiling, setCategory, setNote, setPontual } from "@/data/transactions";
import { learnKeywordRule, previewKeyword } from "@/data/rules";
import { supabase } from "@/lib/supabase";
import { displayMerchant, isUsableKeyword, normalizeKeyword, suggestRuleKeyword } from "@shared/categorize";
import { isTransfer, type SuggestMember } from "@shared/suggest";
import { rowTitle, transferTargets } from "@/lib/triage";
import { formatSigned, formatDate } from "@/lib/format";
import { errorMessage } from "@/lib/errors";
import type { TransactionSource } from "@/lib/types";
import type { FilingChange } from "@/lib/restore";

/** What the sheet needs of a movement (an engine row or a full Transaction). */
export interface SheetTx {
  id: string;
  booking_date: string;
  amount_cents: number;
  description_raw: string | null;
  category_id: string | null;
  category_source?: string | null;
  pontual?: boolean | null;
  /** undefined: not loaded (the sheet reads it). */
  note?: string | null;
  source: TransactionSource;
  merchant_clean?: string | null;
}

const SUGGESTED = new Set(["sugestao", "ai"]);

const ORIGIN: Record<string, string> = {
  banco: "Banco",
  applepay: "Apple Pay (ainda sem par no banco)",
  extrato: "Extrato importado",
  manual: "Manual",
};

/**
 * An on/off line (a whole row to tap): the box turns into a check, and back,
 * with a short crossfade instead of a jump.
 */
export function Toggle({
  on,
  onChange,
  label,
  sub,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="press-row w-full min-h-11 flex items-start gap-3 py-2 text-left select-none"
    >
      <Swap id={on} className="shrink-0 mt-px">
        {on ? (
          <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden>
            <rect x="2" y="2" width="20" height="20" rx="6" style={{ fill: "rgb(var(--petroleo))" }} />
            <path
              d="m7 12.5 3.2 3.2L17 9"
              fill="none"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="stroke-creme dark:stroke-tinta"
            />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="w-6 h-6 text-tinta/30 dark:text-creme/30" aria-hidden>
            <rect x="3" y="3" width="18" height="18" rx="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
        )}
      </Swap>
      <span className="min-w-0 flex-1 pt-0.5">
        <span className="block text-sm">{label}</span>
        {sub && <span className="block text-xs text-tinta/60 dark:text-creme/50 break-words">{sub}</span>}
      </span>
    </button>
  );
}

/** A quick choice (Para o João…): the one picked is filled and pulses. */
function QuickPick({ active, onPick, children }: { active: boolean; onPick: () => void; children: ReactNode }) {
  const [pulse, fire] = usePulse();
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        onPick();
        fire();
      }}
      className={`press min-h-10 rounded-full px-3.5 py-2 text-sm border ${pulse} ${
        active
          ? "bg-tinta text-creme border-tinta dark:bg-creme dark:text-tinta dark:border-creme"
          : "border-areia dark:border-white/10 text-tinta/70 dark:text-creme/70"
      }`}
    >
      {children}
    </button>
  );
}

export function TransactionSheet({
  tx,
  onClose,
  onSaved,
  onRestored,
  members = [],
}: {
  tx: SheetTx | null;
  onClose: () => void;
  /** After a save, and after its "Anular" (reload what is shown). */
  onSaved: () => void | Promise<void>;
  /** "Anular" put these movements back as they were (before onSaved runs). */
  onRestored?: (ids: string[]) => void;
  /** For the quick "Para o João / Para a Joana" buttons on a transfer. */
  members?: SuggestMember[];
}) {
  const { session } = useAuth();
  const { householdId, categories, categoriesById } = useHousehold();
  const toast = useToast();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pontual, setPontualOn] = useState(false);
  const [note, setNoteText] = useState("");
  // The stored note and clean name (read from the database when the row given has none).
  const [stored, setStored] = useState<{ note: string; merchant: string | null } | null>(null);
  const [applyAlways, setApplyAlways] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [preview, setPreview] = useState<{ keyword: string; matches: number; willChange: number } | "error" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The sheet keeps the last movement while it slides away.
  const [shown, setShown] = useState<SheetTx | null>(tx);

  // Set before the sheet is drawn, so it never shows the last movement's choices.
  useLayoutEffect(() => {
    if (!tx) return;
    setShown(tx);
    setCategoryId(tx.category_id ?? null);
    setPontualOn(!!tx.pontual);
    setApplyAlways(false);
    setKeyword(suggestRuleKeyword(tx.description_raw ?? null));
    setPreview(null);
    setError(null);
    if (tx.note !== undefined) {
      setStored({ note: tx.note ?? "", merchant: tx.merchant_clean ?? null });
      setNoteText(tx.note ?? "");
      return;
    }
    // An engine row has no note: read it, so typing one never wipes the old one.
    setStored(null);
    setNoteText("");
    let active = true;
    supabase
      .from("transactions")
      .select("id, note, merchant_clean")
      .eq("id", tx.id)
      .limit(1)
      .then(({ data, error: e }) => {
        if (!active) return;
        const row = ((data ?? []) as { id: string; note: string | null; merchant_clean: string | null }[]).find((r) => r.id === tx.id);
        if (e || !row) {
          setStored({ note: "", merchant: null });
          return;
        }
        setStored({ note: row.note ?? "", merchant: row.merchant_clean });
        setNoteText(row.note ?? "");
      });
    return () => {
      active = false;
    };
  }, [tx]);

  // Live count of the movements the keyword catches (debounced). The preview
  // records which keyword it is for, so a stale count is never shown/saved.
  useEffect(() => {
    if (!applyAlways || !householdId) return;
    setPreview(null);
    if (!isUsableKeyword(keyword)) return;
    let active = true;
    const t = setTimeout(() => {
      previewKeyword(householdId, keyword)
        .then((p) => active && setPreview(p))
        .catch(() => active && setPreview("error"));
    }, 350);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [applyAlways, keyword, householdId]);

  const quick = useMemo(() => transferTargets(categories, members), [categories, members]);

  const t = tx ?? shown;
  if (!t) return null;

  const merchant = stored?.merchant || t.merchant_clean || displayMerchant(t.description_raw);
  const title = stored?.merchant || t.merchant_clean || rowTitle(t.description_raw) || "Movimento";
  const credit = t.amount_cents > 0;
  const suggested = !!t.category_id && SUGGESTED.has(t.category_source ?? "");
  const categoryChanged = categoryId !== (t.category_id ?? null);
  const pontualChanged = pontual !== !!t.pontual;
  // "Aplicar sempre" when choosing (or confirming a suggested) category.
  const canRule = !!categoryId && !!merchant && (categoryChanged || suggested);
  // "Aplicar sempre" is only saved once the count shown is for this keyword.
  const previewFresh = preview != null && preview !== "error" && preview.keyword === normalizeKeyword(keyword);
  const ruleBlocked = applyAlways && canRule && (!isUsableKeyword(keyword) || !previewFresh);
  const current = t.category_id ? categoriesById.get(t.category_id) : undefined;
  const nameOf = (id: string | null) => (id ? categoriesById.get(id)?.name ?? "outra categoria" : null);

  async function save() {
    if (!tx) return;
    setBusy(true);
    setError(null);
    const filed = categoryChanged || (suggested && !!categoryId);
    const ruled = applyAlways && canRule && !!categoryId && !!householdId;
    const noteChanged = !!stored && note !== stored.note;
    // "Anular" only when the category is all this save changed and its old
    // value is known: a rule also files other movements (and the past ones,
    // here), and a note or Pontual has no safe way back.
    const undo =
      filed && !ruled && !pontualChanged && !noteChanged && tx.category_source !== undefined
        ? undoFiling(tx.id, [
            { id: tx.id, before: { category_id: tx.category_id ?? null, category_source: tx.category_source ?? null }, after_category_id: categoryId },
          ])
        : undefined;
    try {
      // A new category, or saving a suggested one (confirms it), makes it the
      // couple's own; changing only the note or Pontual leaves it as it was.
      if (filed) await setCategory(tx.id, categoryId);
      if (ruled && categoryId && householdId) {
        await learnKeywordRule({
          householdId,
          keyword,
          categoryId,
          createdBy: session?.user.id ?? null,
          applyToPast: true,
        });
      }
      if (pontualChanged) await setPontual(tx.id, pontual);
      if (noteChanged) await setNote(tx.id, note);
      await onSaved();
      onClose();
      let message = !filed
        ? `${title} guardado.`
        : categoryChanged
          ? categoryId
            ? `${title} ficou em ${nameOf(categoryId)}.`
            : `${title} ficou sem categoria.`
          : `${title} confirmado em ${nameOf(categoryId)}.`;
      if (ruled) message += ` Os movimentos que contêm «${keyword.trim()}» vão também para lá.`;
      toast({ message, action: undo && { label: "Anular", onClick: undo } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  /** Puts the category back as it was, once, unless it was changed again since. */
  function undoFiling(id: string, changes: FilingChange[]) {
    const name = title;
    let used = false;
    return async () => {
      if (used) return;
      used = true;
      try {
        const n = await restoreFiling(changes);
        if (n > 0) onRestored?.([id]);
        await onSaved();
        if (n === 0) toast({ message: `${name} foi mudado entretanto e ficou como estava.` });
      } catch (e) {
        toast({ message: `Não consegui anular: ${errorMessage(e)}` });
      }
    };
  }

  const keywordHint = !isUsableKeyword(keyword)
    ? "Escreve uma parte da descrição com pelo menos 3 letras (sem códigos)."
    : preview === "error"
      ? "Não consegui contar os movimentos. Tenta outra vez."
      : !previewFresh
        ? "A contar…"
        : `Apanha ${preview.matches} movimento${preview.matches === 1 ? "" : "s"}` +
          (preview.willChange > 0
            ? `, e ${preview.willChange} passa${preview.willChange === 1 ? "" : "m"} a esta categoria`
            : "") +
          ". Os que categorizaste à mão ficam como estão.";

  return (
    <Sheet open={!!tx} onClose={onClose} title="Movimento">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-areia/70 dark:border-white/10">
          <div className="min-w-0">
            <div className="text-lg font-medium leading-snug break-words">{title}</div>
            {t.description_raw && t.description_raw !== title && (
              <div className="text-xs text-tinta/60 dark:text-creme/50 break-words">{t.description_raw}</div>
            )}
            <div className="mt-1 text-sm text-tinta/60 dark:text-creme/50">
              {formatDate(t.booking_date)}, {ORIGIN[t.source] ?? t.source}
            </div>
          </div>
          <div className={`shrink-0 text-2xl font-display tnum ${credit ? "text-petroleo" : ""}`}>{formatSigned(t.amount_cents)}</div>
        </div>

        {isTransfer(t.description_raw) && quick.length > 0 && (
          <div>
            <div className="label">É uma transferência:</div>
            <div className="flex flex-wrap gap-2">
              {quick.map((q) => (
                <QuickPick key={q.id} active={categoryId === q.id} onPick={() => setCategoryId(q.id)}>
                  {q.label}
                </QuickPick>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className="label" htmlFor="tx-cat">Categoria</label>
          <CategoryPicker id="tx-cat" value={categoryId} onChange={setCategoryId} />
          {suggested && !categoryChanged && (
            <p className="mt-1.5 text-xs text-amber-800 dark:text-amber-300">Sugerida pela app. Guarda para confirmar.</p>
          )}
          {credit && (
            <p className="mt-1.5 text-xs text-tinta/60 dark:text-creme/50">Devolução de uma compra? Põe na categoria da compra.</p>
          )}
        </div>

        <div className="space-y-1">
          <Expand open={canRule}>
            <Toggle on={applyAlways} onChange={setApplyAlways} label="Aplicar sempre a movimentos que contêm…" />
            <Expand open={applyAlways}>
              <div className="pl-9 pt-1 pb-2 space-y-1">
                <input
                  className="input"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="ex.: amazon"
                  aria-label="Texto que a descrição tem de conter"
                />
                <p className="text-xs text-tinta/60 dark:text-creme/50" aria-live="polite">
                  {keywordHint}
                </p>
              </div>
            </Expand>
          </Expand>

          <Toggle
            on={pontual}
            onChange={setPontualOn}
            label="Pontual"
            sub="Não conta para as médias nem para o plano."
          />
        </div>

        <div>
          <label className="label" htmlFor="tx-note">Nota</label>
          {stored ? (
            <input
              id="tx-note"
              className="input"
              placeholder="Opcional"
              value={note}
              onChange={(e) => setNoteText(e.target.value)}
            />
          ) : (
            <Skeleton className="h-[3.125rem] w-full rounded-2xl" />
          )}
        </div>

        {error && <p className="text-sm text-terracota">Não consegui guardar: {error}</p>}

        <div className="space-y-2">
          <button className="btn-primary w-full min-h-12" disabled={busy || ruleBlocked} onClick={save}>
            <Swap id={busy}>{busy ? "A guardar…" : "Guardar"}</Swap>
          </button>
          {current && <p className="text-center text-xs text-tinta/60 dark:text-creme/50">Atual: {current.name}</p>}
        </div>
      </div>
    </Sheet>
  );
}
