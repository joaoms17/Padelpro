import { Link } from "react-router-dom";
import { Eur, Fold } from "@/components/kit";
import { InlineSkeleton } from "@/components/Resumo";
import type { ForecastItem } from "@/lib/esteMes";
import { monthDay } from "@/lib/format";

/**
 * Where the house account ends the month: today's balance, plus what is still
 * to come in, minus what is still to go out. While `waitingFor` names
 * something still loading (Joana's Duet money), the totals that depend on it
 * show a placeholder, so they appear once with their final value.
 */
export function ForecastCard({
  month,
  balanceToday,
  toCome,
  toGo,
  waitingFor = null,
}: {
  month: string;
  balanceToday: number | null;
  toCome: ForecastItem[];
  toGo: ForecastItem[];
  /** A line still to come that is not known yet, e.g. "Joana: a ver a Duet…". */
  waitingFor?: string | null;
}) {
  const last = monthDay(month, "last");
  if (balanceToday == null) {
    return (
      <p className="py-3.5 text-sm text-tinta/60 dark:text-creme/60">
        Ainda não há saldo do banco: a previsão para {last} aparece quando o banco for atualizado.{" "}
        <Link to="/ligar-banco" className="-my-2.5 inline-flex min-h-10 items-center text-petroleo dark:text-petroleo font-semibold">
          Ligar o banco
        </Link>
      </p>
    );
  }
  const ready = waitingFor == null;
  const come = toCome.filter((l) => l.cents > 0);
  const go = toGo.filter((l) => l.cents > 0);
  const comeTotal = come.reduce((a, l) => a + l.cents, 0);
  const end = balanceToday + comeTotal - go.reduce((a, l) => a + l.cents, 0);

  const tone = end < 0 ? "text-terracota dark:text-terracota" : "text-petroleo dark:text-petroleo";
  return (
    <Fold
      title="Saldo no fim do mês"
      sub={
        <>
          hoje <Eur cents={balanceToday} />, previsão a {last}
        </>
      }
      right={ready ? <Eur cents={end} className={`text-xl font-display ${tone}`} /> : <InlineSkeleton className="h-6 w-20" />}
    >
      <div className="text-sm divide-y divide-areia/70 dark:divide-white/10">
        <Line label="Saldo hoje" cents={balanceToday} />
        <div className="py-1.5">
          <Line label="Ainda vai entrar" cents={ready ? comeTotal : null} sign="+" bare />
          {come.map((l) => (
            <Line key={l.label} label={l.label} cents={l.cents} sub />
          ))}
          {!ready ? (
            <p className="pl-4 py-0.5 text-xs text-tinta/60 dark:text-creme/60">{waitingFor}</p>
          ) : (
            come.length === 0 && <p className="text-xs text-tinta/60 dark:text-creme/50">Já entrou tudo o que era esperado.</p>
          )}
        </div>
        {go.map((l) => (
          <Line key={l.label} label={l.label} cents={l.cents} sign="−" />
        ))}
        <div className="flex items-baseline justify-between gap-3 pt-2 font-semibold">
          <span className="min-w-0 truncate">= Previsão a {last}</span>
          {ready ? (
            <Eur cents={end} className={`shrink-0 ${end < 0 ? "text-terracota dark:text-terracota" : ""}`} />
          ) : (
            <InlineSkeleton className="h-4 w-16" />
          )}
        </div>
      </div>
      {ready && end < 0 && (
        <p className="mt-2 text-xs text-terracota dark:text-terracota">A conta acaba o mês a negativo: vai ser preciso ir à poupança.</p>
      )}
    </Fold>
  );
}

function Line({
  label,
  cents,
  sign,
  sub = false,
  bare = false,
}: {
  label: string;
  /** null: still loading. */
  cents: number | null;
  sign?: "+" | "−";
  sub?: boolean;
  bare?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${bare ? "" : sub ? "pl-4 text-xs text-tinta/60 dark:text-creme/60 py-0.5" : "py-1.5"}`}
    >
      <span className="min-w-0 truncate">
        {sign && <span className="text-tinta/60 dark:text-creme/50">{sign} </span>}
        {label}
      </span>
      <span className="shrink-0 tnum">
        {cents == null ? (
          <InlineSkeleton className="h-4 w-14" />
        ) : sign === "−" ? (
          <Eur cents={-cents} />
        ) : sign === "+" ? (
          <Eur cents={cents} signed />
        ) : (
          <Eur cents={cents} />
        )}
      </span>
    </div>
  );
}
