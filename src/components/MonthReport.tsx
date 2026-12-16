import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { displayMerchant } from "@shared/categorize";
import { setPontual } from "@/data/transactions";
import { useDuetMonth, type DuetMonth } from "@/data/duet";
import { rowTitle } from "@/lib/triage";
import type { EngineData } from "@/data/engine";
import { errorMessage } from "@/lib/errors";
import { formatEuros, monthName } from "@/lib/format";
import {
  balanceEnds,
  casaArrendada,
  dayShort,
  expectedByLine,
  howItCame,
  incomeFirstSeen,
  incomeTag,
  mesadaStatus,
  missingIncomes,
  type IncomeTag,
} from "@/lib/meses";
import {
  JOANA_FROM,
  lineLabel,
  makeResolver,
  METHOD_LABELS,
  pontualCandidates,
  topMerchants,
  type CategoryLine,
  type EngineTx,
  type Method,
  type MonthBreakdown,
} from "@/lib/month";
import { modelMonth, planMesada } from "@/lib/plan";
import { semCategoria, semCategoriaBanner } from "@/lib/semCategoria";
import type { MonthsView } from "@/lib/view";
import { AREA_COLORS, Eur, Fold, Pill, Section, StackedBar } from "./kit";
import { Chevron, EASE, Expand, reducedMotion, Swap, useFlip, usePulse } from "./motion";
import { useToast } from "./Toast";
import { JoanaDuetCard } from "./JoanaDuetCard";

export type ReportMode = "real" | "modelo";

const muted = "text-tinta/60 dark:text-creme/50";
const soft = "text-tinta/70 dark:text-creme/70";
const LIST = "divide-y divide-areia/70 dark:divide-white/10";
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const txDesc = (t: Pick<EngineTx, "description_raw"> | undefined) => (t ? displayMerchant(t.description_raw) || t.description_raw || "—" : "—");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The month's details come in from the side they are on: a later month from
 * the right, an earlier one from the left. Nothing is rebuilt, so the folds
 * stay as they were and every amount runs from the last month's value.
 */
function useMonthSlide(month: string, dir: 1 | -1) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(month);
  useLayoutEffect(() => {
    if (last.current === month) return;
    last.current = month;
    const el = ref.current;
    if (!el || typeof el.animate !== "function" || reducedMotion()) return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: "none" }], { duration: 300, easing: EASE });
  }, [month, dir]);
  return ref;
}

