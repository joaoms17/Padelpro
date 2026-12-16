import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { EngineData } from "@/data/engine";
import { lastDayOf, loadDuetEvents, loadDuetReceipts, type DuetReceiptsResult, type DuetResult } from "@/data/duet";
import { useJoanaWaivers } from "@/data/incomes";
import { addMonth } from "@/lib/forecast";
import { JOANA_FROM } from "@/lib/month";
import { agreeEuros, type JoanaGap } from "@/lib/meses";
import { monthName, monthTitle } from "@/lib/format";
import {
  bookedMonths,
  byProject,
  joanaMonthRows,
  joanaNow,
  joanaStats,
  joanaTransfers,
  joanaUnclassified,
  pct,
  rangeLabel,
  type Receipt,
} from "@/lib/joanaView";
import type { MonthsView } from "@/lib/view";
import { Eur, Section, Skeleton } from "./kit";
import { Chevron, Expand } from "./motion";
// Plain amounts, not progress: grey bars, as on Este mês while nothing needs attention.
import { Meter } from "./Resumo";

const muted = "text-tinta/60 dark:text-creme/60";
const faint = "text-tinta/60 dark:text-creme/50";
const POS = "text-petroleo dark:text-petroleo";
const NEG = "text-terracota dark:text-terracota";
const LINK = "press-row font-medium text-petroleo dark:text-petroleo";
const LIST = "divide-y divide-areia/70 dark:divide-white/10";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "2026-09-12" → "12/09". */
const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const joanaCents = (view: MonthsView, m: string) => view.real.get(m)?.entradas.find((l) => l.key === "joana")?.cents ?? 0;

