import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { DuetMonth } from "@/data/duet";
import { saveJoanaWaiver, useJoanaWaivers } from "@/data/incomes";
import { errorMessage } from "@/lib/errors";
import { agreeEuros, joanaGap } from "@/lib/meses";
import { Eur, Skeleton } from "./kit";
import { Swap, usePulse } from "./motion";
import { useToast } from "./Toast";

const faint = "text-tinta/60 dark:text-creme/50";
const small = "press shrink-0 inline-flex items-center min-h-10 text-xs font-medium disabled:opacity-50";

/**
 * Joana's month: what she marked as received on Duet against what reached
 * the house account. From November she puts in everything she receives, so
 * the difference is still to arrive, unless it is marked as not owed
 * ("Não é dívida", kept per month). Before November it is only shown.
 * Hidden while Duet is not set up.
 */
export function JoanaDuetCard({
  month,
  bankCents,
  duet,
  householdId,
  owed = true,
}: {
  month: string;
  bankCents: number;
  /** The month on Duet (null while loading). */
  duet: DuetMonth | null;
  householdId: string;
  /** From November the difference is still to arrive; before, it is not a debt. */
  owed?: boolean;
}) {
  const { waivers, reload } = useJoanaWaivers(householdId);
  // Both belong to the month they were made in: the card stays mounted when
  // the month changes, and another month must not show them.
  const [error, setError] = useState<{ month: string; text: string } | null>(null);
  // While it saves, the month already shows as it will be (and goes back if saving fails).
  const [pending, setPending] = useState<{ month: string; cents: number | null } | null>(null);
  const shownMonth = useRef(month);
  shownMonth.current = month;
  const [pulse, firePulse] = usePulse();
  const toast = useToast();

  if (!duet) {
    return (
      <div className="skeleton-wait space-y-1.5 py-1" role="status" aria-label="A ver a Duet">
        <Skeleton className="h-4 w-56 max-w-full" />
        <Skeleton className="h-3 w-32" />
      </div>
    );
  }
  if (!duet.configured) {
    return duet.error ? <p className={`text-xs ${faint} py-1`}>Não consegui ver a Duet: {duet.error}</p> : null;
  }

  const saved = waivers?.[month] ?? null;
  const mine = pending?.month === month ? pending : null;
  const gap = joanaGap(duet.cents, bankCents, mine ? (mine.cents ?? 0) : (saved ?? 0));
  const busy = mine != null;

  /** Saves a month's waiver; null when it worked, else the error. */
  async function save(m: string, cents: number | null): Promise<string | null> {
    setPending({ month: m, cents });
    try {
      await saveJoanaWaiver(householdId, m, cents);
      await reload();
      return null;
    } catch (e) {
      return errorMessage(e);
    } finally {
      setPending((p) => (p?.month === m ? null : p));
    }
  }

  async function waive(cents: number | null) {
    const m = month;
    const before = saved;
    setError(null);
    const err = await save(m, cents);
    if (err) {
      setError({ month: m, text: err });
      return;
    }
    // Only on the month it was saved for (the card may show another one now).
    if (shownMonth.current === m) firePulse();
    toast({
      message: cents ? "Diferença marcada como não sendo dívida" : "A diferença volta a contar como em falta",
      action: {
        label: "Anular",
        // Puts back exactly what the month had before.
        onClick: () => void save(m, before).then((e) => e && toast({ message: `Não consegui anular: ${e}` })),
      },
    });
  }

  const state = gap.missing > 0 ? "missing" : gap.waived > 0 ? "waived" : "ok";

  return (
    <div className={`rounded-2xl bg-areia/30 dark:bg-white/5 px-3 py-2.5 text-sm space-y-1.5 ${pulse}`}>
      <p>
        Recebeu <Eur cents={duet.cents} className="font-medium" /> na Duet e{" "}
        {bankCents > 0 ? (
          <>
            {agreeEuros(bankCents, "chegou", "chegaram")} <Eur cents={bankCents} className="font-medium" /> à conta.
          </>
        ) : (
          "ainda não chegou nada à conta."
        )}
      </p>
      {duet.count === 0 ? (
        <p className={`text-xs ${faint}`}>Nada marcado como recebido na Duet este mês.</p>
      ) : !owed ? (
        <p className={`text-xs ${faint}`}>
          {duet.count} {duet.count === 1 ? "pagamento" : "pagamentos"} na Duet. Antes de novembro a Joana ainda não passava tudo para a conta, por isso
          não é dívida.
        </p>
      ) : !waivers ? (
        <Skeleton className="h-4 w-44" />
      ) : (
        <Swap id={state} align="start" className="w-full">
          <div className="w-full space-y-0.5">
            {gap.missing > 0 && (
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 font-medium text-terracota dark:text-terracota">
                  {agreeEuros(gap.missing, "Falta", "Faltam")} chegar <Eur cents={gap.missing} /> à conta.
                </p>
                <button
                  className={`${small} rounded-full border border-areia dark:border-white/10 px-3.5`}
                  disabled={busy}
                  onClick={() => void waive(gap.gap)}
                >
                  Não é dívida
                </button>
              </div>
            )}
            {gap.waived > 0 && (
              <div className={`flex items-center justify-between gap-3 text-xs ${faint}`}>
                <span className="min-w-0">
                  A diferença de <Eur cents={gap.waived} /> está marcada como não sendo dívida.
                </span>
                <button className={`${small} px-1 text-petroleo dark:text-petroleo`} disabled={busy} onClick={() => void waive(null)}>
                  Anular
                </button>
              </div>
            )}
            {state === "ok" && <p className="font-medium text-petroleo dark:text-petroleo">✓ Chegou tudo à conta.</p>}
          </div>
        </Swap>
      )}
      {error?.month === month && <p className="text-xs text-terracota dark:text-terracota">Não consegui guardar: {error.text}</p>}
      <Link to="/meses/joana" className="press-row inline-flex min-h-10 items-center text-xs font-medium text-petroleo dark:text-petroleo">
        Histórico da Joana na Duet
      </Link>
    </div>
  );
}
