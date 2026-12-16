import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";
import { Segmented } from "./kit";
import { StepSlide } from "./motion";
import { useHousehold } from "@/data/household";
import {
  parseDelimited,
  detectTable,
  buildImport,
  type Mapping,
} from "@/lib/import";
import { importTransactions, type ImportOutcome } from "@/data/transactions";
import { runCategorize } from "@/data/rules";
import { formatSigned, formatDate } from "@/lib/format";
import { errorMessage } from "@/lib/errors";

type Stage = "pick" | "map" | "done";

export function ImportStatement({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { householdId, contaCasa } = useHousehold();
  const [stage, setStage] = useState<Stage>("pick");
  // Forward comes in from the right, back from the left; the first step
  // just arrives with the sheet.
  const [dir, setDir] = useState<1 | -1>(1);
  const [moved, setMoved] = useState(false);
  const [rows, setRows] = useState<string[][]>([]);
  const [headerIndex, setHeaderIndex] = useState(0);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function go(next: Stage, d: 1 | -1) {
    setDir(d);
    setMoved(true);
    setStage(next);
  }

  // A new import starts from the file. This runs when the sheet opens (before
  // it is drawn), not when it closes, so the sheet slides away still showing
  // what it showed.
  useLayoutEffect(() => {
    if (!open) return;
    setStage("pick");
    setMoved(false);
    setRows([]);
    setHeaderIndex(0);
    setMapping(null);
    setOutcome(null);
    setError(null);
  }, [open]);

  function back() {
    setRows([]);
    setMapping(null);
    setError(null);
    go("pick", -1);
  }

  async function onFile(file: File) {
    setError(null);
    try {
      let parsed: string[][];
      if (/\.(xlsx|xls)$/i.test(file.name)) {
        const XLSX = await import("xlsx"); // lazy: keeps SheetJS out of the main bundle
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        parsed = XLSX.utils.sheet_to_json(ws, {
          header: 1,
          raw: false,
          defval: "",
        }) as string[][];
        parsed = parsed.map((r) => r.map((c) => String(c ?? "").trim()));
      } else {
        parsed = parseDelimited(await file.text());
      }
      const det = detectTable(parsed);
      setRows(parsed);
      if (det) {
        setHeaderIndex(det.headerIndex);
        setMapping(det.mapping);
      } else {
        setHeaderIndex(0);
        setMapping({
          dateCol: 0,
          descCol: 1,
          amountMode: "single",
          amountCol: 2,
          dateFormat: "dmy",
        });
      }
      go("map", 1);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  const header = rows[headerIndex] ?? [];
  const preview = useMemo(() => {
    if (!mapping) return { items: [], skippedRows: 0 };
    return buildImport(rows, mapping, headerIndex + 1);
  }, [rows, mapping, headerIndex]);

  async function runImport() {
    if (!mapping || !householdId || !contaCasa) return;
    setBusy(true);
    setError(null);
    try {
      const built = buildImport(rows, mapping, headerIndex + 1);
      const res = await importTransactions(householdId, contaCasa.id, built.items);
      setOutcome(res);
      go("done", 1);
      // Auto-categorize the freshly imported movements (best-effort).
      if (res.inserted > 0) {
        runCategorize(householdId).catch(() => {});
      }
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function updateMapping(patch: Partial<Mapping>) {
    setMapping((m) => (m ? { ...m, ...patch } : m));
  }

  const colOptions = header.map((h, i) => ({ i, label: h || `Coluna ${i + 1}` }));
  const n = preview.items.length;

  const step = (
    <>
      {stage === "pick" && (
        <div className="space-y-4">
          <p className="text-sm text-tinta/60 dark:text-creme/60">
            Escolhe o ficheiro do extrato do Santander (CSV ou Excel). Os
            movimentos repetidos não são importados duas vezes.
          </p>
          <label className="btn-primary w-full min-h-12 cursor-pointer">
            Escolher ficheiro
            <input
              type="file"
              accept=".csv,.tsv,.txt,.xlsx,.xls"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
          </label>
          {error && <p className="text-sm text-terracota">{error}</p>}
        </div>
      )}

      {stage === "map" && mapping && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Data">
              <ColSelect
                value={mapping.dateCol}
                options={colOptions}
                onChange={(i) => updateMapping({ dateCol: i })}
              />
            </Field>
            <Field label="Descrição">
              <ColSelect
                value={mapping.descCol}
                options={colOptions}
                onChange={(i) => updateMapping({ descCol: i })}
              />
            </Field>
          </div>

          <Field label="Valor">
            <div className="mb-2">
              <Segmented
                label="Como vem o valor"
                options={[
                  { value: "single", label: "Uma coluna" },
                  { value: "split", label: "Débito e crédito" },
                ]}
                value={mapping.amountMode}
                onChange={(mode) => updateMapping({ amountMode: mode })}
              />
            </div>
            {mapping.amountMode === "single" ? (
              <ColSelect
                value={mapping.amountCol ?? 0}
                options={colOptions}
                onChange={(i) => updateMapping({ amountCol: i })}
              />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <ColSelect
                  value={mapping.outCol ?? 0}
                  options={colOptions}
                  onChange={(i) => updateMapping({ outCol: i })}
                  placeholder="Débito"
                />
                <ColSelect
                  value={mapping.inCol ?? 0}
                  options={colOptions}
                  onChange={(i) => updateMapping({ inCol: i })}
                  placeholder="Crédito"
                />
              </div>
            )}
          </Field>

          <div>
            <div className="label">
              Pré-visualização ({n} {n === 1 ? "movimento" : "movimentos"}
              {preview.skippedRows > 0 && `, ${preview.skippedRows} linhas ignoradas`})
            </div>
            <div className="max-h-52 overflow-y-auto overscroll-contain rounded-2xl border border-areia dark:border-white/10 px-3 divide-y divide-areia/70 dark:divide-white/10">
              {preview.items.slice(0, 8).map((it) => (
                <div
                  key={it.external_id}
                  className="flex items-center justify-between gap-3 py-2 text-sm"
                >
                  <span className="min-w-0">
                    <span className="block truncate">{it.description_raw}</span>
                    <span className="text-xs text-tinta/60 dark:text-creme/50">
                      {formatDate(it.booking_date)}
                    </span>
                  </span>
                  <span className={`shrink-0 tnum ${it.amount_cents > 0 ? "text-petroleo" : ""}`}>
                    {formatSigned(it.amount_cents)}
                  </span>
                </div>
              ))}
              {n === 0 && (
                <div className="py-4 text-sm text-tinta/60 dark:text-creme/50">
                  Nenhum movimento reconhecido. Ajusta as colunas acima.
                </div>
              )}
            </div>
          </div>

          {error && <p className="text-sm text-terracota">{error}</p>}
          <div className="space-y-2">
            <button
              className="btn-primary w-full min-h-12"
              disabled={busy || n === 0}
              onClick={runImport}
            >
              {busy ? "A importar…" : `Importar ${n} ${n === 1 ? "movimento" : "movimentos"}`}
            </button>
            <button className="press w-full min-h-10 text-sm font-medium text-tinta/60 dark:text-creme/60" disabled={busy} onClick={back}>
              Escolher outro ficheiro
            </button>
          </div>
        </div>
      )}

      {stage === "done" && outcome && (
        <div className="space-y-5">
          <div>
            <div className="font-display text-6xl leading-none tnum">{outcome.inserted}</div>
            <p className="mt-2 text-tinta/70 dark:text-creme/70">
              {outcome.inserted === 1 ? "movimento novo veio do extrato." : "movimentos novos vieram do extrato."}
            </p>
            {outcome.coveredByBank > 0 && (
              <p className="mt-1 text-sm text-tinta/60 dark:text-creme/60">
                {outcome.coveredByBank} já tinham vindo do banco e foram ignorados.
              </p>
            )}
            {outcome.duplicates > 0 && (
              <p className="mt-1 text-sm text-tinta/60 dark:text-creme/60">
                {outcome.duplicates} já existiam e foram ignorados.
              </p>
            )}
          </div>
          <button className="btn-primary w-full min-h-12" onClick={onClose}>
            Concluir
          </button>
        </div>
      )}
    </>
  );

  return (
    <Sheet open={open} onClose={onClose} title="Importar extrato">
      {moved ? (
        <StepSlide step={stage} dir={dir}>
          {step}
        </StepSlide>
      ) : (
        step
      )}
    </Sheet>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="label">{label}</div>
      {children}
    </div>
  );
}

function ColSelect({
  value,
  options,
  onChange,
  placeholder,
}: {
  value: number;
  options: { i: number; label: string }[];
  onChange: (i: number) => void;
  placeholder?: string;
}) {
  return (
    <select
      className="input appearance-none"
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {placeholder && <option value={-1}>{placeholder}</option>}
      {options.map((o) => (
        <option key={o.i} value={o.i}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