/** A date and what it was, side by side (no separator dot). */
function Dated({ date, children }: { date: string; children: ReactNode }) {
  return (
    <span className="min-w-0 flex gap-2">
      <span className={`tnum shrink-0 ${faint}`}>{dayMonth(date)}</span>
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

/**
 * Joana's months on Duet: her monthly average first, then month by month, per
 * project, what is booked and what reached the account.
 *
 * The big number is uncovered only when it arrives after a skeleton that was
 * on screen: the page's (`reveal`) or this view's own Duet wait. When the view
 * came in by a slide (`slid`), a Duet answer that lands during the slide just
 * shows, so the two never play together.
 */
export function JoanaHistory({ data, view, reveal = false, slid = false }: { data: EngineData; view: MonthsView; reveal?: boolean; slid?: boolean }) {
  const current = view.current;
  const today = data.ctx.today;
  // One call each: the last 12 complete months and this one, and this month plus the next 6.
  const from = `${addMonth(current, -12)}-01`;
  const [receipts, setReceipts] = useState<DuetReceiptsResult | null>(null);
  const [events, setEvents] = useState<DuetResult | null>(null);
  useEffect(() => {
    let alive = true;
    setReceipts(null);
    void loadDuetReceipts(from, today).then((r) => alive && setReceipts(r));
    return () => {
      alive = false;
    };
  }, [from, today]);
  // The Duet skeleton shows after 150 ms (skeleton-wait); after a slide, wait for it to end too.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (receipts) return;
    const t = setTimeout(() => setWaited(true), slid ? 300 : 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipts]);
  useEffect(() => {
    let alive = true;
    setEvents(null);
    void loadDuetEvents(`${current}-01`, lastDayOf(addMonth(current, 6))).then((r) => alive && setEvents(r));
    return () => {
      alive = false;
    };
  }, [current]);
  const { waivers } = useJoanaWaivers(data.householdId);

  // What reached the account: the months with whole bank data.
  const bank = useMemo(() => Object.fromEntries(view.closed.map((m) => [m, joanaCents(view, m)])), [view]);
  const transfers = useMemo(() => {
    const months = view.months.filter((m) => m >= addMonth(current, -12));
    return joanaTransfers(months.map((m) => view.real.get(m)!), data.txs);
  }, [view, current, data.txs]);
  const odd = useMemo(() => joanaUnclassified(data.txs, data.ctx, from), [data, from]);

  const list = useMemo<Receipt[]>(() => (receipts?.configured && !receipts.error ? receipts.receipts : []), [receipts]);
  const eventList = useMemo(() => (events?.configured && !events.error ? events.events : null), [events]);
  const stats = useMemo(() => joanaStats(list, current), [list, current]);
  const rows = useMemo(() => joanaMonthRows(list, current, bank, waivers ?? {}), [list, current, bank, waivers]);
  const projects = useMemo(() => byProject(list, stats.months), [list, stats.months]);
  const now = useMemo(
    () => joanaNow(list, eventList ?? [], current, joanaCents(view, current), waivers?.[current] ?? 0),
    [list, eventList, current, view, waivers],
  );
  const booked = useMemo(() => (eventList ? bookedMonths(eventList, current) : []), [eventList, current]);
  const several = stats.months.length > 1;

  return (
    <div className="space-y-8">
      {!receipts ? (
        <div className="skeleton-wait space-y-4" role="status" aria-label="A ver a Duet">
          <Skeleton className="h-14 w-48" />
          <Skeleton className="h-4 w-full max-w-xs" />
          <div className="space-y-3 pt-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex justify-between gap-6">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-4 w-16" />
                </div>
                <Skeleton className="h-2 w-full" />
              </div>
            ))}
          </div>
        </div>
      ) : receipts.error ? (
        <p className={`text-sm ${NEG}`}>Não consegui ver a Duet: {receipts.error}</p>
      ) : !receipts.configured ? (
        <p className={`text-sm ${muted}`}>A ligação à Duet não está configurada, por isso não há histórico da Joana para mostrar.</p>
      ) : (
        <>
          <Summary stats={stats} reveal={waited || reveal} />

          {rows.length > 0 && (
            <Section title="Mês a mês">
              <div className={LIST}>
                {rows.map((r) => (
                  <Expandable
                    key={r.month}
                    head={
                      <>
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium">
                            {monthTitle(r.month)}
                            {several && stats.best?.month === r.month && <span className={`ml-2 text-xs font-normal ${POS}`}>melhor</span>}
                            {several && stats.weakest?.month === r.month && <span className={`ml-2 text-xs font-normal ${faint}`}>mais fraco</span>}
                          </span>
                          <Eur cents={r.cents} className="shrink-0 font-medium" />
                        </div>
                        <div className="mt-1.5">
                          <Meter value={r.cents} max={stats.best?.cents ?? 0} />
                        </div>
                      </>
                    }
                    sub={
                      <>
                        {plural(r.count, "pagamento", "pagamentos")}
                        {r.bank != null && (
                          <>
                            , {agreeEuros(r.bank, "chegou", "chegaram")} <Eur cents={r.bank} /> à conta
                            <GapNote gap={waivers ? r.gap : null} duet={r.cents} />
                          </>
                        )}
                      </>
                    }
                    canOpen={r.count > 0}
                  >
                    <ReceiptList receipts={r.receipts} month={r.month} bankMonth={view.months.includes(r.month)} />
                  </Expandable>
                ))}
              </div>
              {rows.some((r) => r.bank != null && r.month < JOANA_FROM) && (
                <p className={`mt-2 text-xs ${faint}`}>Antes de novembro a Joana ainda não passava tudo para a conta, por isso não é dívida.</p>
              )}
            </Section>
          )}

          <Section title={`${cap(monthName(current))} até hoje`}>
            <div className={LIST}>
              <Expandable
                head={
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">Recebido na Duet até hoje</span>
                    <Eur cents={now.cents} className="shrink-0 font-medium" />
                  </div>
                }
                sub={
                  <>
                    {plural(now.count, "pagamento", "pagamentos")}
                    {now.bank != null && (
                      <>
                        , {agreeEuros(now.bank, "chegou", "chegaram")} <Eur cents={now.bank} /> à conta
                        <GapNote gap={waivers ? now.gap : null} duet={now.cents} />
                      </>
                    )}
                  </>
                }
                canOpen={now.count > 0}
              >
                <ReceiptList receipts={now.receipts} month={current} bankMonth={view.months.includes(current)} />
              </Expandable>
              <div className="py-3 text-sm">
                {!events ? (
                  <div className="skeleton-wait flex justify-between gap-6" role="status" aria-label="A ver os eventos">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-4 w-16" />
                  </div>
                ) : events.error ? (
                  <p className={NEG}>Não consegui ver os eventos: {events.error}</p>
                ) : (
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      Ainda por receber na Duet
                      <span className={`block text-xs ${faint}`}>
                        {now.pending > 0 ? plural(now.pending, "evento deste mês", "eventos deste mês") : "Nada por receber dos eventos deste mês."}
                      </span>
                    </span>
                    <Eur cents={now.toReceive} className="shrink-0 font-medium" />
                  </div>
                )}
              </div>
            </div>
          </Section>

          {booked.length > 0 && <Booked booked={booked} average={stats.average} />}

          {projects.length > 0 && (
            <Section title="Por projeto">
              <div className="space-y-3">
                {projects.map((p) => (
                  <div key={p.project}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">
                        {p.project}
                        <span className={`ml-2 text-xs ${faint}`}>{plural(p.count, "pagamento", "pagamentos")}</span>
                      </span>
                      <span className="shrink-0">
                        <Eur cents={p.cents} className="font-medium" />
                        <span className={`ml-1.5 text-xs ${faint}`}>{pct(p.share)}</span>
                      </span>
                    </div>
                    <div className="mt-1">
                      <Meter value={p.share} max={1} />
                    </div>
                  </div>
                ))}
                <p className={`text-xs ${faint}`}>Nos meses completos, {rangeLabel(stats.months)}.</p>
              </div>
            </Section>
          )}
        </>
      )}

      {/* Only once Duet has answered: shown earlier, the month rows would land above it and push it off the screen. */}
      {receipts && <Transfers odd={odd} transfers={transfers} current={current} />}
    </div>
  );
}

