import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useHousehold } from "@/data/household";
import { useEngineData, type EngineData } from "@/data/engine";
import { useDuetMonth, type DuetMonth } from "@/data/duet";
import { useJoanaWaivers } from "@/data/incomes";
import { buildMonthsView, type MonthsView } from "@/lib/view";
import { modelMonth, monthControl, planTotals, type CategoryControl, type MonthControl } from "@/lib/plan";
import { JOANA_FROM, type MonthBreakdown } from "@/lib/month";
import { mesadaFor } from "@/lib/mesadas";
import { joanaGap, type JoanaGap } from "@/lib/meses";
import { daysInMonth } from "@/lib/budget";
import {
  applePayPending,
  bankNotes,
  bankPending,
  comArtigo,
  forecastParts,
  incomeProgress,
  mesadaRows,
  monthsLabel,
  prepSteps,
  reviewCount,
  reviewSentence,
  semSaiuBySource,
  type IncomeProgress,
  type MesadaRow,
  type ReviewCount,
  type StatusNote,
} from "@/lib/esteMes";
import { formatEuros, monthDay, monthName, monthTitle } from "@/lib/format";
import { Eur, Loading, Ring, Row, Section } from "@/components/kit";
import { Chevron, Expand, Swap, useFlip } from "@/components/motion";
import { catIcon } from "@/lib/catIcon";
import { EmDia, InlineSkeleton, Meter, Saldo, Voces } from "@/components/Resumo";
import { balanceSeries, salaryStatus, vocesSeries } from "@/lib/resumo";
import { ForecastCard } from "@/components/ForecastCard";

const muted = "text-tinta/60 dark:text-creme/60";
const faint = "text-tinta/60 dark:text-creme/50";
const POS = "text-petroleo dark:text-petroleo";
const NEG = "text-terracota dark:text-terracota";
const AMBER = "text-amber-800 dark:text-amber-300";
const LINK = "font-semibold text-petroleo dark:text-petroleo";
/**
 * A text link inside a sentence (text-sm): a 40 px tap target that doesn't
 * make its line taller.
 */
const INLINE_LINK = `-my-2.5 inline-flex min-h-10 items-center ${LINK}`;
/** The hairline between the blocks of the page and between rows. */
const LINE = "border-t border-areia/70 dark:border-white/10";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * True once a load has lasted long enough for the loading skeleton to show
 * (it waits 150 ms), so what replaces it may be revealed; a fast load just
 * shows the screen.
 */
function useSkeletonShown(loading: boolean): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setShown(true), 150);
    return () => clearTimeout(t);
  }, [loading]);
  return shown;
}

/** Este mês: preparing the plan until December, then controlling the month. */
export function Inicio() {
  const { householdId } = useHousehold();
  const { data, error, reload } = useEngineData(householdId);
  const view = useMemo(() => (data ? buildMonthsView(data) : null), [data]);
  const waited = useSkeletonShown(!data || !view);
  const retry = () => void reload();
  if (!data || !view) {
    return (
      <div className="space-y-6">
        <Header />
        <Loading error={error} onRetry={retry} />
      </div>
    );
  }
  return <EsteMes data={data} view={view} error={error} onRetry={retry} reveal={waited} />;
}

