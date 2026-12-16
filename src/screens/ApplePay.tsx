import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";
import { Section } from "@/components/kit";
import { Expand, Swap } from "@/components/motion";
import { BackToSettings } from "@/screens/Definicoes";
import { useAuth } from "@/auth/AuthProvider";
import { ingestUrl, generateToken, listTokens, revokeToken, type IngestToken } from "@/data/applepay";

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard may be blocked */
    }
  }
  return (
    <div>
      <div className="label">{label}</div>
      <button
        onClick={copy}
        className="press-row w-full text-left input font-mono text-xs break-all"
        title="Tocar para copiar"
      >
        {value}
      </button>
      <div className="text-xs text-petroleo mt-1 h-4">
        <Swap id={copied}>{copied ? "Copiado" : "Toca para copiar"}</Swap>
      </div>
    </div>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString("pt-PT");

export function ApplePay() {
  const { member } = useAuth();
  const [tokens, setTokens] = useState<IngestToken[]>([]);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Tokens on their way out (revoked, the row closing).
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());

  const load = useCallback(async () => {
    if (member) setTokens(await listTokens(member.id));
  }, [member]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (!member) return;
    setBusy(true);
    try {
      setFresh(await generateToken(member.id));
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setLeaving((s) => new Set(s).add(id));
    try {
      await Promise.all([revokeToken(id), new Promise((r) => setTimeout(r, 300))]);
    } finally {
      await load();
      setLeaving((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  const active = tokens.filter((t) => !t.revoked_at);

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <BackToSettings />
        <PageHeader
          title="Atalho Apple Pay"
          subtitle="Cada pagamento com Apple Pay aparece na app em segundos."
        />
      </div>

      <div className="space-y-4">
        <CopyRow label="URL do pedido (POST)" value={ingestUrl()} />

        {fresh ? (
          <div className="space-y-2">
            <CopyRow label="O teu token pessoal (só aparece agora)" value={fresh} />
            <p className="text-sm text-terracota">Guarda-o já no Atalho. Não volta a ser mostrado.</p>
          </div>
        ) : (
          <button className="btn-primary w-full min-h-12" onClick={create} disabled={busy}>
            <Swap id={busy}>{busy ? "A gerar…" : "Gerar token pessoal"}</Swap>
          </button>
        )}
      </div>

      <Section title="Como configurar, uma vez por iPhone">
        <ul className="text-[0.9375rem] text-tinta/70 dark:text-creme/70 divide-y divide-areia/70 dark:divide-white/10 border-t border-areia/70 dark:border-white/10">
          <li className="py-2.5">
            Na app Atalhos, abre Automação, cria uma nova automação pessoal e escolhe <b>Transação</b>.
          </li>
          <li className="py-2.5">
            Em Quando, escolhe um cartão Santander da Carteira e marca Executar imediatamente.
          </li>
          <li className="py-2.5">
            Junta a ação <b>Receber transação como entrada</b>, que dá o comerciante e o valor.
          </li>
          <li className="py-2.5">
            Junta a ação <b>Obter conteúdo do URL</b>: método POST para o URL acima, corpo JSON{" "}
            <code className="text-xs">{`{amount, merchant, card, occurred_at}`}</code>.
          </li>
          <li className="py-2.5">
            Acrescenta o cabeçalho <code className="text-xs">Authorization: Bearer &lt;token&gt;</code> com o teu
            token pessoal.
          </li>
        </ul>
      </Section>

      {active.length > 0 && (
        <Section title="Tokens ativos">
          <ul className="border-t border-areia/70 dark:border-white/10">
            {active.map((t) => (
              <li key={t.id}>
                <Expand open={!leaving.has(t.id)}>
                  <div className="flex items-center justify-between gap-3 py-1.5 text-sm border-b border-areia/70 dark:border-white/10">
                    <div className="text-tinta/60 dark:text-creme/60">
                      Criado a {date(t.created_at)}
                      {t.last_used_at && <>, usado a {date(t.last_used_at)}</>}
                    </div>
                    <button
                      className="press rounded-full px-3 h-10 font-medium text-terracota"
                      disabled={leaving.has(t.id)}
                      onClick={() => revoke(t.id)}
                    >
                      Revogar
                    </button>
                  </div>
                </Expand>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <p className="text-xs text-tinta/50 dark:text-creme/50 leading-relaxed">
        O pagamento entra como provisório e junta-se sozinho ao movimento do banco quando este chega, sem contar a
        dobrar.
      </p>
    </div>
  );
}