/** Her transfers into the account, month by month (with any entry in her name the app doesn't count as hers). */
function Transfers({ odd, transfers, current }: { odd: EngineData["txs"]; transfers: ReturnType<typeof joanaTransfers>; current: string }) {
  return (
    <Section title="Transferências para a conta">
      {odd.length > 0 && (
        <div className="mb-3 rounded-2xl bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200 space-y-1">
          <p className="font-medium">
            {odd.length === 1 ? "Há 1 entrada" : `Há ${odd.length} entradas`} com o nome da Joana que não {odd.length === 1 ? "conta" : "contam"} como dela:
          </p>
          {odd.map((t) => (
            <Link
              key={t.id}
              to={`/movimentos?mes=${t.booking_date.slice(0, 7)}&vista=entradas`}
              className="press-row flex min-h-10 items-center justify-between gap-3 text-xs"
            >
              <Dated date={t.booking_date}>{t.description_raw}</Dated>
              <Eur cents={t.amount_cents} className="shrink-0" />
            </Link>
          ))}
          <p className="text-xs">Se for dela, muda a categoria em Movimentos.</p>
        </div>
      )}
      {transfers.length === 0 ? (
        <p className={`text-sm ${muted}`}>Ainda não há movimentos do banco.</p>
      ) : (
        <div className={LIST}>
          {transfers.map((m) => (
            <div key={m.month} className="py-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate font-medium">
                  {monthTitle(m.month)}
                  {m.month === current && <span className={`ml-2 text-xs font-normal ${faint}`}>até hoje</span>}
                </span>
                <Eur cents={m.cents} className="shrink-0 font-medium" />
              </div>
              {m.transfers.length === 0 ? (
                <p className={`text-xs ${faint}`}>Nenhuma transferência.</p>
              ) : (
                <>
                  <ul className="mt-1 space-y-0.5 text-xs">
                    {m.transfers.map((t) => (
                      <li key={t.id} className="flex items-baseline justify-between gap-3">
                        <Dated date={t.date}>{t.title}</Dated>
                        <Eur cents={t.cents} className="shrink-0" />
                      </li>
                    ))}
                  </ul>
                  <Link to={`/movimentos?mes=${m.month}&vista=entradas&linha=joana`} className={`inline-flex min-h-10 items-center text-xs ${LINK}`}>
                    Ver em Movimentos
                  </Link>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/** The one big number: her average month on Duet, the one the plan counts on. */
function Summary({ stats, reveal }: { stats: ReturnType<typeof joanaStats>; reveal: boolean }) {
  const n = stats.months.length;
  if (stats.average == null) {
    return <p className={`text-sm ${muted}`}>Nada recebido na Duet nos últimos 12 meses completos.</p>;
  }
  const range = rangeLabel(stats.months);
  return (
    <section>
      {/* Uncovered once, when it arrives after a skeleton that was on screen. */}
      <div className={reveal ? "reveal" : undefined}>
        <p className="font-display text-[4.25rem] leading-none tnum">
          <Eur cents={stats.average} />
          <span className={`ml-1 text-2xl ${muted}`}>/mês</span>
        </p>
      </div>
      <p className="mt-3">
        É o que a Joana recebe em média por mês na Duet, {n === 1 ? `em ${range}` : `nos ${n} meses completos ${range}`}. O{" "}
        {/* Inside the sentence: the padding makes it a 40px target without moving the lines. */}
        <Link to="/plano#joana" className={`${LINK} py-2.5`}>
          Plano
        </Link>{" "}
        conta com esta média.
      </p>
      <p className={`mt-1 text-sm ${muted}`}>Desde novembro, a Joana põe na conta tudo o que recebe na Duet.</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
        <Fig label="Mediana" value={<Eur cents={stats.median ?? 0} />} />
        <Fig label={`Total dos ${plural(n, "mês", "meses")}`} value={<Eur cents={stats.total} />} />
        {n > 1 && stats.best && <Fig label="Melhor mês" value={<Eur cents={stats.best.cents} />} sub={`em ${monthName(stats.best.month)}`} />}
        {n > 1 && stats.weakest && <Fig label="Mais fraco" value={<Eur cents={stats.weakest.cents} />} sub={`em ${monthName(stats.weakest.month)}`} />}
      </dl>
    </section>
  );
}

function Fig({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className={`text-xs ${faint}`}>{label}</dt>
      <dd className="font-medium">
        {value}
        {sub && <span className={`ml-1.5 text-xs font-normal ${muted}`}>{sub}</span>}
      </dd>
    </div>
  );
}

/** ", faltam 300 €" / ", o resto não é dívida" / "✓", only from November (gap set). */
function GapNote({ gap, duet }: { gap: JoanaGap | null; duet: number }) {
  if (!gap) return null;
  if (gap.missing > 0) {
    return (
      <>
        ,{" "}
        <span className={NEG}>
          faltam <Eur cents={gap.missing} />
        </span>
      </>
    );
  }
  if (gap.waived > 0) return <span>, o resto não é dívida</span>;
  return duet > 0 ? <span className={POS}> ✓</span> : null;
}

/** A row that opens to its details in place, right under it (tap anywhere on it). */
function Expandable({ head, sub, canOpen, children }: { head: ReactNode; sub: ReactNode; canOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="py-3">
      <button
        className={`flex w-full items-start gap-2 text-left ${canOpen ? "press-row" : ""}`}
        onClick={() => setOpen((o) => !o)}
        disabled={!canOpen}
        aria-expanded={canOpen ? open : undefined}
      >
        <span className="min-w-0 flex-1">
          {head}
          <span className={`mt-1 block text-xs ${faint}`}>{sub}</span>
        </span>
        {canOpen ? (
          <Chevron open={open} className="mt-1 w-4 h-4 text-tinta/60 dark:text-creme/50" />
        ) : (
          <span className="w-4 shrink-0" aria-hidden />
        )}
      </button>
      {canOpen && <Expand open={open}>{children}</Expand>}
    </div>
  );
}

function ReceiptList({ receipts, month, bankMonth }: { receipts: Receipt[]; month: string; bankMonth: boolean }) {
  return (
    <div className="mt-2 rounded-xl bg-areia/30 dark:bg-white/5 px-3 py-2 text-xs space-y-1">
      <ul className="space-y-1">
        {receipts.map((x, i) => (
          <li key={`${x.date}-${i}`} className="flex items-baseline justify-between gap-3">
            <Dated date={x.date}>
              {x.title}
              {x.project && <span className={`block truncate ${faint}`}>{x.project}</span>}
            </Dated>
            <Eur cents={x.amount_cents} className="shrink-0" />
          </li>
        ))}
      </ul>
      {bankMonth && (
        <Link to={`/meses/${month}`} className={`inline-flex min-h-10 items-center ${LINK}`}>
          Ver {monthName(month)} em Meses
        </Link>
      )}
    </div>
  );
}

function Booked({ booked, average }: { booked: ReturnType<typeof bookedMonths>; average: number | null }) {
  const max = Math.max(average ?? 0, ...booked.map((b) => b.cents));
  return (
    <Section title="Próximos meses">
      <div className="space-y-3">
        <p className={`text-xs ${faint}`}>Já marcado na Duet (o valor dos eventos).</p>
        {booked.map((b) => (
          <div key={b.month}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">
                {cap(monthName(b.month))}
                <span className={`ml-2 text-xs ${faint}`}>{b.count === 0 ? "nada marcado" : plural(b.count, "evento", "eventos")}</span>
              </span>
              <Eur cents={b.cents} className="shrink-0 font-medium" />
            </div>
            <div className="mt-1">
              <Meter value={b.cents} max={max} tick={average != null && max > 0 ? average / max : undefined} />
            </div>
          </div>
        ))}
        {average != null && (
          <p className={`text-xs ${faint}`}>
            A marca é a média dela (<Eur cents={average} />
            /mês). Ainda podem entrar mais eventos.
          </p>
        )}
      </div>
    </Section>
  );
}
