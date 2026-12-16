import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import { comArtigo, sinceLabel } from "@/lib/esteMes";
import { todayLisbon } from "@/lib/month";
import { PageHeader } from "@/components/ui";
import { Fold, Section, Segmented, Skeleton } from "@/components/kit";
import { Expand, Swap } from "@/components/motion";
import { ImportStatement } from "@/components/ImportStatement";
import { supabase } from "@/lib/supabase";
import { isPinSet, setPin, clearPin } from "@/auth/PinLock";
import { getStoredTheme, applyTheme, type Theme } from "@/lib/theme";

/** The small "go back to Definições" button at the top of each settings screen. */
export function BackToSettings() {
  return (
    <Link
      to="/definicoes"
      aria-label="Voltar a Definições"
      className="compact press -ml-2 inline-flex items-center h-10 min-w-10 px-2 rounded-full text-tinta/60 dark:text-creme/60 hover:bg-areia/50 dark:hover:bg-white/5"
    >
      <span className="w-6 h-6 flex items-center justify-center">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-5 h-5">
          <path d="m15 6-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="compact-label text-sm font-medium">Definições</span>
    </Link>
  );
}

/** The small chevron of a row that opens another screen. */
function Next() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-4 h-4 shrink-0 text-tinta/30 dark:text-creme/30">
      <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** One settings line: a title, a short hint, and a control or the way into a screen. */
function Item({
  title,
  hint,
  right,
  to,
  onClick,
}: {
  title: string;
  hint?: ReactNode;
  right?: ReactNode;
  to?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {hint && <span className="block text-sm text-tinta/60 dark:text-creme/50">{hint}</span>}
      </span>
      {right && <span className="shrink-0 flex items-center gap-2">{right}</span>}
      {(to || onClick) && <Next />}
    </>
  );
  const cls = "flex items-center gap-3 py-3.5 min-h-[3.5rem]";
  if (to)
    return (
      <Link to={to} className={`${cls} press-row`}>
        {inner}
      </Link>
    );
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={`${cls} press-row w-full text-left`}>
        {inner}
      </button>
    );
  return <div className={cls}>{inner}</div>;
}

type BankRow = { last_sync_at: string | null; valid_until: string | null; status: string };

/**
 * The bank connection in words, the same on Definições and Ligação ao banco
 * (and in the words Este mês uses): "Santander ligado", "Banco atualizado há
 * 4 h.", "A ligação vale até 20 de maio." `detail` adds the exact time of the
 * last update and the days left, for the bank screen itself.
 */
export function bankWords(
  bank: BankRow | null,
  detail?: { syncedAt: string },
): {
  headline: string;
  bad: boolean;
  lines: { text: string; tone?: "warn" | "bad" }[];
  active: boolean;
  soon: boolean;
} {
  if (!bank)
    return {
      headline: "Banco por ligar",
      bad: false,
      active: false,
      soon: false,
      lines: [{ text: "Liga o Santander para os movimentos e o saldo entrarem sozinhos." }],
    };
  const now = Date.now();
  const end = bank.valid_until ? Date.parse(bank.valid_until) : NaN;
  // Calendar days in Lisbon, as Este mês counts them: on its last day it "acaba hoje".
  const days = Number.isFinite(end)
    ? Math.round((Date.parse(todayLisbon(new Date(end))) - Date.parse(todayLisbon(new Date(now)))) / 86_400_000)
    : null;
  const expired = Number.isFinite(end) && end <= now;
  const soon = !expired && days != null && days <= 14;
  const active = bank.status === "active" && !expired;
  const until = bank.valid_until
    ? new Date(bank.valid_until).toLocaleDateString("pt-PT", {
        day: "numeric",
        month: "long",
        timeZone: "Europe/Lisbon",
      })
    : null;
  const left = days === 0 ? "acaba hoje" : days === 1 ? "falta 1 dia" : `faltam ${days} dias`;

  const synced = bank.last_sync_at
    ? `Banco atualizado ${sinceLabel(bank.last_sync_at, now)}${detail ? ` (${detail.syncedAt})` : ""}.`
    : "Banco ainda sem atualizar.";
  const lines: { text: string; tone?: "warn" | "bad" }[] = [{ text: synced }];
  if (until)
    lines.push(
      expired
        ? { text: `Deixou de valer a ${until}. Renova para voltar a sincronizar.`, tone: "bad" }
        : soon
          ? { text: `A ligação vale até ${until}, ${left}. Renova quando puderes.`, tone: "warn" }
          : { text: detail ? `A ligação vale até ${until}, ${left}.` : `A ligação vale até ${until}.` },
    );
  return {
    headline: expired ? "A ligação ao banco expirou" : active ? "Santander ligado" : "Ligação ao banco inativa",
    bad: expired,
    lines,
    active,
    soon,
  };
}

export const LINE_TONE = {
  warn: "text-amber-800 dark:text-amber-300",
  bad: "text-terracota",
} as const;

/** The state of the bank connection: the one thing that matters on this screen. */
function BankState({ bank, failed, onRetry }: { bank: BankRow | null | undefined; failed: boolean; onRetry: () => void }) {
  if (failed) {
    return (
      <div className="py-4 space-y-1">
        <p className="text-terracota">Não consegui ver o estado do banco.</p>
        <button
          type="button"
          className="press -ml-3 inline-flex items-center min-h-10 px-3 rounded-full text-sm font-medium text-petroleo"
          onClick={onRetry}
        >
          Tentar outra vez
        </button>
      </div>
    );
  }
  if (bank === undefined) {
    return (
      <div className="py-4 space-y-2.5 skeleton-wait" role="status" aria-label="A carregar">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    );
  }
  const { headline, bad, lines } = bankWords(bank);

  return (
    <Link to="/ligar-banco" className="press-row flex items-center gap-3 py-4">
      <span className="min-w-0 flex-1">
        <span className={`block text-2xl font-display leading-tight ${bad ? "text-terracota" : ""}`}>{headline}</span>
        {lines.map((l) => (
          <span
            key={l.text}
            className={`block text-[0.9375rem] mt-1 ${l.tone ? LINE_TONE[l.tone] : "text-tinta/60 dark:text-creme/60"}`}
          >
            {l.text}
          </span>
        ))}
      </span>
      <Next />
    </Link>
  );
}