function EsteMes({
  data,
  view,
  error,
  onRetry,
  reveal,
}: {
  data: EngineData;
  view: MonthsView;
  error: string | null;
  onRetry: () => void;
  /** The balance came in after the skeleton: uncover it. */
  reveal: boolean;
}) {
  const month = view.current;
  const real = view.real.get(month)!;
  const sem = view.semPontuais.get(month)!;
  // The limits are the plan's: one-offs ("pontual") stay out of them.
  const control = monthControl(sem, data.allCategories, data.plan, data.ctx.today);
  const controlar = control.diaLimit > 0;
  const lastClosed = view.lastClosed ? (view.real.get(view.lastClosed) ?? null) : null;
  // Joana puts in everything she receives on Duet: what she got this month.
  const duet = useDuetMonth(month);
  const { waivers } = useJoanaWaivers(data.householdId);
  // The same question for each: is what you bring in already in the account?
  const mine = incomeProgress(data.incomes, real).groups.filter((g) => g.kind === "salario" || g.kind === "representacao");
  const salary = mine.length > 0 ? salaryStatus(mine, Number(data.ctx.today.slice(8, 10))) : null;
  const isJoana = (n: string) => n.trim().toLowerCase() === "joana";
  const joanaName = data.members.find((m) => isJoana(m.display_name))?.display_name ?? "Joana";
  const joaoName = data.members.find((m) => !isJoana(m.display_name))?.display_name ?? "João";
  const saldo = balanceSeries(view.months, view.endBalance, month);
  const prev = saldo.length > 1 ? saldo[saldo.length - 2] : null;
  const joanaNow = duet?.configured
    ? joanaGap(duet.cents, real.entradas.find((l) => l.key === "joana")?.cents ?? 0, waivers?.[month] ?? 0)
    : null;

  return (
    <div className="space-y-6">
      <Header month={month} />
      {error && (
        <p className="text-sm text-terracota dark:text-terracota">
          Não consegui atualizar: {error.replace(/\.$/, "")}.{" "}
          <button type="button" onClick={onRetry} className={`press ${INLINE_LINK}`}>
            Tentar outra vez
          </button>
        </p>
      )}
      {/* The one main thing: the account's balance. */}
      <Saldo
        balance={data.balanceCents}
        series={saldo}
        prevLabel={prev ? monthName(prev.month) : null}
        reveal={reveal}
        note={<BankNotes notes={bankNotes(data.lastSyncAt, data.consentUntil, Date.now())} />}
      >
        <Waiting review={reviewCount(data.txs, month)} />
      </Saldo>
      <div className={`${LINE} pt-5`}>
        <Voces series={vocesSeries(view.months, (m) => view.real.get(m)?.voces ?? 0, month)} month={month} />
        <div className="mt-2">
          <EmDia
            month={month}
            joana={month >= JOANA_FROM ? joanaNow : null}
            joanaLoading={month >= JOANA_FROM && duet === null}
            joao={salary}
            joaoName={joaoName}
            joanaName={joanaName}
          />
        </div>
      </div>
      {controlar ? (
        <Controlar data={data} real={real} sem={sem} control={control} lastClosed={lastClosed} duet={duet} waived={waivers?.[month] ?? 0} />
      ) : (
        <Preparar data={data} view={view} real={real} sem={sem} control={control} lastClosed={lastClosed} duet={duet} />
      )}
    </div>
  );
}

function Header({ month }: { month?: string }) {
  return (
    <header className="pr-12 space-y-0.5">
      <h1 className="text-3xl font-display">Este mês</h1>
      {month && <p className={muted}>{monthTitle(month)}</p>}
    </header>
  );
}

/** A block of the page: a hairline above, a title, then plain rows. */
function Part({ id, title, right, children }: { id?: string; title: ReactNode; right?: ReactNode; children: ReactNode }) {
  return (
    <div className={`${LINE} pt-5`}>
      <Section id={id} title={title} right={right}>
        {children}
      </Section>
    </div>
  );
}

const TONE: Record<StatusNote["tone"], string> = {
  grey: faint,
  amber: AMBER,
  red: NEG,
};

/** How fresh the bank data is (and the bank consent), as plain sentences. */
function BankNotes({ notes }: { notes: StatusNote[] }) {
  return (
    <>
      {notes.map((n) => (
        <p key={n.text} className={`text-sm ${TONE[n.tone]}`}>
          {n.text}.
          {n.action && (
            <>
              {" "}
              <Link to={n.action.to} className="press-row -my-2.5 inline-flex min-h-10 items-center font-semibold underline underline-offset-2">
                {n.action.label}
              </Link>
            </>
          )}
        </p>
      ))}
    </>
  );
}

/**
 * What waits in Movimentos, as one sentence that takes you there. A link, not
 * an alarm: a movement without a category is work to do, not an overspend.
 */
function Waiting({ review }: { review: ReviewCount }) {
  const text = reviewSentence(review);
  if (!text) return null;
  return (
    <Link to={review.to} className={`press-row flex min-h-10 items-center text-sm ${LINK}`}>
      {text}
    </Link>
  );
}

