import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import { daysUntil } from "@/data/bank";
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
        {hint && <span className="block text-sm text-tinta/50 dark:text-creme/50">{hint}</span>}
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

/** "há 3 h" / "há 2 dias". */
function ago(iso: string | null): string {
  if (!iso) return "nunca";
  const h = Math.round((Date.now() - Date.parse(iso)) / 3600000);
  if (h < 1) return "há pouco";
  if (h < 36) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

type BankRow = { last_sync_at: string | null; valid_until: string | null; status: string };

/** The state of the bank connection: the one thing that matters on this screen. */
function BankState({ bank }: { bank: BankRow | null | undefined }) {
  if (bank === undefined) {
    return (
      <div className="py-4 space-y-2.5 skeleton-wait" role="status" aria-label="A carregar">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-64" />
      </div>
    );
  }
  const days = daysUntil(bank?.valid_until ?? null);
  const expired = days != null && days < 0;
  const soon = days != null && days >= 0 && days <= 14;
  const active = bank?.status === "active" && !expired;
  const until = bank?.valid_until
    ? new Date(bank.valid_until).toLocaleDateString("pt-PT", { day: "numeric", month: "long" })
    : null;

  const headline = !bank
    ? "Banco por ligar"
    : expired
      ? "A ligação ao banco expirou"
      : active
        ? "Santander ligado"
        : "Ligação ao banco inativa";
  const tone = expired ? "text-terracota" : "";
  const lines: { text: string; tone?: string }[] = !bank
    ? [{ text: "Liga o Santander para os movimentos entrarem sozinhos." }]
    : [
        { text: `Atualizado ${ago(bank.last_sync_at)}.` },
        ...(until
          ? [
              {
                text: expired
                  ? `Deixou de valer a ${until}. Renova para voltar a sincronizar.`
                  : soon
                    ? `A ligação vale até ${until}, faltam ${days} dias. Renova quando puderes.`
                    : `A ligação vale até ${until}.`,
                tone: expired ? "text-terracota" : soon ? "text-amber-700 dark:text-amber-300" : undefined,
              },
            ]
          : []),
      ];

  return (
    <Link to="/ligar-banco" className="press-row flex items-center gap-3 py-4">
      <span className="min-w-0 flex-1">
        <span className={`block text-2xl font-display leading-tight ${tone}`}>{headline}</span>
        {lines.map((l) => (
          <span key={l.text} className={`block text-[0.9375rem] mt-1 ${l.tone ?? "text-tinta/60 dark:text-creme/60"}`}>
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

  useEffect(() => {
    if (!householdId) return;
    supabase
      .from("bank_connections")
      .select("last_sync_at, valid_until, status")
      .eq("household_id", householdId)
      .then(({ data }) => {
        const rows = (data ?? []) as BankRow[];
        setBank(rows.find((r) => r.status === "active") ?? rows[0] ?? null);
      });
  }, [householdId]);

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
      <PageHeader title="Definições" subtitle={member ? `Sessão de ${member.display_name}` : undefined} />

      <div className="border-y border-areia/70 dark:border-white/10 -mt-2">
        <BankState bank={bank} />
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

      <ImportStatement open={importing} onClose={() => setImporting(false)} onDone={() => setImporting(false)} />

      <div className="space-y-4 pt-2">
        <button className="btn-ghost w-full min-h-12" onClick={() => signOut()}>
          Terminar sessão
        </button>
        <p className="text-center text-xs text-tinta/40 dark:text-creme/40">Contas a Dois, versão 0.2.0</p>
      </div>
    </div>
  );
}
