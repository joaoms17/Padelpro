// The first look of Este mês: the account's balance (the one big number) with
// the end of the last months as bars, then, smaller, what the two of you took
// and whether what each of you brings in is already in the account.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Eur } from "@/components/kit";
import { EASE, Reveal } from "@/components/motion";
import { compactEuros, type JoanaGap } from "@/lib/meses";
import { comArtigo } from "@/lib/esteMes";
import { VOCES_MARK, balanceChange, type BalancePoint, type OwedStatus, type VocesPoint } from "@/lib/resumo";
import { formatEuros } from "@/lib/format";

const muted = "text-tinta/60 dark:text-creme/60";
const faint = "text-tinta/60 dark:text-creme/50";
const POS = "text-petroleo dark:text-petroleo";
const NEG = "text-terracota dark:text-terracota";
const AMBER = "text-amber-800 dark:text-amber-300";

/**
 * A thin bar against a limit. It stays grey while all is well and only takes
 * a colour when it needs attention (amber: close, orange: over). `tick` (0–1)
 * marks where the month is.
 */
export function Meter({ value, max, tick, level = "ok" }: { value: number; max: number; tick?: number; level?: "ok" | "warn" | "over" }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  const color = level === "over" ? "bg-terracota" : level === "warn" ? "bg-amber-500" : "bg-tinta/30 dark:bg-creme/35";
  return (
    <div className="relative h-1.5 rounded-full bg-areia/60 dark:bg-white/10 overflow-hidden">
      <div
        className={`h-full rounded-full ${color} transition-[width,background-color] duration-300 motion-reduce:transition-none`}
        style={{ width: `${pct}%`, transitionTimingFunction: EASE }}
      />
      {tick != null && <div className="absolute top-0 h-full w-0.5 bg-tinta/70 dark:bg-creme/70" style={{ left: `${Math.min(100, tick * 100)}%` }} />}
    </div>
  );
}

/**
 * A grey placeholder inside a line of text, for an amount still loading. Like
 * the screen's skeleton, it only shows if the wait lasts more than a moment.
 */
export function InlineSkeleton({ className = "h-4 w-16" }: { className?: string }) {
  return (
    <span className="skeleton-wait inline-block align-middle">
      <span aria-hidden className={`skeleton inline-block align-middle ${className}`} />
      <span className="sr-only">a carregar</span>
    </span>
  );
}

/**
 * The account's balance, big, with one sentence on how it moved since the
 * end of last month and the end of the months before as bars.
 */
export function Saldo({
  balance,
  series,
  prevLabel,
  reveal = false,
  note,
  children,
}: {
  balance: number | null;
  series: BalancePoint[];
  prevLabel: string | null;
  /** Uncover the number with a mask: only when it comes in after the loading skeleton was on screen. */
  reveal?: boolean;
  /** Right under the sentence: how fresh the bank data is. */
  note?: ReactNode;
  /** Under the bars: what waits to be done. */
  children?: ReactNode;
}) {
  if (balance == null) {
    return (
      <section>
        <p className={muted}>
          Ainda não há saldo do banco.{" "}
          <Link to="/ligar-banco" className="-my-2 inline-flex min-h-10 items-center font-semibold text-petroleo dark:text-petroleo">
            Ligar o banco
          </Link>
        </p>
        {note && <div className="mt-1">{note}</div>}
        {children && <div className="mt-1">{children}</div>}
      </section>
    );
  }
  const change = balanceChange(series);
  const max = Math.max(1, ...series.map((p) => Math.abs(p.cents)));
  const hero = (
    <p className={`font-display text-[4.25rem] leading-none tnum ${balance < 0 ? NEG : "text-tinta dark:text-creme"}`}>
      <Eur cents={balance} />
    </p>
  );
  return (
    <section aria-label="Saldo da conta">
      {reveal ? <Reveal>{hero}</Reveal> : hero}
      <p className={`mt-3 ${muted}`}>
        Saldo da conta hoje
        {change != null && prevLabel ? (
          change === 0 ? (
            <>, igual ao do fim de {prevLabel}</>
          ) : (
            <>
              ,{" "}
              <span className={`font-medium ${change < 0 ? NEG : POS}`}>
                {change < 0 ? "menos" : "mais"} <Eur cents={Math.abs(change)} />
              </span>{" "}
              do que no fim de {prevLabel}
            </>
          )
        ) : null}
        .
      </p>
      {note && <div className="mt-1">{note}</div>}
      {series.length > 1 && (
        <Link to="/meses/comparar" className="press-row mt-5 flex items-end gap-2" aria-label="Saldo no fim de cada mês">
          {series.map((p) => (
            <div key={p.month} className="min-w-0 flex-1 text-center">
              <div className={`text-[11px] tnum truncate ${p.current ? "font-semibold" : faint}`}>{compactEuros(p.cents)}</div>
              <div className="mt-1 h-14 flex items-end">
                <div
                  className={`w-full rounded-t-md ${
                    p.cents < 0 ? "bg-terracota" : p.current ? "bg-tinta/75 dark:bg-creme/75" : "bg-tinta/15 dark:bg-creme/15"
                  }`}
                  style={{ height: `${Math.max(4, (Math.abs(p.cents) / max) * 100)}%` }}
                />
              </div>
              <div className={`mt-1 text-[11px] ${p.current ? "font-semibold" : faint}`}>{p.label}</div>
            </div>
          ))}
        </Link>
      )}
      {children && <div className="mt-2">{children}</div>}
    </section>
  );
}