/** "Novembro fechou: sobraram 1 234 €" as a row that opens that month. */
function ClosedLink({ b }: { b: MonthBreakdown }) {
  const s = b.sobrou;
  return (
    <Link to={`/meses/${b.month}`} className="press-row flex items-center justify-between gap-3 py-3.5 border-b border-areia/70 dark:border-white/10">
      <span className="min-w-0">
        {cap(monthName(b.month))} fechou: {s >= 0 ? "sobraram" : "faltaram"}{" "}
        <Eur cents={Math.abs(s)} className={`font-semibold ${s >= 0 ? POS : NEG}`} />
        {b.status === "provisorio" && <span className={`text-xs ${faint}`}> (provisório)</span>}
      </span>
      <span className={`shrink-0 text-sm ${LINK}`}>Ver o mês</span>
    </Link>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-3.5 h-3.5">
      <path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** A round tick: filled once done. The tick crossfades in when it turns done. */
function Check({ done, on, off }: { done: boolean; on: string; off: string }) {
  return (
    <span
      aria-label={done ? on : off}
      className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center transition-colors duration-300 motion-reduce:transition-none ${
        done ? "bg-petroleo text-creme dark:text-tinta" : "border-2 border-tinta/20 dark:border-creme/25"
      }`}
    >
      <Swap id={done}>{done ? <CheckIcon /> : <span className="block w-3.5 h-3.5" />}</Swap>
    </span>
  );
}

// ── Preparar: until there are limits for the dia a dia ──────────────────────

function Preparar({
  data,
  view,
  real,
  sem,
  control,
  lastClosed,
  duet,
}: {
  data: EngineData;
  view: MonthsView;
  real: MonthBreakdown;
  sem: MonthBreakdown;
  control: MonthControl;
  lastClosed: MonthBreakdown | null;
  duet: DuetMonth | null;
}) {
  const plan = data.plan;
  const month = real.month;
  const totals = planTotals(data.incomes, data.allCategories, plan, data.members.map((m) => m.id));
  const steps = prepSteps({
    closed: view.closed.map((m) => view.real.get(m)!),
    txs: data.txs,
    incomes: data.incomes,
    plan,
    categories: data.allCategories,
    totals,
    members: data.members,
  });
  const done = steps.filter((s) => s.done).length;
  // With the model Joana puts in everything she received on Duet.
  const model = modelMonth(sem, data.incomes, plan, data.members, duet?.configured ? duet.cents : null);
  const hasMesadas = Object.keys(plan.mesadas).length > 0;
  const top = real.categorias.filter((c) => c.area === "dia" && c.cents > 0).slice(0, 5);
  const avg = view.averages;
  const tick = control.day / daysInMonth(month);
  const people = real.pessoas.filter((p) => p.memberId);
  const joanaIn = real.entradas.find((l) => l.key === "joana")?.cents ?? 0;

  return (
    <>
      <Part
        title={month < plan.start_month ? `Para decidir até ${monthDay(plan.start_month, "first")}` : "Para o plano funcionar"}
        right={
          <span className={`shrink-0 text-sm tnum ${muted}`}>
            {done} de {steps.length}
          </span>
        }
      >
        <ul className="divide-y divide-areia/70 dark:divide-white/10">
          {steps.map((s) => (
            <li key={s.key}>
              <Link to={s.to} className="press-row flex items-center gap-3 py-2.5">
                <Check done={s.done} on="feito" off="por fazer" />
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${s.done ? muted : "font-medium"}`}>{s.label}</span>
                  <span className={`block truncate text-xs ${!s.done && s.key === "categorizar" ? NEG : faint}`}>{s.sub}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Part>

      <Part title={`${cap(monthName(month))} até hoje`}>
        <div className="divide-y divide-areia/70 dark:divide-white/10">
          <Row label="Entrou" right={<Eur cents={real.entrou} />} />
          <Row label="Casa" right={<Eur cents={real.casa} />} />
          <Row label="Para vocês" right={<Eur cents={real.voces} />} />
        </div>
        {real.semSaiu > 0 && (
          <p className={`mt-2 text-sm ${AMBER}`}>
            E mais <Eur cents={real.semSaiu} /> que ainda não têm categoria.
          </p>
        )}
        {duet?.configured && (
          <Link to="/meses/joana" className="press-row mt-3 block text-sm">
            {cap(comArtigo("Joana"))} recebeu <Eur cents={duet.cents} className="font-medium" /> na Duet
            <span className={faint}>
              {" "}
              ({duet.count} {duet.count === 1 ? "pagamento" : "pagamentos"})
            </span>{" "}
            e <Eur cents={joanaIn} className="font-medium" /> já estão na conta.
            {month < JOANA_FROM && <span className={`block text-xs ${faint}`}>A partir de novembro tudo o que recebe na Duet passa para a conta.</span>}
          </Link>
        )}
        {top.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-medium">O que mais pesa no dia a dia</p>
            {avg.months.length > 0 && <p className={`text-xs ${faint}`}>Comparado com a média de {monthsLabel(avg.months)}.</p>}
            <div className="mt-2 space-y-2.5">
              {top.map((c) => {
                const mean = avg.categorias.get(c.categoryId)?.mean ?? 0;
                return (
                  <div key={c.categoryId}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">{c.name}</span>
                      <span className="shrink-0 tnum">
                        <Eur cents={c.cents} />
                        {mean > 0 && (
                          <span className={`ml-2 text-xs ${faint}`}>
                            média <Eur cents={mean} />
                          </span>
                        )}
                      </span>
                    </div>
                    {mean > 0 && (
                      <div className="mt-1">
                        <Meter value={c.cents} max={mean} tick={tick} level={c.cents > mean ? "warn" : "ok"} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <Link to={`/meses/${month}`} className={`press-row mt-2 flex min-h-10 items-center text-sm ${LINK}`}>
          Ver o mês em detalhe
        </Link>
      </Part>

      <Part title="Se o modelo já estivesse em vigor">
        <div className="space-y-2 text-sm">
          {hasMesadas ? (
            <p>
              Mesadas:{" "}
              {model.pessoas.map((p, i) => (
                <span key={p.memberId}>
                  {i > 0 && " + "}
                  {p.name} <Eur cents={p.modelo} />
                </span>
              ))}
              . Com os gastos até hoje, este mês{" "}
              {duet === null ? (
                // What would be left counts Joana's Duet money: wait for it rather than show a number that then runs.
                <InlineSkeleton className="h-4 w-28" />
              ) : (
                <>
                  {model.sobra >= 0 ? "sobravam" : "faltavam"}{" "}
                  <Eur cents={Math.abs(model.sobra)} className={`font-semibold ${model.sobra >= 0 ? POS : NEG}`} />
                </>
              )}
              .
            </p>
          ) : (
            <p>
              Ainda não há mesadas no plano.{" "}
              <Link to="/plano#mesadas" className={INLINE_LINK}>
                Define-as no Plano
              </Link>
            </p>
          )}
          {people.length > 0 && (
            <p className={muted}>
              Até agora:{" "}
              {people.map((p, i) => (
                <span key={p.memberId}>
                  {i > 0 && ", "}
                  {comArtigo(p.name)}
                  {i === 0 && " passou para si"} <Eur cents={p.net} />
                </span>
              ))}
              .
            </p>
          )}
        </div>
      </Part>

      {lastClosed && (
        <div className={LINE}>
          <ClosedLink b={lastClosed} />
        </div>
      )}
    </>
  );
}

// ── Controlar: the month against the limits ────────────────────────────────

const LEVEL_TEXT = { ok: POS, warn: AMBER, over: NEG } as const;
const LEVEL_RANK = { over: 0, warn: 1, ok: 2 } as const;

function Controlar({
  data,
  real,
  sem,
  control,
  lastClosed,
  duet,
  waived,
}: {
  data: EngineData;
  real: MonthBreakdown;
  sem: MonthBreakdown;
  control: MonthControl;
  lastClosed: MonthBreakdown | null;
  duet: DuetMonth | null;
  /** The part of Joana's difference this month marked as not owed. */
  waived: number;
}) {
  const plan = data.plan;
  const month = control.month;
  const dim = daysInMonth(month);
  const tick = control.day / dim;
  const mesadaOf = (id: string) => {
    const m = data.members.find((x) => x.id === id);
    return m ? mesadaFor(m, month, data.mesadaMonths) : 0;
  };
  const incomes = incomeProgress(data.incomes, real);
  const joanaArrived = real.entradas.find((l) => l.key === "joana")?.cents ?? 0;
  // From November all she received on Duet is to reach the account.
  const joanaDuet = month >= JOANA_FROM && duet?.configured ? duet.cents : null;
  const joana = joanaDuet != null ? joanaGap(joanaDuet, joanaArrived, waived) : null;
  const mesadas = mesadaRows(data.members, sem, real, mesadaOf);
  // Until Duet answers, what Joana still has to put in is unknown: the forecast waits for it.
  const joanaLoading = month >= JOANA_FROM && duet === null;
  const forecast = forecastParts({
    control,
    incomes,
    joana: joanaDuet != null ? { duet: joanaDuet, arrived: joanaArrived, waived } : null,
    mesadas,
    applePay: applePayPending(data.txs, month, data.ctx.today),
    pending: bankPending(data.txs, month),
  });
  const icons = new Map(data.allCategories.map((c) => [c.id, catIcon(c.name, c.icon)]));

  return (
    <>
      <PodemGastar
        control={control}
        tick={tick}
        dim={dim}
        startMonth={month < plan.start_month ? plan.start_month : null}
        // Uncategorized Apple Pay notes are not in Movimentos' "Por categorizar".
        semSaiu={semSaiuBySource(sem, data.txs)}
        pontual={Math.max(0, real.dia - sem.dia)}
      />

      <DiaADia control={control} tick={tick} month={month} covers={plan.mesada_covers} icons={icons} />

      <Fixas control={control} />

      <Mesadas rows={mesadas} />

      <Entradas
        month={month}
        incomes={incomes}
        joanaDuet={joanaDuet}
        joana={joana}
        joanaArrived={joanaArrived}
        duetLoading={joanaLoading}
        total={real.entrou}
      />

      <div className={LINE}>
        <ForecastCard
          month={month}
          balanceToday={data.balanceCents}
          toCome={forecast.toCome}
          toGo={forecast.toGo}
          waitingFor={joanaLoading ? "Joana: a ver a Duet…" : null}
        />
        {control.day <= 5 && lastClosed && <ClosedLink b={lastClosed} />}
      </div>
    </>
  );
}

/**
 * What is left for the dia a dia, second to the balance: a small ring (the
 * tick is where the month is), the amount, per day, the limit and the pace.
 */
function PodemGastar({
  control,
  tick,
  dim,
  startMonth,
  semSaiu,
  pontual,
}: {
  control: MonthControl;
  tick: number;
  dim: number;
  /** While trying the plan out before it starts: the month it starts. */
  startMonth: string | null;
  semSaiu: { banco: number; applePay: number };
  pontual: number;
}) {
  const month = control.month;
  const over = control.diaLeft < 0;
  const paceOver = !over && control.day >= 7 && control.day < dim && control.diaProjected > control.diaLimit;
  const level = over ? "over" : paceOver ? "warn" : "ok";
  const lastDay = control.daysLeft <= 1;
  const unfiled = semSaiu.banco + semSaiu.applePay;
  return (
    <section aria-label="Dia a dia" className={`${LINE} pt-5`}>
      <div className="flex items-center gap-4">
        <Ring value={control.diaSpent} max={control.diaLimit} tick={tick} level={level} size={64} stroke={7} />
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{over ? "Acima do limite" : "Podem gastar"}</span>
            <Eur cents={Math.abs(control.diaLeft)} className={`shrink-0 text-2xl font-display ${over ? NEG : ""}`} />
          </p>
          <p className={`text-sm ${muted}`}>
            {over
              ? lastDay
                ? "Passaram o limite do dia a dia, e hoje é o último dia."
                : `Passaram o limite do dia a dia, e faltam ${control.daysLeft} dias.`
              : lastDay
                ? "Hoje é o último dia do mês."
                : `${formatEuros(control.perDay)} por dia nos ${control.daysLeft} dias que faltam.`}
          </p>
          <p className={`text-sm ${faint}`}>
            Já gastaram <Eur cents={control.diaSpent} /> de <Eur cents={control.diaLimit} />.
          </p>
        </div>
      </div>
      {!over && (
        <p className={`mt-3 text-sm ${LEVEL_TEXT[level]}`}>
          {paceOver ? (
            <>
              Estão a gastar depressa demais: a este ritmo o mês acaba em <Eur cents={control.diaProjected} className="font-medium" />.
            </>
          ) : (
            "Estão dentro do limite do dia a dia."
          )}
        </p>
      )}
      {startMonth && <p className={`mt-1 text-sm ${AMBER}`}>Estão a experimentar: o plano só começa em {monthName(startMonth)}.</p>}
      {unfiled > 0 && (
        <Link
          to={semSaiu.banco > 0 ? `/movimentos?mes=${month}&vista=categorizar` : `/movimentos?mes=${month}&vista=todos`}
          className={`press-row mt-1 flex min-h-10 items-center text-sm ${AMBER}`}
        >
          <span>
            <Eur cents={unfiled} className="font-medium" /> sem categoria ainda não contam. <span className={LINK}>Categorizar</span>
          </span>
        </Link>
      )}
      {pontual > 0 && (
        <p className={`mt-1 text-xs ${faint}`}>
          Os gastos pontuais (<Eur cents={pontual} />) ficam fora do limite.
        </p>
      )}
    </section>
  );
}

/** One category against its limit, as a row: name, spent of limit, a thin bar, what is left. */
function CatRow({ c, tick, month, icon, first }: { c: CategoryControl; tick: number; month: string; icon: string; first: boolean }) {
  const left = (c.budget ?? 0) - c.spent;
  return (
    <Link to={`/movimentos?mes=${month}&cat=${c.categoryId}`} className={`press-row block py-3 ${first ? "" : LINE}`}>
      <span className="flex items-center gap-2">
        <span className="w-6 shrink-0 text-center" aria-hidden>
          {icon}
        </span>
        <span className="min-w-0 flex-1 truncate">{c.name}</span>
        <span className="shrink-0 tnum">
          <Eur cents={c.spent} className="font-medium" />
          <span className={`text-sm ${faint}`}>
            {" "}
            de <Eur cents={c.budget ?? 0} />
          </span>
        </span>
      </span>
      <span className="mt-1.5 flex items-center gap-3 pl-8">
        <span className="min-w-0 flex-1">
          <Meter value={c.spent} max={c.budget ?? 0} tick={tick} level={c.level} />
        </span>
        <span className={`shrink-0 text-xs tnum ${c.level === "ok" ? faint : LEVEL_TEXT[c.level]}`}>
          {left < 0 ? (
            <>
              <Eur cents={-left} /> a mais
            </>
          ) : (
            <>
              sobram <Eur cents={left} />
            </>
          )}
        </span>
      </span>
    </Link>
  );
}

function DiaADia({
  control,
  tick,
  month,
  covers,
  icons,
}: {
  control: MonthControl;
  tick: number;
  month: string;
  covers: string[];
  icons: Map<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  // When the order changes (a category needs attention), each row glides to its place.
  const list = useFlip<HTMLUListElement>();
  const cats = control.categorias.filter((c) => c.grp === "variavel" || c.grp === "atividade");
  const pct = (c: CategoryControl) => c.spent / (c.budget || 1);
  const limited = cats.filter((c) => (c.budget ?? 0) > 0).sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || pct(b) - pct(a));
  const free = cats.filter((c) => !((c.budget ?? 0) > 0) && c.spent !== 0);
  const freeTotal = free.reduce((a, c) => a + c.spent, 0);
  const trouble = limited.filter((c) => c.level !== "ok").length;
  // Those needing attention always show; the rest up to six.
  const FIRST = Math.max(6, trouble);
  if (limited.length === 0 && free.length === 0) return null;
  return (
    <Part
      title="Onde está a ir"
      right={
        trouble > 0 ? (
          <span className={`text-sm ${NEG}`}>{trouble} a precisar de atenção</span>
        ) : (
          <span className={`text-sm ${POS}`}>Tudo dentro dos limites</span>
        )
      }
    >
      <ul ref={list}>
        {limited.map((c, i) => (
          <li key={c.categoryId} data-flip={c.categoryId}>
            {i < FIRST ? (
              <CatRow c={c} tick={tick} month={month} icon={icons.get(c.categoryId) ?? ""} first={i === 0} />
            ) : (
              <Expand open={all}>
                <CatRow c={c} tick={tick} month={month} icon={icons.get(c.categoryId) ?? ""} first={false} />
              </Expand>
            )}
          </li>
        ))}
      </ul>
      {limited.length > FIRST && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          aria-expanded={all}
          className={`press-row flex min-h-10 items-center gap-1.5 text-sm ${LINK}`}
        >
          {all ? "Mostrar menos" : `Ver as outras ${limited.length - FIRST} categorias`}
          <Chevron open={all} />
        </button>
      )}
      {free.length > 0 && (
        <div className={`mt-1 ${LINE}`}>
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="press-row w-full flex items-center gap-3 py-3 text-left">
            <span className={`min-w-0 flex-1 ${muted}`}>
              {free.length} {free.length === 1 ? "categoria" : "categorias"} sem limite
            </span>
            <Eur cents={freeTotal} className="shrink-0 font-medium" />
            <Chevron open={open} className="w-4 h-4 text-tinta/60 dark:text-creme/50" />
          </button>
          <Expand open={open}>
            <ul className="pb-2 text-sm">
              {free.map((c) => (
                <li key={c.categoryId}>
                  <Link to={`/movimentos?mes=${month}&cat=${c.categoryId}`} className="press-row flex items-center gap-2 py-1.5">
                    <span className="w-6 shrink-0 text-center" aria-hidden>
                      {icons.get(c.categoryId)}
                    </span>
                    <span className={`min-w-0 flex-1 truncate ${muted}`}>
                      {c.name}
                      {covers.includes(c.categoryId) && <span className={`ml-2 text-xs ${faint}`}>paga a mesada</span>}
                    </span>
                    <Eur cents={c.spent} className="shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </Expand>
        </div>
      )}
    </Part>
  );
}

function Fixas({ control }: { control: MonthControl }) {
  const fixas = control.categorias.filter((c) => c.grp === "fixa");
  const spent = fixas.reduce((a, c) => a + c.spent, 0);
  const budget = fixas.reduce((a, c) => a + (c.budget ?? 0), 0);
  const pending = control.fixasPendentes;
  return (
    <Part
      title="Contas fixas"
      right={
        <span className="shrink-0 tnum">
          <Eur cents={spent} className="font-medium" />
          {budget > 0 && (
            <span className={`text-sm ${faint}`}>
              {" "}
              de <Eur cents={budget} />
            </span>
          )}
        </span>
      }
    >
      {budget > 0 ? (
        <>
          <Meter value={spent} max={budget} level={spent > budget * 1.05 ? "warn" : "ok"} />
          {pending.length > 0 ? (
            <div className="mt-3 text-sm">
              <p className={muted}>Por pagar</p>
              <ul className="divide-y divide-areia/70 dark:divide-white/10">
                {pending.map((f) => (
                  <li key={f.name} className="flex items-baseline justify-between gap-3 py-1.5">
                    <span className="min-w-0 truncate">{f.name}</span>
                    <Eur cents={f.cents} className="shrink-0" />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className={`mt-2 text-sm ${POS}`}>Todas as contas fixas deste mês estão pagas.</p>
          )}
        </>
      ) : (
        <p className={`text-sm ${faint}`}>
          Ainda não há valores previstos.{" "}
          <Link to="/plano#fixas" className={INLINE_LINK}>
            Definir no Plano
          </Link>
        </p>
      )}
    </Part>
  );
}

function Mesadas({ rows }: { rows: MesadaRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Part title="Mesadas">
      <div className="divide-y divide-areia/70 dark:divide-white/10">
        {rows.map((r) => {
          const pontual =
            r.pontual > 0 ? (
              <>
                , mais <Eur cents={r.pontual} /> pontual
              </>
            ) : null;
          return (
            <div key={r.memberId} className="py-2.5 first:pt-0">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate">{r.name}</span>
                <span className="shrink-0 tnum">
                  <Eur cents={r.levou} className={`font-medium ${r.alem > 0 ? NEG : ""}`} />
                  {r.mesada > 0 && (
                    <span className={`text-sm ${faint}`}>
                      {" "}
                      de <Eur cents={r.mesada} />
                    </span>
                  )}
                </span>
              </div>
              {r.mesada > 0 ? (
                <div className="mt-1.5 flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <Meter value={r.levou} max={r.mesada} level={r.alem > 0 ? "over" : "ok"} />
                  </span>
                  <span className={`shrink-0 text-xs ${r.alem > 0 ? NEG : r.porSair > 0 ? faint : POS}`}>
                    {r.alem > 0 ? (
                      <>
                        <Eur cents={r.alem} /> além da mesada
                      </>
                    ) : r.porSair > 0 ? (
                      <>
                        faltam <Eur cents={r.porSair} />
                      </>
                    ) : (
                      "recebida"
                    )}
                    {pontual}
                  </span>
                </div>
              ) : (
                <p className={`mt-0.5 text-xs ${faint}`}>Sem mesada este mês{pontual}.</p>
              )}
            </div>
          );
        })}
      </div>
    </Part>
  );
}

function Entradas({
  month,
  incomes,
  joanaDuet,
  joana,
  joanaArrived,
  duetLoading,
  total,
}: {
  month: string;
  incomes: IncomeProgress;
  joanaDuet: number | null;
  joana: JoanaGap | null;
  joanaArrived: number;
  duetLoading: boolean;
  total: number;
}) {
  const showJoana = month >= JOANA_FROM;
  return (
    <Part
      title="Entradas"
      right={
        <Link to={`/movimentos?mes=${month}&vista=entradas`} className={`press-row -my-2.5 inline-flex min-h-10 items-center text-sm ${LINK}`}>
          Ver todas
        </Link>
      }
    >
      <div className="divide-y divide-areia/70 dark:divide-white/10">
        {/* Each row opens its own movements, like Joana's row opens her Duet history
            (all of the month's incomes while nothing of it came in, rather than an empty list). */}
        {incomes.groups.map((g) => (
          <Link
            key={g.kind}
            to={`/movimentos?mes=${month}&vista=entradas${g.arrived > 0 ? `&linha=${g.line}` : ""}`}
            className="press-row flex items-center gap-3 py-2.5"
          >
            <Check done={g.pending === 0} on="já entrou" off="por entrar" />
            <span className="min-w-0 flex-1">
              <span className={`block truncate ${g.pending === 0 ? "" : "font-medium"}`}>{g.label}</span>
              {g.pending > 0 && (
                <span className={`block text-xs ${faint}`}>
                  {g.arrived > 0 ? (
                    <>
                      faltam <Eur cents={g.pending} /> (dia {g.day})
                    </>
                  ) : (
                    `esperado no dia ${g.day}`
                  )}
                </span>
              )}
            </span>
            <Eur cents={g.pending === 0 ? g.arrived : g.expected} className={`shrink-0 ${g.pending === 0 ? "" : faint}`} />
          </Link>
        ))}
        {showJoana && (
          <Link to="/meses/joana" className="press-row flex items-center gap-3 py-2.5">
            {/* A new Check once Duet answered: the tick shows at once, it doesn't play as if just confirmed. */}
            <Check
              key={duetLoading ? "wait" : "ready"}
              done={joana != null && joana.missing === 0 && (joanaDuet ?? 0) > 0}
              on="já entrou"
              off="por entrar"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate">Joana</span>
              <span className={`block text-xs ${faint}`}>
                {joanaDuet != null && joana ? (
                  joana.missing > 0 ? (
                    <>
                      recebeu <Eur cents={joanaDuet} /> na Duet, faltam <Eur cents={joana.missing} />
                    </>
                  ) : joana.waived > 0 ? (
                    "o resto não é dívida"
                  ) : (
                    <>
                      recebeu <Eur cents={joanaDuet} /> na Duet
                    </>
                  )
                ) : duetLoading ? (
                  "a ver a Duet…"
                ) : (
                  "sem dados da Duet"
                )}
              </span>
            </span>
            <Eur cents={joanaArrived} className="shrink-0" />
          </Link>
        )}
        {incomes.groups.length === 0 && !showJoana && (
          <p className="py-3 text-sm">
            Ainda não há entradas previstas.{" "}
            <Link to="/plano#entradas" className={INLINE_LINK}>
              Adicionar no Plano
            </Link>
          </p>
        )}
        <div className="flex items-baseline justify-between gap-3 py-2.5 font-semibold">
          <span>Já entrou este mês</span>
          <Eur cents={total} />
        </div>
      </div>
    </Part>
  );
}
