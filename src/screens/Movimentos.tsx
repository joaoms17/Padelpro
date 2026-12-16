import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import { useEngineData } from "@/data/engine";
import { confirmSuggested } from "@/data/transactions";
import { TransactionSheet } from "@/components/TransactionSheet";
import { CheckIcon, TriageGroup, ValidateGroup, type Saved } from "@/components/TriageGroup";
import { Eur, Loading, Num, Segmented } from "@/components/kit";
import { Chevron, CloseIcon, Expand, StepSlide, Swap, useFlip, usePulse } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { EmptyState } from "@/components/ui";
import {
  INCOME_KEYS,
  inScope,
  lineLabel,
  makeClassifier,
  makeResolver,
  monthBreakdown,
  type Area,
  type EngineTx,
  type IncomeKey,
} from "@/lib/month";
import { addMonth } from "@/lib/forecast";
import { formatSigned, monthName, monthTitle } from "@/lib/format";
import { errorMessage } from "@/lib/errors";
import {
  defaultVista,
  groupByCategory,
  groupByDay,
  groupUncategorized,
  inIncomeLine,
  matchesSearch,
  parseVista,
  rowTitle,
  salaryNote,
  salarySplit,
  transferTargets,
  type Vista,
} from "@/lib/triage";
import { isSemCategoria } from "@/lib/semCategoria";
import { makeSuggester } from "@shared/suggest";

const SUGGESTED = new Set(["sugestao", "ai"]);

const AREA_OF: Partial<Record<Vista, Area>> = {
  entradas: "entrada",
  fixas: "fixa",
  dia: "dia",
  trabalho: "trabalho",
  voces: "voces",
  poupanca: "poupanca",
};

// The list's own filters (one at a time), under "Todos".
const LIST_TABS: { value: Vista; label: string }[] = [
  { value: "todos", label: "Tudo" },
  { value: "entradas", label: "Entradas" },
  { value: "fixas", label: "Contas fixas" },
  { value: "dia", label: "Dia a dia" },
  { value: "trabalho", label: "Trabalho da Joana" },
  { value: "voces", label: "Para vocês" },
  { value: "poupanca", label: "Poupança" },
  { value: "pontuais", label: "Pontuais" },
];

type Mode = "categorizar" | "validar" | "lista";
type Notice = { tone: "ok" | "error"; text: string };

const isMonth = (s: string | null): s is string => !!s && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const monthOf = (t: { booking_date: string }) => t.booking_date.slice(0, 7);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const weekdayFmt = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "Hoje", "Ontem", "Quarta, 21 de outubro" (with the year when it isn't this one). */
function dayLabel(iso: string, today: string): string {
  if (iso === today) return "Hoje";
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  if (iso === yesterday) return "Ontem";
  const s = weekdayFmt.format(new Date(`${iso}T00:00:00Z`)).replace("-feira", "");
  const out = s.charAt(0).toUpperCase() + s.slice(1);
  return iso.slice(0, 4) === today.slice(0, 4) ? out : `${out} de ${iso.slice(0, 4)}`;
}

function Tag({ tone = "grey", children }: { tone?: "grey" | "amber"; children: string }) {
  const cls =
    tone === "amber"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
      : "bg-tinta/5 text-tinta/60 dark:bg-white/10 dark:text-creme/60";
  return <span className={`shrink-0 rounded-full px-1.5 py-px text-[11px] leading-4 ${cls}`}>{children}</span>;
}

/**
 * A list whose rows glide to their new place when the order changes (a group
 * that lost a movement moves down). A row that opens, closes or leaves in
 * place moves the others by itself; once that is over the places are read
 * again, so the move is never played a second time.
 */
function FlipList({ children }: { children: (flip: (key: string) => string) => ReactNode }) {
  const ref = useFlip<HTMLDivElement>();
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onEnd = (e: TransitionEvent) => {
      if (e.propertyName === "grid-template-rows") setEpoch((n) => n + 1);
    };
    el.addEventListener("transitionend", onEnd);
    return () => el.removeEventListener("transitionend", onEnd);
  }, [ref]);
  return (
    <div ref={ref} className="border-t border-areia/70 dark:border-white/10">
      {children((k) => `${epoch}:${k}`)}
    </div>
  );
}