/** Label … amount; unlike kit's Row the sub-line wraps (it says how). */
function Line({
  label,
  sub,
  right,
  strong = false,
  to,
  onClick,
  open,
  dense = false,
  children,
}: {
  label: ReactNode;
  sub?: ReactNode;
  right: ReactNode;
  strong?: boolean;
  to?: string;
  onClick?: () => void;
  /** A row that opens: its chevron turns. */
  open?: boolean;
  /** Tighter, for the lines under the big number. */
  dense?: boolean;
  children?: ReactNode;
}) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className={`block truncate ${strong ? "font-semibold" : ""}`}>{label}</span>
        {sub && <span className={`block text-xs ${muted} break-words`}>{sub}</span>}
      </span>
      <span className={`shrink-0 text-right tnum ${strong ? "font-semibold" : ""}`}>{right}</span>
      {open != null && <Chevron open={open} className="mt-0.5 w-4 h-4 text-tinta/60 dark:text-creme/50" />}
    </>
  );
  const cls = `flex items-start justify-between gap-3 ${dense ? "py-1.5" : "py-2.5"}`;
  return (
    <div>
      {to ? (
        <Link to={to} className={`${cls} press-row`}>
          {inner}
        </Link>
      ) : onClick ? (
        <button onClick={onClick} aria-expanded={open} className={`${cls} press-row w-full text-left`}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
      {children}
    </div>
  );
}

function Tag({ tag }: { tag: IncomeTag }) {
  const cls = {
    ok: "text-petroleo",
    warn: "text-amber-800 dark:text-amber-300",
    info: "text-tinta/60 dark:text-creme/60",
  }[tag.tone];
  return <span className={`font-medium ${cls}`}>{tag.text}</span>;
}

/** The app's one look for "go and do this": a semibold text link, 40px tall. */
const ACTION = "press shrink-0 inline-flex items-center min-h-10 text-sm font-semibold text-petroleo dark:text-petroleo";

/**
 * Something to do about the month, with its action as a text link. `warn`
 * (the totals are incomplete) sits on amber; otherwise it is a plain line.
 */
function Banner({ children, to, action, warn = false }: { children: ReactNode; to: string; action: string; warn?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 ${warn ? "rounded-2xl bg-amber-500/10 pl-4 pr-3 py-2" : ""}`}>
      <p className={`text-sm min-w-0 ${warn ? "text-amber-800 dark:text-amber-200" : soft}`}>{children}</p>
      <Link to={to} className={ACTION}>
        {action}
      </Link>
    </div>
  );
}

function StatusPill({ b, firstDataDate }: { b: MonthBreakdown; firstDataDate: string | null }) {
  if (b.status === "completo") return <Pill tone="green">Mês completo</Pill>;
  // The banner right under it says how many and links to them.
  if (b.status === "provisorio") return <Pill tone="amber">Provisório</Pill>;
  if (b.status === "a_decorrer") return <Pill>A decorrer</Pill>;
  const since = firstDataDate ? `, dados desde ${Number(firstDataDate.slice(8, 10))} ${monthName(firstDataDate.slice(0, 7)).slice(0, 3)}` : "";
  return <Pill>Mês incompleto{since}</Pill>;
}

/**
 * One month, clearly: how much was left over first (the one big number),
 * then how much came in and how, how much went out and where. "Com o modelo"
 * redoes it as if the plan were in place.
 */
export function MonthReport({
  data,
  view,
  month,
  mode,
  semPontuais,
  reload,
  dir = 1,
  reveal = false,
  controls,
}: {
  data: EngineData;
  view: MonthsView;
  month: string;
  mode: ReportMode;
  /** Use the month without its one-off movements. */
  semPontuais: boolean;
  reload: () => Promise<void>;
  /** 1: came from an earlier month (slides in from the right); -1: from a later one. */
  dir?: 1 | -1;
  /** Uncover the big number (only when it first arrives). */
  reveal?: boolean;
  /** The month's view switches (Como foi / Com o modelo, Sem pontuais), under the big number. */
  controls?: ReactNode;
}) {
  const real = view.real.get(month)!;
  const sp = view.semPontuais.get(month)!;
  // The model always works without the one-offs; so do the details under it.
  const b = mode === "modelo" || semPontuais ? sp : real;
  const resolve = useMemo(() => makeResolver(data.allCategories), [data]);
  const txById = useMemo(() => new Map(data.txs.map((t) => [t.id, t])), [data]);
  const hasPontuais = real.pontualIn + real.pontualOut > 0;
  // Counted as Movimentos lists them ("Por categorizar"), which the banner opens.
  const sem = useMemo(() => {
    const rows = semCategoria(data.txs, month);
    const unknown = new Set(real.semIds);
    return {
      n: rows.length,
      cents: rows.reduce((a, t) => a + Math.abs(t.amount_cents), 0),
      unknown: rows.filter((t) => unknown.has(t.id)).length,
    };
  }, [data, month, real]);
  const q = (vista: string) => `/movimentos?mes=${month}&vista=${vista}`;
  // What Joana received on Duet this month (the model counts all of it).
  const duet = useDuetMonth(month);
  const slide = useMonthSlide(month, dir);

  return (
    <div className="space-y-8">
      <Hero
        mode={mode}
        b={b}
        sp={sp}
        real={real}
        data={data}
        view={view}
        month={month}
        semPontuais={semPontuais}
        hasPontuais={hasPontuais}
        duet={duet}
        reveal={reveal}
        controls={controls}
      />

      <div ref={slide} className="space-y-8">
        {(sem.n > 0 || real.porValidar > 0) && (
          <div className="space-y-2">
            {sem.n > 0 && (
              <Banner warn to={q("categorizar")} action="Categorizar">
                {semCategoriaBanner(sem.n, sem.cents, sem.unknown)}
              </Banner>
            )}
            {real.porValidar > 0 && (
              <Banner to={q("validar")} action="Confirmar">
                {plural(real.porValidar, "movimento", "movimentos")} com a categoria sugerida pela app, por confirmar.
              </Banner>
            )}
          </div>
        )}
        <PontualSuggestions data={data} real={real} reload={reload} />

        {mode === "real" && <Entradas b={b} data={data} month={month} duet={duet} />}

        <ParaOndeFoi b={b} data={data} month={month} txById={txById} />

        <div className="border-t border-areia/70 dark:border-white/10">
          <ComoSaiu metodo={b.metodo} />
          <Maiores b={b} categoryName={(id) => resolve(id)?.name ?? "Sem categoria"} reload={reload} />
        </div>

        <Link to={q("todos")} className="press-row flex min-h-12 items-center justify-center text-sm font-medium text-petroleo">
          Ver os {real.txCount} movimentos de {monthName(month)}
        </Link>
      </div>
    </div>
  );
}

// ── The big number: what was left over ──────────────────────────────────────

function Hero({
  mode,
  b,
  sp,
  real,
  data,
  view,
  month,
  semPontuais,
  hasPontuais,
  duet,
  reveal,
  controls,
}: {
  mode: ReportMode;
  b: MonthBreakdown;
  sp: MonthBreakdown;
  real: MonthBreakdown;
  data: EngineData;
  view: MonthsView;
  month: string;
  semPontuais: boolean;
  hasPontuais: boolean;
  duet: DuetMonth | null;
  reveal: boolean;
  controls?: ReactNode;
}) {
  // With the model Joana puts in all she received on Duet; while loading (or
  // without Duet) what reached the account.
  const joanaDuet = duet?.configured ? duet.cents : null;
  const mm = mode === "modelo" ? modelMonth(sp, data.incomes, data.plan, data.members, joanaDuet) : null;
  // The same number across months and views, so it runs from one to the next.
  const value = mm ? mm.sobra : b.sobrou;
  const left = value >= 0;
  const mes = monthName(month);
  const running = real.status === "a_decorrer";
  const sentence = mm
    ? `Com o modelo, teria ${left ? "sobrado" : "faltado"} isto em ${mes}.`
    : `${running ? "É" : "Foi"} o que ${left ? "sobrou" : "faltou"} em ${mes}${running ? " até hoje" : ""}${semPontuais ? ", sem os extras pontuais" : ""}.`;

  return (
    <section>
      <div className={reveal ? "reveal" : undefined}>
        {/* Neutral like every screen's big number; orange only when it is bad (it faltou). */}
        <p className={`font-display text-[4.25rem] leading-none tnum transition-colors duration-300 ${left ? "" : "text-terracota dark:text-terracota"}`}>
          <Eur cents={Math.abs(value)} />
        </p>
      </div>
      <p className="mt-3">
        <Swap id={sentence} align="start">
          {sentence}
        </Swap>
      </p>
      <div className="mt-2">
        <StatusPill b={real} firstDataDate={data.ctx.firstDataDate} />
      </div>
      {controls && <div className="mt-5 flex flex-wrap items-center gap-2">{controls}</div>}
      {mm ? (
        <ModelLines mm={mm} data={data} month={month} hasPontuais={hasPontuais} running={running} joanaDuet={joanaDuet} />
      ) : (
        <RealLines b={b} real={real} view={view} month={month} semPontuais={semPontuais} />
      )}
    </section>
  );
}

function RealLines({ b, real, view, month, semPontuais }: { b: MonthBreakdown; real: MonthBreakdown; view: MonthsView; month: string; semPontuais: boolean }) {
  const left = b.sobrou >= 0;
  const bal = balanceEnds(view.endBalance, view.months, month);
  const end = month === view.current ? "hoje" : `a ${dayShort(month, "last")}`;
  const savings = [
    b.poupancaPara > 0 && `${formatEuros(b.poupancaPara)} passaram para a poupança`,
    b.poupancaDe > 0 && `vieram ${formatEuros(b.poupancaDe)} da poupança`,
  ].filter(Boolean) as string[];
  const pontuais = [real.pontualIn > 0 && `entrou ${formatEuros(real.pontualIn)}`, real.pontualOut > 0 && `saiu ${formatEuros(real.pontualOut)}`].filter(Boolean);

  return (
    <>
      <div className={`mt-4 text-sm ${soft} ${LIST}`}>
        <Line dense label="Entrou" right={<Eur cents={b.entrou} signed tone="pos" />} />
        <Line
          dense
          label="Casa"
          sub={`Contas fixas ${formatEuros(b.fixas)}, dia a dia ${formatEuros(b.dia)} e trabalho da Joana ${formatEuros(b.trabalho)}`}
          right={<Eur cents={-b.casa} signed />}
        />
        <Line dense label="Para vocês" right={<Eur cents={-b.voces} signed />} />
        {b.semSaiu > 0 && <Line dense label="Sem categoria" right={<Eur cents={-b.semSaiu} signed />} />}
        <Line dense label={left ? "= Sobrou" : "= Faltou"} strong right={<Eur cents={b.sobrou} signed tone="auto" />} />
      </div>
      {(bal || savings.length > 0 || (!semPontuais && pontuais.length > 0)) && (
        <div className={`mt-2 space-y-0.5 text-xs ${muted}`}>
          {bal && (
            <p>
              Saldo da conta: {bal.start != null && <>{formatEuros(bal.start)} a {dayShort(month, "first")} e </>}
              {formatEuros(bal.end)} {end}.
            </p>
          )}
          {savings.length > 0 && <p>{savings.join(" e ").replace(/^./, (c) => c.toUpperCase())}.</p>}
          {!semPontuais && pontuais.length > 0 && <p>Inclui extras pontuais: {pontuais.join(", ")}.</p>}
        </div>
      )}
    </>
  );
}

function ModelLines({
  mm,
  data,
  month,
  hasPontuais,
  running,
  joanaDuet,
}: {
  mm: ReturnType<typeof modelMonth>;
  data: EngineData;
  month: string;
  hasPontuais: boolean;
  running: boolean;
  joanaDuet: number | null;
}) {
  const left = mm.sobra >= 0;
  const noMesadas = Object.keys(data.plan.mesadas).length === 0;
  const joanaLabel = joanaDuet != null ? "Joana (tudo o que recebeu na Duet)" : lineLabel("joana", month);
  const entradas: [string, number][] = [
    ["Ordenado do João (normal)", mm.entradas.ordenado],
    ["Despesas de representação", mm.entradas.representacao],
    ["Renda da casa arrendada", mm.entradas.renda],
    [joanaLabel, mm.entradas.joana],
    ["Outras entradas", mm.entradas.outras],
  ];

  return (
    <>
      <div className={`mt-4 text-sm ${soft} ${LIST}`}>
        <Line dense label="Entrava" right={<Eur cents={mm.entrou} signed tone="pos" />}>
          <div className={`pb-2 -mt-1 text-xs ${muted}`}>
            {entradas
              .filter(([, c]) => c !== 0)
              .map(([label, c]) => (
                <div key={label} className="flex justify-between gap-3 pl-2">
                  <span className="min-w-0 truncate">{label}</span>
                  <Eur cents={c} className="shrink-0" />
                </div>
              ))}
          </div>
        </Line>
        <Line dense label="Casa" right={<Eur cents={-mm.casa} signed />} />
        {mm.semSaiu > 0 && <Line dense label="Sem categoria" right={<Eur cents={-mm.semSaiu} signed />} />}
        <Line dense label="Mesadas" sub={mm.pessoas.map((p) => `${p.name} ${formatEuros(p.modelo)}`).join(" + ")} right={<Eur cents={-mm.mesadas} signed />} />
        <Line dense label={left ? "= Sobrava" : "= Faltava"} strong right={<Eur cents={mm.sobra} signed tone="auto" />} />
      </div>
      <div className="mt-3 space-y-0.5 text-sm">
        <p>
          Tal como foi, {mm.sobrouReal >= 0 ? "sobrou" : "faltou"} <Eur cents={Math.abs(mm.sobrouReal)} className="font-medium" />
          {hasPontuais && ", sem os extras pontuais"}.
        </p>
        {mm.pessoas.map((p) => (
          <p key={p.memberId}>
            {p.name} levou <Eur cents={p.levou} className="font-medium" /> e no modelo levava <Eur cents={p.modelo} className="font-medium" />.
          </p>
        ))}
      </div>
      {noMesadas && (
        <p className="mt-3 text-sm rounded-2xl bg-amber-500/10 text-amber-800 dark:text-amber-200 px-3 py-2">
          Ainda não há mesadas no plano, por isso contam como 0 €.{" "}
          <Link to="/plano#mesadas" className="font-medium underline">
            Defini-las no Plano
          </Link>
        </p>
      )}
      {running && <p className="mt-2 text-xs text-amber-800 dark:text-amber-300">O mês ainda não acabou: o modelo já conta com as entradas do mês inteiro.</p>}
      <p className={`mt-2 text-xs ${muted}`}>
        Ordenado normal (sem prémio), representação e renda no valor do mês,{" "}
        {joanaDuet != null ? "tudo o que a Joana recebeu na Duet" : "o que a Joana pôs na conta"}, a casa como foi e as mesadas do plano.
      </p>
    </>
  );
}

// ── O que entrou ────────────────────────────────────────────────────────────

function Entradas({ b, data, month, duet }: { b: MonthBreakdown; data: EngineData; month: string; duet: DuetMonth | null }) {
  // An income set up now did not "faltar" in the months before it existed.
  const firstSeen = useMemo(() => incomeFirstSeen(data.incomes, data.txs, data.ctx), [data]);
  const expected = expectedByLine(data.incomes, month, firstSeen);
  const lines = b.entradas.filter((l) => l.cents !== 0);
  const joanaLine = lines.find((l) => l.key === "joana");
  // What she received on Duet against what reached the account; from
  // November all of it is to reach the account.
  const duetCard = (
    <JoanaDuetCard month={month} bankCents={joanaLine?.cents ?? 0} duet={duet} householdId={data.householdId} owed={month >= JOANA_FROM} />
  );
  const missing = b.status === "parcial" ? [] : missingIncomes(b.entradas, data.incomes, month, firstSeen);
  const running = b.status === "a_decorrer";

  return (
    <Section title="O que entrou" right={<Eur cents={b.entrou} className="font-semibold" />}>
      <div className={`text-sm ${LIST}`}>
        {lines.length === 0 && <p className={`py-2 ${muted}`}>Ainda não entrou nada este mês.</p>}
        {lines.map((l) => {
          const tag = incomeTag(l.key, l.cents, expected.get(l.key)?.cents ?? 0);
          return (
            <Line
              key={l.key}
              label={l.label}
              to={`/movimentos?mes=${month}&vista=entradas&linha=${l.key}`}
              sub={
                <span className="flex flex-wrap gap-x-3">
                  <span>{howItCame(l)}</span>
                  {tag && <Tag tag={tag} />}
                </span>
              }
              right={<Eur cents={l.cents} />}
            >
              {l.key === "joana" && month < JOANA_FROM && duet && !duet.configured && (
                <p className={`text-xs ${muted} pb-2 -mt-1`}>Antes de novembro a Joana ainda não passava tudo para a conta, por isso não é dívida.</p>
              )}
              {l.key === "joana" && <div className="pb-2.5">{duetCard}</div>}
            </Line>
          );
        })}
        {!joanaLine && <div className="py-2.5">{duetCard}</div>}
      </div>
      {missing.length > 0 && (
        <div className="mt-2 text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
          {missing.map((m) => (
            <p key={`${m.key}-${m.label}`}>
              {running ? "Ainda não entrou" : "Faltou entrar"}: {m.label} {formatEuros(m.cents)} (costuma ser dia {m.day})
            </p>
          ))}
          <p className={muted}>Não está somado acima.</p>
        </div>
      )}
    </Section>
  );
}

// ── Para onde foi ───────────────────────────────────────────────────────────

/** An area of the month: its total on one line, the detail on opening. */
function AreaFold({ title, cents, children }: { title: string; cents: number; children: ReactNode }) {
  return (
    <Fold title={title} right={<Eur cents={cents} className="font-semibold" />}>
      <div className="text-sm">{children}</div>
    </Fold>
  );
}

function ParaOndeFoi({ b, data, month, txById }: { b: MonthBreakdown; data: EngineData; month: string; txById: Map<string, EngineTx> }) {
  const saiu = b.casa + b.voces + b.semSaiu;
  const of = (area: CategoryLine["area"]) => b.categorias.filter((c) => c.area === area);
  const fixas = of("fixa");
  const dia = of("dia");
  const trabalho = of("trabalho");
  const arrendada = casaArrendada(b);
  const catLink = (id: string) => `/movimentos?mes=${month}&cat=${id}`;
  // The money out behind "Sem categoria" (a subset of the banner's count).
  const semOut = b.semIds.filter((id) => (txById.get(id)?.amount_cents ?? 0) < 0).length;

  return (
    <Section title="Para onde foi" right={<Eur cents={saiu} className="font-semibold" />}>
      <div className="pb-3">
        <StackedBar
          parts={[
            { key: "fixa", label: "Contas fixas", cents: b.fixas, color: AREA_COLORS.fixa },
            { key: "dia", label: "Dia a dia", cents: b.dia, color: AREA_COLORS.dia },
            { key: "trabalho", label: "Trabalho da Joana", cents: b.trabalho, color: AREA_COLORS.trabalho },
            { key: "voces", label: "Para vocês", cents: b.voces, color: AREA_COLORS.voces },
            { key: "sem", label: "Sem categoria", cents: b.semSaiu, color: AREA_COLORS.sem },
          ]}
        />
        {saiu <= 0 && <p className={`text-sm ${muted}`}>Ainda não saiu nada este mês.</p>}
      </div>

      <div className="border-t border-areia/70 dark:border-white/10">
        <AreaFold title="Contas fixas" cents={b.fixas}>
          {fixas.length === 0 && <p className={`py-1 ${muted}`}>Nenhuma conta fixa paga.</p>}
          <div className={LIST}>
            {fixas.map((c) => (
              <Line key={c.categoryId} label={c.name} sub={plural(c.count, "movimento", "movimentos")} right={<Eur cents={c.cents} />} to={catLink(c.categoryId)} />
            ))}
          </div>
          {arrendada && (
            <p className={`pt-2 text-xs ${muted}`}>
              Casa arrendada: renda {formatEuros(arrendada.renda)} − prestação {formatEuros(arrendada.prestacao)} ={" "}
              <Eur cents={arrendada.saldo} tone="auto" className="font-medium" />
            </p>
          )}
        </AreaFold>

        <AreaFold title="Dia a dia" cents={b.dia}>
          {dia.length === 0 && <p className={`py-1 ${muted}`}>Nada no dia a dia.</p>}
          <div className={LIST}>
            {dia.map((c) => (
              <DiaRow key={c.categoryId} c={c} total={b.dia} txs={data.txs} link={catLink(c.categoryId)} />
            ))}
          </div>
        </AreaFold>

        {(b.trabalho !== 0 || trabalho.length > 0) && (
          <AreaFold title="Trabalho da Joana" cents={b.trabalho}>
            {trabalho.length === 1 ? (
              <Link to={catLink(trabalho[0].categoryId)} className="press-row inline-flex min-h-10 items-center text-sm font-medium text-petroleo">
                Ver {trabalho[0].count === 1 ? "o movimento" : `os ${trabalho[0].count} movimentos`}
              </Link>
            ) : (
              <div className={LIST}>
                {trabalho.map((c) => (
                  <Line key={c.categoryId} label={c.name} sub={plural(c.count, "movimento", "movimentos")} right={<Eur cents={c.cents} />} to={catLink(c.categoryId)} />
                ))}
              </div>
            )}
          </AreaFold>
        )}

        <ParaVoces b={b} data={data} month={month} txById={txById} />

        {semOut > 0 && (
          <Link
            to={`/movimentos?mes=${month}&vista=categorizar`}
            className="press-row flex items-center justify-between gap-3 py-3.5 border-b border-areia/70 dark:border-white/10"
          >
            <span className="min-w-0">
              <span className="block font-medium">Sem categoria</span>
              <span className={`block text-xs ${muted}`}>
                {plural(semOut, "gasto", "gastos")} que a app não sabe onde pôr. <span className="font-semibold text-petroleo dark:text-petroleo">Categorizar</span>
              </span>
            </span>
            <Eur cents={b.semSaiu} className="font-semibold shrink-0" />
          </Link>
        )}

        {(b.poupancaPara !== 0 || b.poupancaDe !== 0) && (
          <div className="py-3.5 border-b border-areia/70 dark:border-white/10">
            <p className="font-medium">Poupança</p>
            <div className="mt-1 text-sm">
              {b.poupancaPara !== 0 && (
                <div className="flex justify-between gap-3">
                  <span>Para a poupança</span>
                  <Eur cents={b.poupancaPara} className="font-medium" />
                </div>
              )}
              {b.poupancaDe !== 0 && (
                <div className="flex justify-between gap-3">
                  <span>Da poupança</span>
                  <Eur cents={b.poupancaDe} className="font-medium" />
                </div>
              )}
            </div>
            <p className={`mt-1 text-xs ${muted}`}>Não conta como saída: o dinheiro continua a ser vosso.</p>
          </div>
        )}
      </div>
    </Section>
  );
}

function DiaRow({ c, total, txs, link }: { c: CategoryLine; total: number; txs: EngineTx[]; link: string }) {
  const [open, setOpen] = useState(false);
  // Worked out the first time it opens, then kept (so it closes with its content).
  const [seen, setSeen] = useState(false);
  const shops = useMemo(() => (seen ? topMerchants(txs, c.txIds) : []), [seen, txs, c.txIds]);
  const pct = total > 0 ? Math.round((c.cents / total) * 100) : 0;
  return (
    <Line
      label={c.name}
      sub={
        <>
          {plural(c.count, "movimento", "movimentos")}, {pct}%{c.refundCents > 0 && <>, devolveram {formatEuros(c.refundCents)}</>}
        </>
      }
      right={<Eur cents={c.cents} />}
      open={open}
      onClick={() => {
        setSeen(true);
        setOpen((o) => !o);
      }}
    >
      <Expand open={open}>
        <div className="mb-2.5 rounded-2xl bg-areia/30 dark:bg-white/5 px-3 py-2 text-xs space-y-1">
          <p className={`font-medium ${muted}`}>Onde</p>
          {shops.map((s) => (
            <div key={s.key} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">
                {s.label}
                <span className={`ml-1.5 ${muted}`}>{s.count}×</span>
              </span>
              <Eur cents={s.cents} className="shrink-0" />
            </div>
          ))}
          <Link to={link} className="press-row inline-flex min-h-10 items-center font-medium text-petroleo">
            Ver os movimentos
          </Link>
        </div>
      </Expand>
    </Line>
  );
}

const PERSON_ROWS = 5;

function PersonTx({ t }: { t: EngineTx }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5 text-xs">
      <span className="min-w-0 flex gap-2 text-tinta/70 dark:text-creme/70">
        <span className={`tnum shrink-0 ${muted}`}>{ddmm(t.booking_date)}</span>
        <span className="truncate">{txDesc(t)}</span>
      </span>
      <span className="shrink-0 flex items-baseline gap-1.5">
        {t.pontual && <Pill>pontual</Pill>}
        <Eur cents={t.amount_cents} signed tone={t.amount_cents > 0 ? "pos" : "none"} />
      </span>
    </div>
  );
}

function ParaVoces({ b, data, month, txById }: { b: MonthBreakdown; data: EngineData; month: string; txById: Map<string, EngineTx> }) {
  const [all, setAll] = useState<Record<string, boolean>>({});
  const planOn = month >= data.plan.start_month;
  return (
    <AreaFold title="Para vocês" cents={b.voces}>
      {!planOn && <p className={`text-xs ${muted} pb-1`}>Até {monthName(data.plan.start_month)} isto não são mesadas: é o que cada um passou para si.</p>}
      <div className={LIST}>
        {b.pessoas.map((p) => {
          const key = p.memberId ?? "?";
          const rows = p.txIds
            .map((id) => txById.get(id))
            .filter((t): t is EngineTx => !!t)
            .sort((x, y) => x.booking_date.localeCompare(y.booking_date));
          const more = rows.length - PERSON_ROWS;
          const mesada = p.memberId ? planMesada(data.plan, p.memberId, month) : 0;
          const st = mesadaStatus(mesada, p.net);
          return (
            <div key={key} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">{p.name}</span>
                <Eur cents={p.net} className="font-medium" />
              </div>
              {planOn && p.memberId && (
                <p className="text-xs flex flex-wrap gap-x-3">
                  {mesada > 0 ? (
                    <span>
                      Mesada {formatEuros(st.dentro)} de {formatEuros(mesada)}
                      {st.completa && <span className="text-petroleo"> ✓</span>}
                    </span>
                  ) : (
                    <span className={muted}>Sem mesada no plano</span>
                  )}
                  <span className={st.alem > 0 ? "text-terracota font-medium" : mesada > 0 ? "" : muted}>além da mesada {formatEuros(st.alem)}</span>
                </p>
              )}
              {rows.length === 0 && <p className={`text-xs ${muted}`}>Nada este mês.</p>}
              <div className="mt-1">
                {rows.slice(0, PERSON_ROWS).map((t) => (
                  <PersonTx key={t.id} t={t} />
                ))}
                {more > 0 && (
                  <>
                    <Expand open={!!all[key]}>
                      {rows.slice(PERSON_ROWS).map((t) => (
                        <PersonTx key={t.id} t={t} />
                      ))}
                    </Expand>
                    <button
                      className="press-row inline-flex min-h-10 items-center text-xs font-medium text-petroleo"
                      aria-expanded={!!all[key]}
                      onClick={() => setAll((a) => ({ ...a, [key]: !a[key] }))}
                    >
                      {all[key] ? "Ver menos" : `Ver ${more === 1 ? "o outro" : `os outros ${more}`}`}
                    </button>
                  </>
                )}
              </div>
              {p.devolveu > 0 && <p className={`text-xs ${muted} mt-1`}>Devolveu −{formatEuros(p.devolveu)}</p>}
            </div>
          );
        })}
      </div>
    </AreaFold>
  );
}

// ── Como saiu ───────────────────────────────────────────────────────────────

function ComoSaiu({ metodo }: { metodo: Record<Method, number> }) {
  const items = (Object.keys(metodo) as Method[]).filter((m) => metodo[m] > 0).sort((a, b) => metodo[b] - metodo[a]);
  if (items.length === 0) return null;
  return (
    <Fold title="Como saiu" sub="cartão, débitos diretos, transferências">
      <div className={`text-sm ${LIST}`}>
        {items.map((m) => (
          <div key={m} className="flex justify-between gap-3 py-2">
            <span>{METHOD_LABELS[m]}</span>
            <Eur cents={metodo[m]} className="font-medium" />
          </div>
        ))}
      </div>
    </Fold>
  );
}

// ── Os 10 maiores ───────────────────────────────────────────────────────────

function Maiores({ b, categoryName, reload }: { b: MonthBreakdown; categoryName: (id: string | null) => string; reload: () => Promise<void> }) {
  // Shown as it will be while it saves (and back if saving fails).
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);
  // Without the pontuais, a row marked leaves and the others glide up.
  const list = useFlip<HTMLDivElement>();
  if (b.maiores.length === 0) return null;

  async function toggle(id: string, pontual: boolean): Promise<boolean> {
    setPending((p) => ({ ...p, [id]: !pontual }));
    setErr(null);
    try {
      await setPontual(id, !pontual);
      await reload();
      return true;
    } catch (e) {
      setErr(errorMessage(e));
      return false;
    } finally {
      setPending((p) => {
        const { [id]: _, ...rest } = p;
        return rest;
      });
    }
  }

  return (
    <Fold title={`Os ${b.maiores.length} maiores gastos`} sub="do dia a dia, para marcar os que não se repetem">
      <div ref={list} className={`text-sm ${LIST}`}>
        {b.maiores.map((t) => (
          <MaiorRow
            key={t.id}
            t={t}
            pontual={pending[t.id] ?? t.pontual}
            busy={t.id in pending}
            category={categoryName(t.categoryId)}
            onToggle={() => toggle(t.id, t.pontual)}
          />
        ))}
      </div>
      {err && <p className="mt-2 text-sm text-terracota">Não consegui guardar: {err}</p>}
      <p className={`mt-1 text-xs ${muted}`}>Pontual: um gasto que não se repete (fica fora das médias e do plano).</p>
    </Fold>
  );
}

function MaiorRow({
  t,
  pontual,
  busy,
  category,
  onToggle,
}: {
  t: MonthBreakdown["maiores"][number];
  pontual: boolean;
  busy: boolean;
  category: string;
  onToggle: () => Promise<boolean>;
}) {
  const [pulse, fire] = usePulse();
  return (
    <div data-flip={t.id} className="flex items-center justify-between gap-2 py-1">
      <span className="min-w-0 flex-1">
        <span className="block truncate">{t.desc || "—"}</span>
        <span className={`flex gap-2 text-xs ${muted}`}>
          <span className="tnum shrink-0">{ddmm(t.date)}</span>
          <span className="truncate">{category}</span>
        </span>
      </span>
      <Eur cents={t.cents} className="shrink-0 font-medium" />
      <button
        disabled={busy}
        aria-pressed={pontual}
        onClick={() => void onToggle().then((ok) => ok && fire())}
        className="press shrink-0 h-10 flex items-center"
      >
        <span
          className={`rounded-full border px-2.5 py-1 text-xs transition-colors duration-200 ${pulse} ${
            pontual ? "border-petroleo bg-petroleo/10 text-petroleo" : "border-areia dark:border-white/10 text-tinta/60 dark:text-creme/60"
          }`}
        >
          <Swap id={pontual}>{pontual ? "✓ Pontual" : "Pontual"}</Swap>
        </span>
      </button>
    </div>
  );
}

// ── The extra passed on to one of you ───────────────────────────────────────

/**
 * A big transfer to one of you right after a prémio is usually the prémio
 * itself: marked pontual it stays out of the averages, like the extra. A row
 * marked folds away at once; "Anular" brings it back to its place.
 */
function PontualSuggestions({ data, real, reload }: { data: EngineData; real: MonthBreakdown; reload: () => Promise<void> }) {
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
  const [back, setBack] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const candidates = useMemo(() => pontualCandidates(data.txs, data.ctx, real), [data, real]);
  const extra = real.entradas.find((l) => l.key === "extra")?.cents ?? 0;
  if (candidates.length === 0) return null;
  const without = (s: Set<string>, id: string) => {
    const n = new Set(s);
    n.delete(id);
    return n;
  };

  async function undo(id: string) {
    setBack((s) => new Set(s).add(id));
    try {
      await setPontual(id, false);
      await reload();
    } catch (e) {
      toast({ message: `Não consegui anular: ${errorMessage(e)}` });
    }
  }

  async function mark(id: string) {
    setLeaving((s) => new Set(s).add(id));
    setError(null);
    try {
      // The row folds away while it saves.
      await Promise.all([setPontual(id, true), sleep(300)]);
      await reload();
      toast({ message: "Transferência marcada como pontual", action: { label: "Anular", onClick: () => void undo(id) } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLeaving((s) => without(s, id));
    }
  }

  return (
    <Expand open={candidates.some((c) => !leaving.has(c.id))}>
      <div className="rounded-2xl bg-amber-500/10 p-4 space-y-2 text-sm">
        <p>
          Este mês veio um extra de <strong>{formatEuros(extra)}</strong> com o ordenado. Estas transferências parecem ser esse extra a passar
          para um de vocês. Marcadas como pontuais, ficam fora das médias.
        </p>
        {candidates.map((c) => (
          <Expand key={c.id} open={!leaving.has(c.id)} appear={back.has(c.id)}>
            <div className="flex items-center justify-between gap-3 py-0.5">
              <span className="min-w-0">
                <strong className="tnum">{formatEuros(c.cents)}</strong>
                <span className="flex gap-2 text-xs text-tinta/60 dark:text-creme/60">
                  <span className="tnum shrink-0">
                    {Number(c.date.slice(8, 10))}/{Number(c.date.slice(5, 7))}
                  </span>
                  <span className="truncate">{rowTitle(data.txs.find((t) => t.id === c.id)?.description_raw ?? c.desc)}</span>
                </span>
              </span>
              <button className="btn-ghost shrink-0 min-h-10 text-xs px-3 py-1.5" disabled={leaving.has(c.id)} onClick={() => void mark(c.id)}>
                Marcar como pontual
              </button>
            </div>
          </Expand>
        ))}
        {error && <p className="text-terracota">{error}</p>}
      </div>
    </Expand>
  );
}
