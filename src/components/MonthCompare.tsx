import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { eligible } from "@/lib/month";
import { compactEuros, compareRows, type CompareRow } from "@/lib/meses";
import { addMonth } from "@/lib/forecast";
import { monthName, monthShort } from "@/lib/format";
import { joanaStats } from "@/lib/joanaView";
import { duetByMonth } from "@/lib/planView";
import { lastDayOf, loadDuetReceipts, type DuetReceiptsResult } from "@/data/duet";
import type { MonthsView } from "@/lib/view";
import { Eur } from "./kit";
import { Chevron, Expand } from "./motion";

/** At most this many months side by side (the table must fit a phone). */
const MAX_MONTHS = 4;

const faint = "text-tinta/60 dark:text-creme/50";
/** Zeros and dashes: they recede next to the amounts, but stay readable (4.5:1). */
const ghost = faint;
const LINE = "border-t border-areia/70 dark:border-white/10";
/** A footnote that leads somewhere: the whole line is the target, 40px tall. */
const NOTE_LINK = "press-row flex min-h-10 items-center";
const ACTION = "font-semibold text-petroleo dark:text-petroleo";
const join = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

/** The closed months side by side (sem pontuais) with the averages the plan uses. */
export function MonthCompare({ view, members }: { view: MonthsView; members: { id: string; display_name: string }[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // What Joana received on Duet: the last 12 complete months (the compared
  // ones are among them), averaged as the plan does.
  const current = view.current;
  const [receipts, setReceipts] = useState<DuetReceiptsResult | null>(null);
  useEffect(() => {
    let alive = true;
    void loadDuetReceipts(`${addMonth(current, -12)}-01`, lastDayOf(addMonth(current, -1))).then((r) => alive && setReceipts(r));
    return () => {
      alive = false;
    };
  }, [current]);
  const duet = useMemo(() => {
    if (!receipts?.configured || receipts.error) return null;
    const s = joanaStats(receipts.receipts, current);
    // count: the row says "média de N meses", since it isn't the mean of the months shown.
    return { byMonth: duetByMonth(receipts.receipts), average: s.average, count: s.months.length };
  }, [receipts, current]);
  const { months, sem, rows } = useMemo(() => {
    const months = view.closed.slice(-MAX_MONTHS);
    const sem = months.map((m) => view.semPontuais.get(m)!);
    const real = months.map((m) => view.real.get(m)!);
    return { months, sem, rows: compareRows(sem, real, view.averages, members, duet) };
  }, [view, members, duet]);
  const hidden = view.closed.length - months.length;
  const notEligible = new Set(sem.filter((b) => !eligible(b)).map((b) => b.month));
  const avgMonths = view.averages.months;
  const outOfAverage = [...notEligible].filter((m) => !avgMonths.includes(m));

  if (months.length === 0) {
    return (
      <p className="text-sm text-tinta/60 dark:text-creme/60">
        Ainda não há nenhum mês fechado para comparar. O primeiro mês completo aparece aqui quando acabar.
      </p>
    );
  }

  const cell = (r: CompareRow, i: number) => {
    if (r.pair) {
      const p = r.pair[i];
      if (!p.inn && !p.out) return <span className={ghost}>—</span>;
      return (
        <span className="block leading-tight">
          {p.inn > 0 && <span className="block text-petroleo">+{compactEuros(p.inn)}</span>}
          {p.out > 0 && <span className="block">−{compactEuros(p.out)}</span>}
        </span>
      );
    }
    const v = r.values[i];
    if (r.kind === "result") return <span className={v < 0 ? "text-terracota" : "text-petroleo"}>{compactEuros(v)}</span>;
    return v === 0 ? <span className={ghost}>0</span> : compactEuros(v);
  };
  const avgCell = (r: CompareRow) =>
    r.avg == null ? (
      <span className={ghost}>—</span>
    ) : r.kind === "result" ? (
      <span className={r.avg < 0 ? "text-terracota" : "text-petroleo"}>{compactEuros(r.avg)}</span>
    ) : (
      compactEuros(r.avg)
    );

  const line = (r: CompareRow) => {
    const canOpen = !!r.children?.length;
    const isOpen = !!open[r.key];
    const strong = r.kind === "total" || r.kind === "result";
    // A row that opens is a bigger target.
    const py = canOpen ? "py-3" : "py-2";
    const label = (
      <span className={`flex items-start gap-0.5 break-words leading-tight ${r.kind === "sub" ? "pl-2 text-tinta/70 dark:text-creme/70" : ""}`}>
        <span className="min-w-0">
          {r.label}
          {r.note && <span className={`block ${faint}`}>{r.note}</span>}
        </span>
        {canOpen && <Chevron open={isOpen} className="mt-px w-3 h-3 text-tinta/60 dark:text-creme/50" />}
      </span>
    );
    return (
      <Fragment key={r.key}>
        <tr className={`${r.kind === "result" ? "border-t-2 border-tinta/20 dark:border-creme/20" : LINE} ${strong ? "font-medium" : ""}`}>
          <td className={`${py} pr-1 align-top`}>
            {canOpen ? (
              <button
                className="press-row text-left w-full -my-3 py-3"
                aria-expanded={isOpen}
                onClick={() => setOpen((o) => ({ ...o, [r.key]: !o[r.key] }))}
              >
                {label}
              </button>
            ) : (
              label
            )}
          </td>
          {months.map((m, i) => (
            <td key={m} className={`${py} px-0.5 text-right align-top tnum`}>
              {cell(r, i)}
            </td>
          ))}
          <td className={`${py} pl-0.5 text-right align-top tnum font-semibold`}>{avgCell(r)}</td>
        </tr>
        {canOpen && r.children!.map((c) => <ChildRow key={c.key} open={isOpen} label={c.label} cells={months.map((_, i) => cell(c, i))} avg={avgCell(c)} />)}
      </Fragment>
    );
  };

  const sobrou = view.averages.sobrou;

  return (
    <div className="space-y-6">
      {avgMonths.length > 0 && (
        <section>
          {/* Neutral like every screen's big number; orange only when it is bad (it faltou). */}
          <p className={`font-display text-[4.25rem] leading-none tnum ${sobrou < 0 ? "text-terracota dark:text-terracota" : ""}`}>
            <Eur cents={Math.abs(sobrou)} />
          </p>
          <p className="mt-3">
            É o que {sobrou < 0 ? "faltou" : "sobrou"} em média por mês, sem os extras pontuais. A média é de {avgMonths.length}{" "}
            {avgMonths.length === 1 ? "mês" : "meses"} ({join(avgMonths.map((m) => monthName(m).slice(0, 3)))})
            {view.averages.provisorio && ", ainda com movimentos sem categoria"}.
          </p>
          <Link to="/definicoes" className={`${NOTE_LINK} mt-1 text-sm ${faint}`}>
            <span className="min-w-0">
              Para médias mais fiáveis, importa extratos antigos: em <span className={ACTION}>Definições</span>, abre Avançado.
            </span>
          </Link>
        </section>
      )}

      <div>
        <table className="w-full table-fixed text-[11px] leading-snug">
          <colgroup>
            <col className="w-[32%]" />
            {months.map((m) => (
              <col key={m} />
            ))}
            <col />
          </colgroup>
          <thead>
            <tr className="text-tinta/60 dark:text-creme/50">
              <th className="text-left font-normal pb-1.5">€ por mês</th>
              {months.map((m) => (
                <th key={m} className="text-right font-semibold pb-1.5 px-0.5">
                  {monthShort(m)}
                  {notEligible.has(m) && "*"}
                </th>
              ))}
              <th className="text-right font-semibold pb-1.5 pl-0.5 text-tinta dark:text-creme">Média</th>
            </tr>
          </thead>
          <tbody>{rows.map((r) => line(r))}</tbody>
        </table>
        <div className={`mt-2 space-y-1 text-[11px] ${faint}`}>
          <p>Sem pontuais (exceto a última linha). Toca em Contas fixas ou Dia a dia para ver as categorias.</p>
          {notEligible.size > 0 && (
            <Link to={`/movimentos?mes=${[...notEligible][0]}&vista=categorizar`} className={`${NOTE_LINK} text-amber-800 dark:text-amber-300`}>
              <span className="min-w-0">
                * ainda com movimentos sem categoria
                {outOfAverage.length > 0 && ", por isso fica fora da média"}. <span className={ACTION}>Categorizar</span>
              </span>
            </Link>
          )}
          {duet && (
            <Link to="/meses/joana" className={NOTE_LINK}>
              <span className="min-w-0">
                Joana na Duet: o que recebeu lá (não soma no Entrou), com a média do Plano. <span className={ACTION}>Ver o histórico</span>
              </span>
            </Link>
          )}
          {receipts?.error && <p className="text-terracota dark:text-terracota">Não consegui ver a Duet: {receipts.error}</p>}
          {hidden > 0 && <p>Mostro os últimos {MAX_MONTHS} meses fechados.</p>}
        </div>
      </div>

      <Link to="/plano#dia-a-dia" className="btn-primary w-full min-h-12">
        Usar estas médias no Plano
      </Link>
    </div>
  );
}

/** A category under Contas fixas or Dia a dia: it opens in place, under its row. */
function ChildRow({ open, label, cells, avg }: { open: boolean; label: ReactNode; cells: ReactNode[]; avg: ReactNode }) {
  const box = (content: ReactNode, cls: string) => (
    <Expand open={open}>
      <div className={`py-1.5 ${LINE} ${cls}`}>{content}</div>
    </Expand>
  );
  return (
    <tr className="bg-areia/25 dark:bg-white/[0.03]">
      <td className="p-0 align-top">{box(<span className="block break-words leading-tight">{label}</span>, "pl-3 pr-1 text-tinta/60 dark:text-creme/60")}</td>
      {cells.map((c, i) => (
        <td key={i} className="p-0 align-top">
          {box(c, "px-0.5 text-right tnum")}
        </td>
      ))}
      <td className="p-0 align-top">{box(avg, "pl-0.5 text-right tnum font-semibold")}</td>
    </tr>
  );
}