/** How many are left, big, with the one sentence that says what they are. */
function Hero({ n, runKey, children }: { n: number; runKey: string; children: ReactNode }) {
  return (
    <div>
      {/* A new view or month starts at its own number; it only runs when you file something. */}
      <div className="font-display text-7xl leading-none">
        <Num key={runKey} value={n} />
      </div>
      <p className="mt-2 text-tinta/70 dark:text-creme/70">{children}</p>
    </div>
  );
}

function MonthStep({ dir, disabled, onClick }: { dir: 1 | -1; disabled: boolean; onClick: () => void }) {
  return (
    <button
      className="press w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-tinta/60 dark:text-creme/60 hover:bg-areia/50 dark:hover:bg-white/5 disabled:opacity-30"
      onClick={onClick}
      disabled={disabled}
      aria-label={dir < 0 ? "Mês anterior" : "Mês seguinte"}
    >
      <Chevron open={false} className={`w-5 h-5 ${dir < 0 ? "rotate-90" : "-rotate-90"}`} />
    </button>
  );
}

/** The place to catalogue: categorize in groups, confirm suggestions, browse. */
export function Movimentos() {
  const { householdId } = useHousehold();
  const { session } = useAuth();
  const { data, error, reload } = useEngineData(householdId);
  const [params, setParams] = useSearchParams();
  const toast = useToast();
  const [editing, setEditing] = useState<EngineTx | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmingAll, setConfirmingAll] = useState<"idle" | "busy" | "done" | "folded">("idle");
  const [allPulse, fireAllPulse] = usePulse();
  // Movements just filed here, before the reload brings them: the count runs
  // down and their group leaves at once.
  const [gone, setGone] = useState<ReadonlySet<string>>(() => new Set());
  // Of those, the ones whose group has left (the next group opens as it goes).
  const [moved, setMoved] = useState<ReadonlySet<string>>(() => new Set());
  // The group that is open: undefined is the first one still to do, null none.
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [monthDir, setMonthDir] = useState<1 | -1>(1);
  const reloadTimer = useRef<number>();
  const allLabel = useRef("");

  const today = data?.ctx.today ?? "";
  const current = today.slice(0, 7);
  const first = (data?.ctx.firstDataDate ?? today).slice(0, 7);
  const mesParam = params.get("mes");
  const allMonths = mesParam === "todos";
  // No future months; an unknown value is this month.
  const mes = isMonth(mesParam) && mesParam <= current ? mesParam : current;
  const vistaParam = parseVista(params.get("vista"));
  const catParam = params.get("cat");
  const linhaParam = (INCOME_KEYS as string[]).includes(params.get("linha") ?? "") ? (params.get("linha") as IncomeKey) : null;
  const q = params.get("q") ?? "";

  const update = (patch: Record<string, string | null>, replace = false) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) {
          if (v == null || v === "") next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace },
    );
  };

  const engine = useMemo(() => {
    if (!data) return null;
    const classify = makeClassifier(data.ctx);
    const resolve = makeResolver(data.ctx.categories);
    const suggester = makeSuggester({ categories: data.allCategories, members: data.members, incomes: data.incomes });
    const counted = (t: EngineTx) => inScope(t, monthOf(t), data.ctx.today);
    // The same rule as Meses' and Este mês' "sem categoria".
    const uncategorized = isSemCategoria;
    const suggested = (t: EngineTx) => !!t.category_id && SUGGESTED.has(t.category_source ?? "");
    const everyMonth = data.txs.filter(counted);
    return {
      classify,
      resolve,
      suggester,
      uncategorized,
      suggested,
      everyToCategorize: everyMonth.filter(uncategorized),
      everyToValidate: everyMonth.filter(suggested),
      quick: transferTargets(data.allCategories, data.members),
    };
  }, [data]);

  // Once the data shows a movement filed, it no longer needs to be held back.
  useEffect(() => {
    if (!engine) return;
    const pending = new Set([...engine.everyToCategorize, ...engine.everyToValidate].map((t) => t.id));
    const prune = (prev: ReadonlySet<string>) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => pending.has(id)));
      return next.size === prev.size ? prev : next;
    };
    setGone(prune);
    setMoved(prune);
  }, [engine]);

  useEffect(() => () => clearTimeout(reloadTimer.current), []);

  // "Confirmados" shows for a moment, then the button folds away with the groups.
  useEffect(() => {
    if (confirmingAll !== "done") return;
    const t = setTimeout(() => setConfirmingAll("folded"), 700);
    return () => clearTimeout(t);
  }, [confirmingAll]);

  const view = useMemo(() => {
    if (!data || !engine) return null;
    const rows = data.txs.filter((t) => (allMonths ? inScope(t, monthOf(t), today) : inScope(t, mes, today)));
    // Apple Pay notes the bank never booked (after 5 days they stop counting).
    const strayApplePay = data.txs.filter(
      (t) => t.source === "applepay" && (allMonths || monthOf(t) === mes) && !inScope(t, monthOf(t), today),
    ).length;
    return {
      rows,
      toCategorize: rows.filter(engine.uncategorized),
      toValidate: rows.filter(engine.suggested),
      breakdown: allMonths ? null : monthBreakdown(data.txs, data.ctx, mes),
      strayApplePay,
    };
  }, [data, engine, allMonths, mes, today]);

  // The months whose salary came with an extra (prémio, subsídio), for linha=extra.
  const extraMonths = useMemo(() => {
    if (!data || !view || linhaParam !== "extra") return new Set<string>();
    if (view.breakdown) return new Set(salarySplit(view.breakdown).extra > 0 ? [mes] : []);
    const months = [...new Set(data.txs.map(monthOf))];
    return new Set(months.filter((m) => salarySplit(monthBreakdown(data.txs, data.ctx, m)).extra > 0));
  }, [data, view, linhaParam, mes]);

  const nCat = view?.toCategorize.length ?? 0;
  const nVal = view?.toValidate.length ?? 0;
  const hasFilter = !!catParam || !!linhaParam || !!q;
  const vista: Vista = vistaParam ?? defaultVista(nCat, nVal, hasFilter);
  const mode: Mode = vista === "categorizar" || vista === "validar" ? vista : "lista";

  // Keep the view the screen opened on (saving the last group shows "Tudo
  // categorizado" instead of jumping to another view).
  useEffect(() => {
    if (data && !vistaParam) update({ vista }, true);
  }, [data, vistaParam]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setNotice(null);
    setChosen(undefined);
    setConfirmingAll("idle");
  }, [vista, mes, allMonths]);

  const triage = useMemo(() => {
    if (!view || !engine) return [];
    if (vista !== "categorizar") return [];
    return groupUncategorized(view.toCategorize, (t) => engine.suggester(t)?.category_id ?? null);
  }, [view, engine, vista]);

  const validate = useMemo(() => {
    if (!view || !engine || vista !== "validar") return [];
    return groupByCategory(view.toValidate, (id) => engine.resolve(id)?.id ?? null);
  }, [view, engine, vista]);

  const pendingValGroups = validate.filter((g) => !g.rows.every((t) => gone.has(t.id))).length;
  // New suggestions came in after "every group at once": it is ready again.
  useEffect(() => {
    if (confirmingAll === "folded" && pendingValGroups > 1) setConfirmingAll("idle");
  }, [confirmingAll, pendingValGroups]);

  const list = useMemo(() => {
    if (!view || !engine || vista === "categorizar" || vista === "validar") return [];
    const area = AREA_OF[vista];
    return view.rows.filter((t) => {
      if (vista === "pontuais" && !t.pontual) return false;
      if (area && engine.classify(t).area !== area) return false;
      if (catParam && engine.resolve(t.category_id)?.id !== catParam) return false;
      // The extra (prémio) came with the salary: the salary movements of a month with one.
      if (linhaParam && !inIncomeLine(engine.classify(t), linhaParam, monthOf(t), extraMonths)) return false;
      return !q || matchesSearch(t.description_raw, q);
    });
  }, [view, engine, vista, catParam, linhaParam, q, extraMonths]);

  if (!data || !engine || !view || !householdId) {
    return (
      <div className="space-y-5 pb-4">
        <h1 className="text-3xl font-display pr-12">Movimentos</h1>
        <Loading error={error} />
      </div>
    );
  }

  const b = view.breakdown;
  const categoryName = (id: string) => engine.resolve(id)?.name ?? "—";
  const left = (rows: EngineTx[]) => rows.filter((t) => !gone.has(t.id)).length;
  const leftCat = left(view.toCategorize);
  const leftVal = left(view.toValidate);
  const isDone = (rows: EngineTx[]) => rows.every((t) => gone.has(t.id));
  const hasLeft = (rows: EngineTx[]) => rows.every((t) => moved.has(t.id));
  const pendingKeys =
    mode === "categorizar"
      ? triage.filter((g) => !hasLeft(g.rows)).map((g) => g.key)
      : validate.filter((g) => !hasLeft(g.rows)).map((g) => g.categoryId);
  const openKey = chosen === null ? null : chosen && pendingKeys.includes(chosen) ? chosen : (pendingKeys[0] ?? null);
  const toggle = (key: string) => setChosen(key === openKey ? null : key);

  // The reload waits for the group to leave, so nothing jumps under the finger.
  const reloadSoon = () => {
    clearTimeout(reloadTimer.current);
    reloadTimer.current = window.setTimeout(() => void reload(), 800);
  };

  const onSaved = (s: Saved) => {
    setGone((prev) => new Set([...prev, ...s.ids]));
    setNotice(s.error ? { tone: "error", text: s.error } : null);
    toast({ message: s.message });
    reloadSoon();
  };
  const onLeave = (ids: string[]) => setMoved((prev) => new Set([...prev, ...ids]));

  async function confirmAll() {
    if (!view || confirmingAll !== "idle") return;
    const ids = view.toValidate.filter((t) => !gone.has(t.id)).map((t) => t.id);
    setConfirmingAll("busy");
    setNotice(null);
    try {
      await confirmSuggested(ids);
    } catch (e) {
      setNotice({ tone: "error", text: `Não consegui confirmar: ${errorMessage(e)}` });
      setConfirmingAll("idle");
      return;
    }
    setConfirmingAll("done");
    fireAllPulse();
    setGone((prev) => new Set([...prev, ...ids]));
    onLeave(ids);
    toast({ message: `${plural(ids.length, "movimento confirmado", "movimentos confirmados")}.` });
    reloadSoon();
  }

  const chooseVista = (v: Vista) => update({ vista: v, cat: null, linha: null });
  const chooseMode = (m: Mode) => {
    if (m === "lista") {
      if (mode !== "lista") chooseVista("todos");
    } else chooseVista(m);
  };
  const goMonth = (m: string | null, dir: 1 | -1) => {
    setMonthDir(dir);
    update({ mes: m });
  };
  const otherMonths = (n: number, total: number) =>
    !allMonths &&
    total > n && (
      <button className="press text-sm font-medium text-petroleo" onClick={() => goMonth("todos", 1)}>
        Ver todos os meses ({total})
      </button>
    );
  const monthWord = allMonths ? null : monthName(mes);
  const runKey = `${vista}:${allMonths ? "todos" : mes}`;
  // Only the income line is filtered (no search, category or other area on top).
  const lineOnly = !q && !catParam && (vista === "todos" || vista === "entradas");
  // The salary list's total is the whole movement: say how Meses split it.
  const salaryLine =
    (linhaParam === "ordenado" || linhaParam === "extra") && lineOnly
      ? b
        ? salaryNote(linhaParam, salarySplit(b), list.length)
        : linhaParam === "extra"
          ? "O extra veio junto com o ordenado: estes são os movimentos do ordenado dos meses com extra."
          : null
      : null;
  const scopeWord = allMonths ? "" : ` em ${monthWord}`;

  const modeTabs: { value: Mode; label: ReactNode }[] = [
    ...(nCat > 0 || vista === "categorizar"
      ? [{ value: "categorizar" as const, label: <>Por categorizar <span className="tnum opacity-70">{leftCat}</span></> }]
      : []),
    ...(nVal > 0 || vista === "validar"
      ? [{ value: "validar" as const, label: <>Por validar <span className="tnum opacity-70">{leftVal}</span></> }]
      : []),
    { value: "lista", label: "Todos" },
  ];

  // While "every group at once" folds away (one group left), it keeps the words it had.
  if (pendingValGroups > 1) allLabel.current = `Confirmar os ${leftVal} de uma vez`;
  const allState = confirmingAll === "folded" ? "done" : confirmingAll;

  return (
    <div className="space-y-5 pb-4">
      <h1 className="text-3xl font-display pr-12">Movimentos</h1>

      {/* Month: a later one comes in from the right, an earlier one from the left. */}
      <div className="flex items-center justify-between gap-2 -mx-1">
        {allMonths ? (
          <span className="w-10" />
        ) : (
          <MonthStep dir={-1} disabled={mes <= first} onClick={() => goMonth(addMonth(mes, -1), -1)} />
        )}
        <div className="min-w-0 flex-1 overflow-hidden">
          <StepSlide step={allMonths ? "todos" : mes} dir={monthDir} className="text-center">
            <div className="font-display text-xl leading-tight">{allMonths ? "Todos os meses" : monthTitle(mes)}</div>
            {b ? (
              <div className="flex justify-center gap-4 text-xs text-tinta/60 dark:text-creme/60">
                <span>
                  Entrou <Eur cents={b.entrou} />
                </span>
                <span>
                  Saiu <Eur cents={b.casa + b.voces + b.semSaiu} />
                </span>
              </div>
            ) : (
              <button className="press text-xs font-medium text-petroleo" onClick={() => goMonth(null, -1)}>
                Voltar a {monthName(current)}
              </button>
            )}
          </StepSlide>
        </div>
        {allMonths ? (
          <span className="w-10" />
        ) : (
          <MonthStep dir={1} disabled={mes >= current} onClick={() => goMonth(addMonth(mes, 1), 1)} />
        )}
      </div>

      {/* Views: what is still to do, or the list (with its own filters). */}
      <div className="space-y-2">
        {modeTabs.length > 1 && <Segmented label="Vista" options={modeTabs} value={mode} onChange={chooseMode} />}
        {mode === "lista" && <Segmented label="Filtrar a lista" scroll options={LIST_TABS} value={vista} onChange={chooseVista} />}
      </div>

      {error && <p className="text-sm text-terracota">Não consegui atualizar: {error}</p>}
      {notice && (
        <div
          className={`flex items-start justify-between gap-3 rounded-2xl pl-4 pr-1.5 py-1.5 text-sm ${
            notice.tone === "ok" ? "bg-petroleo/10 text-petroleo" : "bg-terracota/10 text-terracota"
          }`}
          role="alert"
        >
          <span className="min-w-0 py-1.5">{notice.text}</span>
          <button className="press shrink-0 w-9 h-9 flex items-center justify-center rounded-full" onClick={() => setNotice(null)} aria-label="Fechar">
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>
      )}

      {vista === "categorizar" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <Hero n={leftCat} runKey={runKey}>
              {leftCat === 0
                ? allMonths
                  ? "Todos os movimentos têm categoria."
                  : `Todos os movimentos de ${monthWord} têm categoria.`
                : `${leftCat === 1 ? "movimento" : "movimentos"}${allMonths ? "" : ` de ${monthWord}`} sem categoria.`}
            </Hero>
            {triage.length > 0 && (
              <p className="text-sm text-tinta/50 dark:text-creme/50">Uma categoria chega para o grupo inteiro.</p>
            )}
            {otherMonths(nCat, engine.everyToCategorize.filter((t) => !gone.has(t.id)).length)}
          </div>
          {triage.length > 0 && (
            <FlipList>
              {(flip) =>
                triage.map((g) => (
                  <div key={`${allMonths ? "todos" : mes}:${g.key}:${g.rows.length}:${g.rows[0]?.id}`} data-flip={flip(g.key)}>
                    <TriageGroup
                      group={g}
                      open={openKey === g.key}
                      leaving={isDone(g.rows)}
                      onToggle={() => toggle(g.key)}
                      today={today}
                      categoryName={categoryName}
                      quick={engine.quick}
                      householdId={householdId}
                      createdBy={session?.user.id ?? null}
                      onOpen={setEditing}
                      onSaved={onSaved}
                      onLeave={onLeave}
                    />
                  </div>
                ))
              }
            </FlipList>
          )}
        </div>
      )}

      {vista === "validar" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <Hero n={leftVal} runKey={runKey}>
              {leftVal === 0
                ? `Não há sugestões da app por confirmar${scopeWord}.`
                : `${leftVal === 1 ? "movimento" : "movimentos"}${allMonths ? "" : ` de ${monthWord}`} com a categoria sugerida pela app.`}
            </Hero>
            {otherMonths(nVal, engine.everyToValidate.filter((t) => !gone.has(t.id)).length)}
          </div>
          {validate.length > 0 && (
            <FlipList>
              {(flip) =>
                validate.map((g) => (
                  <div key={`${allMonths ? "todos" : mes}:${g.categoryId}:${g.rows.length}:${g.rows[0]?.id}`} data-flip={flip(g.categoryId)}>
                    <ValidateGroup
                      group={g}
                      name={categoryName(g.categoryId)}
                      open={openKey === g.categoryId}
                      leaving={isDone(g.rows)}
                      onToggle={() => toggle(g.categoryId)}
                      today={today}
                      onOpen={setEditing}
                      onSaved={onSaved}
                      onLeave={onLeave}
                    />
                  </div>
                ))
              }
            </FlipList>
          )}
          {/* Every group at once (with a single group, its own button does it). */}
          <Expand open={pendingValGroups > 1 || confirmingAll === "done"}>
            <button
              className={`btn-ghost w-full min-h-12 ${allPulse}`}
              onClick={confirmAll}
              aria-disabled={confirmingAll !== "idle"}
            >
              <Swap id={allState}>
                {allState === "done" ? (
                  <span className="inline-flex items-center gap-2">
                    <CheckIcon /> Confirmados
                  </span>
                ) : allState === "busy" ? (
                  "A confirmar…"
                ) : (
                  allLabel.current
                )}
              </Swap>
            </button>
          </Expand>
        </div>
      )}

      {mode === "lista" && (
        <div className="space-y-4">
          {(catParam || linhaParam) && (
            <div className="flex flex-wrap gap-2">
              {catParam && (
                <button
                  className="press inline-flex items-center gap-1.5 rounded-full bg-tinta text-creme dark:bg-creme dark:text-tinta pl-3 pr-2 py-1.5 text-sm"
                  onClick={() => update({ cat: null })}
                  aria-label={`Tirar o filtro ${categoryName(catParam)}`}
                >
                  {categoryName(catParam)} <CloseIcon className="w-4 h-4" />
                </button>
              )}
              {linhaParam && (
                <button
                  className="press inline-flex items-center gap-1.5 rounded-full bg-tinta text-creme dark:bg-creme dark:text-tinta pl-3 pr-2 py-1.5 text-sm"
                  onClick={() => update({ linha: null })}
                  aria-label={`Tirar o filtro ${lineLabel(linhaParam, allMonths ? current : mes)}`}
                >
                  {lineLabel(linhaParam, allMonths ? current : mes)} <CloseIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
          <input
            className="input"
            type="search"
            placeholder="Pesquisar na descrição…"
            aria-label="Pesquisar na descrição"
            value={q}
            onChange={(e) => update({ q: e.target.value }, true)}
          />
          {list.length === 0 ? (
            linhaParam === "extra" && lineOnly ? (
              <EmptyState title={`Nenhum prémio ou subsídio veio com o ordenado${scopeWord}.`} />
            ) : (
              <EmptyState
                title={q || hasFilter ? "Nenhum movimento tem estes filtros." : `Não há movimentos${scopeWord}.`}
              />
            )
          ) : (
            <>
              <div className="space-y-1 text-sm text-tinta/60 dark:text-creme/60">
                <p>
                  {plural(list.length, "movimento", "movimentos")}, no total de{" "}
                  <span className="tnum font-medium text-tinta dark:text-creme">
                    {formatSigned(list.reduce((a, t) => a + t.amount_cents, 0))}
                  </span>
                </p>
                {salaryLine && <p className="text-xs">{salaryLine}</p>}
              </div>
              <div className="space-y-5">
                {groupByDay(list.slice().reverse()).map(([day, rows]) => (
                  <section key={day}>
                    <h2 className="text-sm font-semibold font-sans text-tinta/60 dark:text-creme/60">{dayLabel(day, today)}</h2>
                    <div className="divide-y divide-areia/70 dark:divide-white/10">
                      {rows.map((t) => (
                        <TxRow key={t.id} t={t} name={t.category_id ? categoryName(t.category_id) : null} onOpen={setEditing} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {view.strayApplePay > 0 && (
        <p className="text-xs text-tinta/50 dark:text-creme/50">
          {view.strayApplePay === 1
            ? "1 nota do Apple Pay sem par no banco (não conta)."
            : `${view.strayApplePay} notas do Apple Pay sem par no banco (não contam).`}
        </p>
      )}

      <TransactionSheet tx={editing} onClose={() => setEditing(null)} onSaved={reload} members={data.members} />
    </div>
  );
}

function TxRow({ t, name, onOpen }: { t: EngineTx & { merchant_clean?: string | null }; name: string | null; onOpen: (t: EngineTx) => void }) {
  const credit = t.amount_cents > 0;
  return (
    <button onClick={() => onOpen(t)} className="press-row w-full flex items-center justify-between gap-3 py-3 text-left">
      <div className="min-w-0">
        <div className="font-medium truncate">{t.merchant_clean || rowTitle(t.description_raw) || "Movimento"}</div>
        <div className="flex items-center gap-1.5 min-w-0 text-xs text-tinta/50 dark:text-creme/50">
          {name ? <span className="truncate">{name}</span> : <span className="truncate text-terracota font-medium">Por categorizar</span>}
          {name && SUGGESTED.has(t.category_source ?? "") && <Tag tone="amber">sugestão</Tag>}
          {t.pontual && <Tag>pontual</Tag>}
          {t.source === "applepay" && <Tag tone="amber">Apple Pay pendente</Tag>}
        </div>
      </div>
      <div className={`tnum shrink-0 ${credit ? "text-petroleo" : ""}`}>{formatSigned(t.amount_cents)}</div>
    </button>
  );
}