const THEMES: { value: Theme; label: string }[] = [
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
  { value: "system", label: "Auto" },
];

export function Definicoes() {
  const { member, signOut } = useAuth();
  const { householdId } = useHousehold();
  const [theme, setTheme] = useState<Theme>(getStoredTheme());
  const [pinOn, setPinOn] = useState(isPinSet());
  const [pinEntry, setPinEntry] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  // undefined while loading, null when there is no connection.
  const [bank, setBank] = useState<BankRow | null | undefined>(undefined);
  // A failed load must not read as "Banco por ligar".
  const [bankFailed, setBankFailed] = useState(false);

  const loadBank = useCallback(() => {
    if (!householdId) return;
    setBankFailed(false);
    setBank(undefined);
    supabase
      .from("bank_connections")
      .select("last_sync_at, valid_until, status")
      .eq("household_id", householdId)
      .then(({ data, error }) => {
        if (error) {
          setBankFailed(true);
          return;
        }
        const rows = (data ?? []) as BankRow[];
        setBank(rows.find((r) => r.status === "active") ?? rows[0] ?? null);
      });
  }, [householdId]);

  useEffect(() => {
    loadBank();
  }, [loadBank]);

  function chooseTheme(t: Theme) {
    setTheme(t);
    applyTheme(t);
  }

  async function savePin() {
    if (pinEntry && /^\d{4}$/.test(pinEntry)) {
      await setPin(pinEntry);
      setPinOn(true);
      setPinEntry(null);
    }
  }

  const divided = "divide-y divide-areia/70 dark:divide-white/10";

  return (
    <div className="space-y-7">
      <PageHeader title="Definições" subtitle={member ? `Sessão d${comArtigo(member.display_name)}` : undefined} />

      <div className="border-y border-areia/70 dark:border-white/10 -mt-2">
        <BankState bank={bank} failed={bankFailed} onRetry={loadBank} />
      </div>

      <Section title="Categorias e avisos">
        <div className={`${divided} border-t border-areia/70 dark:border-white/10`}>
          <Item title="Categorias" hint="Criar, mudar o nome, ordenar e juntar" to="/categorias" />
          <Item title="Regras" hint="Para onde cada regra manda os movimentos" to="/regras" />
          <Item title="Notificações" hint="O que cada um recebe no telemóvel" to="/notificacoes" />
        </div>
      </Section>

      <Section title="Aparência e PIN">
        <div className={`${divided} border-t border-areia/70 dark:border-white/10`}>
          <Item
            title="Tema"
            right={<Segmented label="Tema" options={THEMES} value={theme} onChange={chooseTheme} />}
          />

          <div>
            <Item
              title="Bloqueio por PIN"
              hint={
                <Swap id={pinOn}>
                  <span className={pinOn ? "text-petroleo" : undefined}>
                    {pinOn ? "Pede o PIN ao abrir a app" : "Desligado"}
                  </span>
                </Swap>
              }
              right={
                pinOn ? (
                  <button
                    type="button"
                    className="press rounded-full px-3 h-10 text-sm font-medium text-terracota"
                    onClick={() => {
                      clearPin();
                      setPinOn(false);
                    }}
                  >
                    Remover
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-expanded={pinEntry !== null}
                    className="press rounded-full px-3 h-10 text-sm font-medium text-petroleo"
                    onClick={() => setPinEntry(pinEntry === null ? "" : null)}
                  >
                    <Swap id={pinEntry === null}>{pinEntry === null ? "Definir" : "Cancelar"}</Swap>
                  </button>
                )
              }
            />
            <Expand open={!pinOn && pinEntry !== null}>
              <form
                className="flex items-center gap-3 pb-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void savePin();
                }}
              >
                <input
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  aria-label="Novo PIN de 4 algarismos"
                  placeholder="4 algarismos"
                  className="input w-40 text-center tracking-[0.4em]"
                  value={pinEntry ?? ""}
                  onChange={(e) => setPinEntry(e.target.value.replace(/\D/g, ""))}
                />
                <button className="btn-primary flex-1 min-h-12" disabled={!/^\d{4}$/.test(pinEntry ?? "")}>
                  Guardar PIN
                </button>
              </form>
            </Expand>
          </div>
        </div>
      </Section>

      <Fold title="Avançado" sub="Extratos antigos e atalho Apple Pay">
        <div className={`${divided} -mt-2`}>
          <Item
            title="Importar extratos antigos"
            hint="CSV ou XLSX do Santander, para os meses antes da ligação"
            onClick={() => setImporting(true)}
          />
          <Item title="Atalho Apple Pay" hint="Registar compras no momento, no iPhone" to="/apple-pay" />
        </div>
      </Fold>

      <ImportStatement open={importing} onClose={() => setImporting(false)} onDone={() => {}} />

      <div className="space-y-4 pt-2">
        <button className="btn-ghost w-full min-h-12" onClick={() => signOut()}>
          Terminar sessão
        </button>
        <p className="text-center text-xs text-tinta/60 dark:text-creme/50">Contas a Dois, versão 0.2.0</p>
      </div>
    </div>
  );
}