/** What the two of you took this month against the 1 000 € mark, and the months before. */
export function Voces({ series, month }: { series: VocesPoint[]; month: string }) {
  const now = series[series.length - 1];
  if (!now) return null;
  // Oldest first, like the balance bars above.
  const before = series.slice(0, -1);
  return (
    <Link to={`/meses/${month}`} className="press-row block">
      <span className="flex items-baseline justify-between gap-3">
        <span className="font-medium">Tirámos os dois</span>
        <Eur cents={now.cents} className={`shrink-0 text-2xl font-display ${now.over ? NEG : ""}`} />
      </span>
      <span className="mt-1.5 block">
        <Meter value={now.cents} max={VOCES_MARK} level={now.over ? "over" : "ok"} />
      </span>
      <span className={`mt-1.5 block text-sm ${now.over ? NEG : muted}`}>
        {now.over ? `Este mês já chegámos aos ${formatEuros(VOCES_MARK)}.` : `Este mês estamos abaixo dos ${formatEuros(VOCES_MARK)}.`}
      </span>
      {before.length > 0 && (
        <span className={`mt-1 flex flex-wrap gap-x-4 text-xs ${faint}`}>
          {before.map((p) => (
            <span key={p.month}>
              {p.label} <span className={`tnum ${p.over ? NEG : ""}`}>{formatEuros(p.cents)}</span>
            </span>
          ))}
        </span>
      )}
    </Link>
  );
}

function Quiet({ to, late, children }: { to: string; late: boolean; children: ReactNode }) {
  return (
    <Link to={to} className={`press-row flex min-h-10 items-center text-sm ${late ? AMBER : faint}`}>
      <span className="min-w-0">{children}</span>
    </Link>
  );
}

/**
 * Two quiet sentences, one for each of you, asking the same thing: is what you
 * bring in already in the account? Joana: what she received on Duet. João:
 * the salary and the despesas de representação.
 */
export function EmDia({
  month,
  joana,
  joanaLoading,
  joao,
  joaoName,
  joanaName,
}: {
  month: string;
  /** null: not from this month yet, or no Duet data. */
  joana: JoanaGap | null;
  joanaLoading: boolean;
  /** null: no salary set up in the plan. */
  joao: OwedStatus | null;
  joaoName: string;
  joanaName: string;
}) {
  if (!joao && !joana && !joanaLoading) return null;
  const doJoao = `d${comArtigo(joaoName)}`;
  const aJoana = comArtigo(joanaName);
  return (
    <div>
      {joao && (
        <Quiet to={`/movimentos?mes=${month}&vista=entradas`} late={joao.late > 0}>
          {joao.late > 0 ? (
            <>
              Faltam <Eur cents={joao.late} className="font-medium" /> do ordenado e da representação {doJoao}.
            </>
          ) : joao.upcoming > 0 ? (
            <>
              Ainda vão entrar <Eur cents={joao.upcoming} /> do ordenado e da representação {doJoao}, no dia {joao.nextDay}.
            </>
          ) : (
            `O ordenado e a representação ${doJoao} já estão na conta.`
          )}
        </Quiet>
      )}
      {(joana || joanaLoading) && (
        <Quiet to="/meses/joana" late={joana != null && joana.missing > 0}>
          {joana == null ? (
            `A ver a Duet d${aJoana}…`
          ) : joana.missing > 0 ? (
            <>
              Faltam <Eur cents={joana.missing} className="font-medium" /> do que {aJoana} recebeu na Duet.
            </>
          ) : (
            `Tudo o que ${aJoana} recebeu na Duet já está na conta.`
          )}
        </Quiet>
      )}
    </div>
  );
}
