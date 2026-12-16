import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/ui";
import { Skeleton, Loading } from "@/components/kit";
import { Chevron, Expand, Swap } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { BackToSettings, bankWords, LINE_TONE } from "@/screens/Definicoes";
import { useHousehold } from "@/data/household";
import { getConnection, startAuth, completeCallback, syncNow } from "@/data/bank";
import { runCategorize } from "@/data/rules";
import { formatCents } from "@/lib/format";
import type { BankConnection } from "@/lib/types";
import { errorMessage } from "@/lib/errors";

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  }).format(new Date(iso));
}

/** Running as the installed home-screen app (iOS standalone / display-mode). */
function isInstalledApp(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

const isMobile = () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

/** The shape of the status while it loads. */
function StatusSkeleton() {
  return (
    <div className="space-y-6 skeleton-wait" role="status" aria-label="A carregar">
      <div className="space-y-2.5">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-4 w-60" />
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between gap-6">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-full rounded-2xl" />
    </div>
  );
}

export function LigarBanco() {
  const { householdId, contaCasa, reload } = useHousehold();
  const toast = useToast();
  const [conn, setConn] = useState<BankConnection | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"auth" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (!householdId) return;
    try {
      setConn(await getConnection(householdId));
      setLoadError(null);
    } catch (e) {
      // Not knowing the state is not the same as "not connected".
      setLoadError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [householdId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The bank authorization hops to the Santander app and comes back in the
  // default browser; from the installed app that is a different browser
  // session, so Enable Banking reports "Authentication session has expired".
  const installed = isInstalledApp();
  const [copied, setCopied] = useState(false);
  // In the installed app, while the connection is fine, how to renew opens on demand.
  const [howTo, setHowTo] = useState(false);
  const pageUrl = `${window.location.origin}/ligar-banco`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function connect() {
    if (installed) return;
    setBusy("auth");
    setError(null);
    try {
      window.location.href = await startAuth();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(null);
    }
  }

  async function doSync() {
    if (!householdId) return;
    setBusy("sync");
    setError(null);
    try {
      // A partial sync (one account failed) still imported the others.
      const r = await syncNow(householdId);
      if (r.error) setError(r.error);
      if (!r.error || r.processed > 0)
        toast({
          message:
            r.processed === 1 ? "1 movimento sincronizado." : `${r.processed} movimentos sincronizados.`,
        });
      if (r.processed > 0) {
        await runCategorize(householdId).catch(() => {});
      }
      await Promise.all([refresh(), reload()]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const words = bankWords(conn, conn ? { syncedAt: fmtDateTime(conn.last_sync_at) } : undefined);
  const { active, soon: expiringSoon } = words;

  // How to connect from the installed app: open this page in Safari or on a computer.
  const elsewhere = (
    <div className="space-y-3">
      <p className="font-medium text-amber-800 dark:text-amber-300">Liga o banco no Safari ou no computador</p>
      <p className="text-sm text-tinta/70 dark:text-creme/70 leading-relaxed">
        Na app instalada, o banco volta para o Safari, que não tem a sessão da autorização, e ela expira. Abre este
        endereço no computador (recomendado) ou no Safari e entra com a tua conta:
      </p>
      <p className="text-xs break-all font-mono py-2 border-y border-areia/70 dark:border-white/10">{pageUrl}</p>
      <button className="btn-ghost w-full min-h-12" onClick={copyLink}>
        <Swap id={copied}>{copied ? "Copiado" : "Copiar endereço"}</Swap>
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <BackToSettings />
        <PageHeader title="Ligação ao banco" subtitle="Santander por open banking, só de leitura." />
      </div>

      {loading ? (
        <StatusSkeleton />
      ) : loadError ? (
        <Loading
          error={loadError}
          onRetry={() => {
            setLoading(true);
            void refresh();
          }}
        />
      ) : (
        <>
          <div className="space-y-1.5">
            <p className={`text-2xl font-display leading-tight ${words.bad ? "text-terracota" : ""}`}>
              {words.headline}
            </p>
            {words.lines.map((l) => (
              <p key={l.text} className={l.tone ? LINE_TONE[l.tone] : "text-tinta/60 dark:text-creme/60"}>
                {l.text}
              </p>
            ))}
          </div>

          {conn && (
            <dl className="text-sm divide-y divide-areia/70 dark:divide-white/10 border-y border-areia/70 dark:border-white/10">
              <Line k="Banco" v={conn.aspsp_name} />
              {contaCasa && <Line k="Saldo da Conta Casa" v={formatCents(contaCasa.balance_cents)} />}
            </dl>
          )}

          {conn?.last_error && (
            <p className="text-xs text-terracota break-words">Último erro: {conn.last_error}</p>
          )}

          {error && <p className="text-sm text-terracota">{error}</p>}

          <div className="space-y-3">
            {active && (
              <button className="btn-primary w-full min-h-12" disabled={busy !== null} onClick={doSync}>
                <Swap id={busy === "sync"}>{busy === "sync" ? "A sincronizar…" : "Sincronizar agora"}</Swap>
              </button>
            )}
            {!installed ? (
              // Straight to the bank: one tap from here.
              <button
                className={`${active ? "btn-ghost" : "btn-primary"} w-full min-h-12`}
                disabled={busy !== null}
                onClick={connect}
              >
                <Swap id={busy === "auth"}>
                  {busy === "auth" ? "A abrir o Santander…" : conn ? "Renovar a ligação no Santander" : "Ligar ao Santander"}
                </Swap>
              </button>
            ) : active && !expiringSoon ? (
              <div>
                <button
                  type="button"
                  aria-expanded={howTo}
                  className="btn-ghost w-full min-h-12 gap-2"
                  onClick={() => setHowTo((o) => !o)}
                >
                  Renovar ligação
                  <Chevron open={howTo} />
                </button>
                <Expand open={howTo}>
                  <div className="pt-4">{elsewhere}</div>
                </Expand>
              </div>
            ) : (
              elsewhere
            )}
          </div>

          <div className="space-y-2 text-xs text-tinta/60 dark:text-creme/60 leading-relaxed">
            {!installed && (
              <p>
                {conn ? "Ao renovar" : "Ao ligar"}, confirmas o acesso no Santander e o banco volta para esta página.
                A app só lê os movimentos e o saldo, nunca mexe em dinheiro.
              </p>
            )}
            {!installed && isMobile() && (
              <p>
                No telemóvel, faz isto no <b>browser predefinido</b> (normalmente o Safari): depois de confirmares na
                app do Santander, o banco volta sempre para esse browser. No computador é mais simples.
              </p>
            )}
            {installed && <p>A app só lê os movimentos e o saldo, nunca mexe em dinheiro.</p>}
            <p>A sincronização automática corre duas vezes por dia.</p>
          </div>
        </>
      )}
    </div>
  );
}

function Line({ k, v, tone }: { k: string; v: ReactNode; tone?: "warn" | "bad" }) {
  return (
    <div className="flex justify-between gap-3 py-2.5">
      <dt className="text-tinta/60 dark:text-creme/50">{k}</dt>
      <dd
        className={`tnum text-right ${
          tone === "bad"
            ? "text-terracota font-medium"
            : tone === "warn"
              ? "text-amber-800 dark:text-amber-300"
              : "text-tinta dark:text-creme"
        }`}
      >
        {v}
      </dd>
    </div>
  );
}

/** Handles the redirect back from the bank: /ligar-banco/callback?code&state */
export function LigarBancoCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = params.get("code");
    const state = params.get("state");
    if (!code || !state) {
      setError("Resposta do banco incompleta.");
      return;
    }
    completeCallback(code, state)
      .then(() => navigate("/ligar-banco", { replace: true }))
      .catch((e) => setError(errorMessage(e)));
  }, [params, navigate]);

  if (error) {
    return (
      <div className="min-h-[60vh] flex flex-col justify-center gap-4 px-2">
        <p className="text-2xl font-display text-terracota">Não foi possível ligar</p>
        <p className="text-sm text-tinta/60 dark:text-creme/60">{error}</p>
        <button className="btn-ghost w-full min-h-12" onClick={() => navigate("/ligar-banco", { replace: true })}>
          Voltar à ligação ao banco
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Ligação ao banco" subtitle="A concluir a ligação ao Santander." />
      <StatusSkeleton />
    </div>
  );
}
