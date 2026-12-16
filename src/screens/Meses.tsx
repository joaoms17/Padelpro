import { useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PageHeader } from "@/components/ui";
import { Chip, Loading, Segmented } from "@/components/kit";
import { StepSlide } from "@/components/motion";
import { MonthReport, type ReportMode } from "@/components/MonthReport";
import { MonthCompare } from "@/components/MonthCompare";
import { JoanaHistory } from "@/components/JoanaHistory";
import { useHousehold } from "@/data/household";
import { useEngineData } from "@/data/engine";
import { buildMonthsView } from "@/lib/view";
import { monthChips } from "@/lib/meses";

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

/** Each month, closed: what came in, where it went, what was left. And the months side by side. */
export function Meses() {
  const { householdId } = useHousehold();
  const { data, loading, error, reload } = useEngineData(householdId);
  const { mes } = useParams();
  const navigate = useNavigate();
  const view = useMemo(() => (data ? buildMonthsView(data) : null), [data]);
  const [mode, setMode] = useState<ReportMode>("real");
  const [semPontuais, setSemPontuais] = useState(false);

  const comparar = mes === "comparar";
  const joana = mes === "joana";
  const special = comparar || joana;
  const month = view ? (mes && view.months.includes(mes) ? mes : (view.lastClosed ?? view.current)) : null;
  const chips = useMemo(() => (view ? monthChips(view.months, view.real, view.current) : []), [view]);
  const tab = !month ? null : comparar ? "comparar" : joana ? "joana" : month;
  const order = useMemo(() => [...chips.map((c) => c.month), "comparar", "joana"], [chips]);
  const { dir } = useDirection(tab, order);
  // The month report stays the same between months (its numbers run to the
  // new month's); a change to Comparar or Joana slides the whole block.
  const section = !tab ? null : special ? tab : "mes";
  const sectionMoved = useChanged(section);

  const header = (
    <div className="pr-12">
      <PageHeader title="Meses" subtitle="O que entrou, para onde foi e quanto sobrou." />
    </div>
  );

  if (!data || !view || !month || !tab) {
    return (
      <div className="space-y-4">
        {header}
        <Loading error={loading ? null : error} />
      </div>
    );
  }

  const real = view.real.get(month)!;
  const hasPontuais = real.pontualIn + real.pontualOut > 0;

  const content = comparar ? (
    <MonthCompare view={view} members={data.members} />
  ) : joana ? (
    <JoanaHistory data={data} view={view} />
  ) : (
    <MonthReport
      data={data}
      view={view}
      month={month}
      mode={mode}
      semPontuais={mode === "real" && hasPontuais && semPontuais}
      reload={reload}
      dir={dir}
      reveal={!sectionMoved}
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
    <div className="space-y-5">
      {header}

      <Segmented
        scroll
        label="Mês"
        options={[
          ...chips.map((c) => ({ value: c.month, label: c.label })),
          { value: "comparar", label: "Comparar" },
          { value: "joana", label: "Joana" },
        ]}
        value={tab}
        onChange={(v) => navigate(`/meses/${v}`)}
      />

      {error && <p className="text-sm text-terracota">Não consegui atualizar: {error}</p>}

      {/* No slide on the first load; after that, Comparar and Joana come in from their side. */}
      {sectionMoved ? (
        <StepSlide step={section!} dir={dir}>
          {content}
        </StepSlide>
      ) : (
        <div>{content}</div>
      )}
    </div>
  );
}
