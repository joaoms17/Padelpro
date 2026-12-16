import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/ui";
import { Chip, Loading, Segmented } from "@/components/kit";
import { Expand, StepSlide } from "@/components/motion";
import { MonthReport, type ReportMode } from "@/components/MonthReport";
import { MonthCompare } from "@/components/MonthCompare";
import { JoanaHistory } from "@/components/JoanaHistory";
import { useHousehold } from "@/data/household";
import { useEngineData } from "@/data/engine";
import { buildMonthsView } from "@/lib/view";
import { monthChips } from "@/lib/meses";

type Section = "mes" | "comparar" | "joana";

/** The three views of Meses: one month, the months side by side, Joana's history. */
const SECTIONS: { value: Section; label: string }[] = [
  { value: "mes", label: "Mês" },
  { value: "comparar", label: "Comparar" },
  { value: "joana", label: "Joana" },
];

/**
 * Which way the screen moves when the tab changes: to a later month (or to
 * Comparar, Joana) it comes in from the right, to an earlier one from the left.
 * `moved` is false until the first change, so the first load doesn't slide.
 */
function useDirection(tab: string | null, order: string[]): { dir: 1 | -1; moved: boolean } {
  const last = useRef<{ tab: string | null; dir: 1 | -1; moved: boolean }>({ tab: null, dir: 1, moved: false });
  if (tab != null && tab !== last.current.tab) {
    if (last.current.tab == null) last.current = { tab, dir: 1, moved: false };
    else last.current = { tab, dir: order.indexOf(tab) >= order.indexOf(last.current.tab) ? 1 : -1, moved: true };
  }
  return last.current;
}

/** True once `key` has changed at least once. */
function useChanged(key: string | null): boolean {
  const first = useRef<string | null>(null);
  const changed = useRef(false);
  if (key != null) {
    if (first.current == null) first.current = key;
    else if (key !== first.current) changed.current = true;
  }
  return changed.current;
}

/**
 * True once `waiting` has lasted longer than the skeleton's delay (150 ms,
 * see `.skeleton-wait`), i.e. the skeleton was really on screen. A fast load
 * never shows it, so nothing is uncovered afterwards.
 */
function useWaited(waiting: boolean, ms = 150): boolean {
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setWaited(true), ms);
    return () => clearTimeout(t);
  }, [waiting, ms]);
  return waited;
}

/** Each month, closed: what came in, where it went, what was left. And the months side by side. */
export function Meses() {
  const { householdId } = useHousehold();
  const { data, loading, error, reload } = useEngineData(householdId);
  const { mes } = useParams();
  const navigate = useNavigate();
  const view = useMemo(() => (data ? buildMonthsView(data) : null), [data]);
  const [mode, setMode] = useState<ReportMode>("real");
  const [semPontuais, setSemPontuais] = useState(false);
  const waited = useWaited(!data);

  const comparar = mes === "comparar";
  const joana = mes === "joana";
  const special = comparar || joana;
  const month = view ? (mes && view.months.includes(mes) ? mes : (view.lastClosed ?? view.current)) : null;
  // "Mês" goes back to the month last seen here (not the default one).
  const lastMonth = useRef<string | null>(null);
  if (month && !special) lastMonth.current = month;
  const shownMonth = special ? (lastMonth.current ?? month) : month;
  const chips = useMemo(() => (view ? monthChips(view.months, view.real, view.current) : []), [view]);
  const tab = !month ? null : comparar ? "comparar" : joana ? "joana" : month;
  const order = useMemo(() => [...chips.map((c) => c.month), "comparar", "joana"], [chips]);
  const { dir } = useDirection(tab, order);
  // The month report stays the same between months (its numbers run to the
  // new month's); a change to Comparar or Joana slides the whole block.
  const section: Section | null = !tab ? null : comparar ? "comparar" : joana ? "joana" : "mes";
  const sectionMoved = useChanged(section);
  // The big number is uncovered once, only after a skeleton that was on screen.
  const reveal = waited && !sectionMoved;

  const header = (
    <div className="pr-12">
      <PageHeader title="Meses" subtitle="O que entrou, para onde foi e quanto sobrou." />
    </div>
  );

  if (!data || !view || !month || !tab || !section || !shownMonth) {
    return (
      <div className="space-y-4">
        {header}
        <Loading error={loading ? null : error} onRetry={() => void reload()} />
      </div>
    );
  }

  const real = view.real.get(month)!;
  const hasPontuais = real.pontualIn + real.pontualOut > 0;

  const content = comparar ? (
    <MonthCompare view={view} members={data.members} />
  ) : joana ? (
    <JoanaHistory data={data} view={view} reveal={reveal} slid={sectionMoved} />
  ) : (
    <MonthReport
      data={data}
      view={view}
      month={month}
      mode={mode}
      semPontuais={mode === "real" && hasPontuais && semPontuais}
      reload={reload}
      dir={dir}
      reveal={reveal}
      controls={
        <>
          <Segmented
            label="Como ver o mês"
            options={[
              { value: "real", label: "Como foi" },
              { value: "modelo", label: "Com o modelo" },
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === "real" && hasPontuais && (
            <Chip active={semPontuais} onClick={() => setSemPontuais((s) => !s)}>
              Sem pontuais
            </Chip>
          )}
        </>
      }
    />
  );

  return (
    <div>
      {header}

      {/* The view first, always in sight; the months only under "Mês" (a row that grows every month). */}
      <div className="mt-5">
        <Segmented
          label="Ver"
          options={SECTIONS}
          value={section}
          onChange={(v) => navigate(`/meses/${v === "mes" ? shownMonth : v}`)}
        />
      </div>
      {/* It folds away in place for Comparar and Joana. -mx-4/px-4: the row scrolls edge to edge, even while it moves. */}
      <Expand open={!special} className="-mx-4">
        <div className="px-4 pt-3">
          <Segmented
            scroll
            label="Mês"
            options={chips.map((c) => ({ value: c.month, label: c.label }))}
            value={shownMonth}
            onChange={(v) => navigate(`/meses/${v}`)}
          />
        </div>
      </Expand>

      {error && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 text-sm">
          <p className="text-terracota dark:text-terracota">Não consegui atualizar: {error}</p>
          <button className="press inline-flex min-h-10 items-center font-semibold text-petroleo dark:text-petroleo" onClick={() => void reload()}>
            Tentar outra vez
          </button>
        </div>
      )}

      {/* No slide on the first load; after that, Comparar and Joana come in from their side. */}
      <div className="mt-6">
        {sectionMoved ? (
          <StepSlide step={section} dir={dir}>
            {content}
          </StepSlide>
        ) : (
          <div>{content}</div>
        )}
      </div>
    </div>
  );
}
