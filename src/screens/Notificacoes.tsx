import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/ui";
import { Section } from "@/components/kit";
import { Expand, Swap } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { BackToSettings } from "@/screens/Definicoes";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import {
  pushSupported,
  isSubscribed,
  subscribePush,
  unsubscribePush,
  savePrefs,
  sendTestNotification,
  NOTIFY_OPTIONS,
  VAPID_PUBLIC_KEY,
  type NotifyPrefs,
} from "@/data/push";
import { errorMessage } from "@/lib/errors";

/** An on/off switch; the knob slides, and `pulse` confirms a saved change. */
function Switch({
  on,
  onChange,
  label,
  disabled = false,
  pulse = false,
}: {
  on: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
  pulse?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      // A 44px tall target around a smaller track.
      className="press shrink-0 -my-1 py-2.5 disabled:opacity-40"
    >
      <span
        className={`relative block w-12 h-7 rounded-full transition-colors duration-200 ${
          on ? "bg-tinta dark:bg-creme" : "bg-areia dark:bg-white/15"
        } ${pulse ? "pulse-once" : ""}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-creme dark:bg-tinta shadow-sm transition-transform duration-200 motion-reduce:transition-none ${
            on ? "translate-x-5" : ""
          }`}
          style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1)" }}
        />
      </span>
    </button>
  );
}

function BellIcon({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-7 h-7">
      <path
        d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {!on && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}

export function Notificacoes() {
  const { member } = useAuth();
  const { householdId } = useHousehold();
  const toast = useToast();
  const [subscribed, setSubscribed] = useState(false);
  const [prefs, setPrefs] = useState<NotifyPrefs>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The option just saved, for a short pulse on its switch.
  const [saved, setSaved] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setSubscribed(await isSubscribed());
    setPrefs((member?.notify_prefs as NotifyPrefs) ?? {});
  }, [member]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(null), 450);
    return () => clearTimeout(t);
  }, [saved]);

  async function toggleSub() {
    if (!member) return;
    setBusy(true);
    setError(null);
    try {
      if (subscribed) {
        await unsubscribePush();
        setSubscribed(false);
      } else {
        await subscribePush(member.id);
        setSubscribed(true);
      }
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function togglePref(key: string) {
    if (!member) return;
    const before = prefs;
    const next = { ...prefs, [key]: prefs[key] === false ? true : false };
    setPrefs(next);
    setError(null);
    try {
      await savePrefs(member.id, next);
      setSaved(null);
      requestAnimationFrame(() => requestAnimationFrame(() => setSaved(key)));
    } catch (e) {
      // Not saved: the switch goes back to what is stored.
      setPrefs(before);
      setError(errorMessage(e));
    }
  }

  async function test() {
    if (!householdId) return;
    setError(null);
    try {
      await sendTestNotification(householdId);
      toast({ message: "Notificação de teste enviada." });
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const supported = pushSupported();
  const warn = "text-sm text-amber-700 dark:text-amber-300 leading-relaxed";

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <BackToSettings />
        <PageHeader title="Notificações" subtitle="Avisos no telemóvel. Cada um escolhe os seus." />
      </div>

      <div className="space-y-3">
        <div className="flex items-center gap-4">
          <span className={subscribed ? "text-petroleo" : "text-tinta/40 dark:text-creme/40"}>
            <Swap id={subscribed}>
              <BellIcon on={subscribed} />
            </Swap>
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-2xl font-display leading-tight">
              <Swap id={subscribed}>{subscribed ? "Ativas neste dispositivo" : "Desligadas neste dispositivo"}</Swap>
            </div>
            <p className="text-sm text-tinta/60 dark:text-creme/60">
              {busy
                ? subscribed
                  ? "A desligar…"
                  : "A ligar…"
                : subscribed
                  ? "Recebes aqui os avisos que escolheres abaixo."
                  : "Liga para receber os avisos neste telemóvel."}
            </p>
          </div>
          <Switch
            on={subscribed}
            onChange={toggleSub}
            label="Notificações neste dispositivo"
            disabled={busy || !supported}
          />
        </div>

        {!supported && (
          <p className={warn}>
            Este dispositivo não suporta notificações. No iPhone, adiciona a app ao ecrã principal e abre-a a partir
            daí.
          </p>
        )}
        {!VAPID_PUBLIC_KEY && (
          <p className={warn}>
            Falta a chave <code>VITE_VAPID_PUBLIC_KEY</code> (ver README).
          </p>
        )}
        {error && <p className="text-sm text-terracota">{error}</p>}

        <Expand open={subscribed}>
          <button className="btn-ghost w-full min-h-12 mt-1" onClick={test}>
            Enviar notificação de teste
          </button>
        </Expand>
      </div>

      <Section title="O que quero receber">
        <p className="text-sm text-tinta/50 dark:text-creme/50 mb-2">
          Os avisos do plano (limites, contas fixas, entradas, mesadas e Duet) começam quando o plano entra em vigor e
          não se repetem no mesmo mês.
        </p>
        <ul className="divide-y divide-areia/70 dark:divide-white/10 border-t border-areia/70 dark:border-white/10">
          {NOTIFY_OPTIONS.map((o) => (
            <li key={o.key} className="flex items-center justify-between gap-3 py-2">
              <span className="text-[0.9375rem]">{o.label}</span>
              <Switch
                on={prefs[o.key] !== false}
                onChange={() => togglePref(o.key)}
                label={o.label}
                pulse={saved === o.key}
              />
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
