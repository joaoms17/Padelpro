import { useEffect, useRef, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/ui";
import { Section, Skeleton } from "@/components/kit";
import { Chevron, Expand, PlusX, Swap, useFlip } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { Sheet } from "@/components/Sheet";
import { CategoryPicker } from "@/components/CategoryPicker";
import { BackToSettings } from "@/screens/Definicoes";
import { useHousehold } from "@/data/household";
import {
  categoryUsage,
  createCategory,
  moveCategoryInGroup,
  removeCategory,
  updateCategory,
} from "@/data/categories";
import { canRenameCategory, GROUP_ORDER, isProtectedCategory } from "@/lib/categories";
import { formatCents } from "@/lib/format";
import type { Category, CategoryGroup } from "@/lib/types";
import { errorMessage } from "@/lib/errors";

function LockIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className={`inline-block shrink-0 ${className}`}>
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function MoveIcon({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden className="w-5 h-5">
      <path
        d={up ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A row that opens in place when it is new on screen (just added), and stays put after. */
function Arrive({ isNew, children }: { isNew: boolean; children: ReactNode }) {
  const [appear] = useState(isNew);
  return (
    <Expand open appear={appear}>
      {children}
    </Expand>
  );
}

/** A short confirm pulse on one row of a list, by its id. */
function useRowPulse(): [(id: string) => string, (id: string) => void] {
  const [on, setOn] = useState<string | null>(null);
  useEffect(() => {
    if (!on) return;
    const t = setTimeout(() => setOn(null), 450);
    return () => clearTimeout(t);
  }, [on]);
  const fire = (id: string) => {
    setOn(null);
    requestAnimationFrame(() => requestAnimationFrame(() => setOn(id)));
  };
  return [(id) => (on === id ? "pulse-once" : ""), fire];
}

export function Categorias() {
  const { householdId, categories, groupLabels, reload, loading } = useHousehold();
  const toast = useToast();
  const [editing, setEditing] = useState<Category | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulseClass, pulse] = useRowPulse();

  // Categories that were not on screen before (just added) open in place.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (categories.length) seen.current = new Set(categories.map((c) => c.id));
  }, [categories]);
  const isNew = (id: string) => seen.current != null && !seen.current.has(id);

  /** Run a change and reload; true if it worked (the error is shown otherwise). */
  async function run(fn: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function edit(c: Category | null) {
    setError(null);
    setEditing(c);
  }

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <BackToSettings />
        <PageHeader
          title="Categorias"
          subtitle="Poucas categorias, para se ver bem onde vai o dinheiro. Toca numa para lhe mudar o nome ou o separador."
        />
      </div>

      {error && !editing && <p className="text-sm text-terracota">{error}</p>}

      {loading && categories.length === 0 ? (
        <div className="space-y-3 skeleton-wait" role="status" aria-label="A carregar">
          <Skeleton className="h-5 w-32" />
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-5 w-full max-w-[16rem]" />
          ))}
        </div>
      ) : (
        GROUP_ORDER.map((grp) => (
          <GroupSection
            key={grp}
            label={groupLabels[grp]}
            items={categories.filter((c) => c.grp === grp)}
            busy={busy}
            isNew={isNew}
            pulseClass={pulseClass}
            onAdd={(name) => run(() => createCategory(householdId!, categories, grp, name))}
            onMove={(c, delta) => run(() => moveCategoryInGroup(categories, c, delta))}
            onEdit={edit}
          />
        ))
      )}

      <p className="text-sm text-tinta/60 dark:text-creme/50 leading-relaxed">
        <LockIcon className="w-3.5 h-3.5 -mt-0.5 mr-1" />
        Categorias que a app usa nas contas (ordenado, representação, renda, Joana, e a de cada um de vocês):
        podes mudar a ordem e o nome (menos os de «Para vocês»), mas não o separador nem removê-las.
      </p>

      <EditCategory
        category={editing}
        busy={busy}
        error={error}
        onClose={() => edit(null)}
        onSave={async (c, patch) => {
          const ok = await run(() => updateCategory(categories, c, patch));
          if (ok) pulse(c.id);
          return ok;
        }}
        onRemove={async (c, target) => {
          const ok = await run(() => removeCategory(c.id, target));
          const to = categories.find((x) => x.id === target)?.name;
          if (ok) toast({ message: to ? `«${c.name}» removida. O que tinha passou para «${to}».` : `«${c.name}» removida.` });
          return ok;
        }}
      />
    </div>
  );
}

function GroupSection({
  label,
  items,
  busy,
  isNew,
  pulseClass,
  onAdd,
  onMove,
  onEdit,
}: {
  label: string;
  items: Category[];
  busy: boolean;
  isNew: (id: string) => boolean;
  pulseClass: (id: string) => string;
  onAdd: (name: string) => Promise<boolean>;
  onMove: (c: Category, delta: -1 | 1) => Promise<boolean>;
  onEdit: (c: Category) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  // Moving a category up or down: each row glides to its new place.
  const list = useFlip<HTMLUListElement>();

  async function add() {
    if (!(await onAdd(newName))) return;
    setNewName("");
    setAdding(false);
  }

  return (
    <Section title={label}>
      <ul ref={list} className="border-t border-areia/70 dark:border-white/10">
        {items.map((c, i) => {
          const locked = isProtectedCategory(c);
          const editable = canRenameCategory(c);
          return (
            <li key={c.id} data-flip={c.id} className="relative">
              <Arrive isNew={isNew(c.id)}>
                <div
                  className={`flex items-center gap-1 border-b border-areia/70 dark:border-white/10 ${pulseClass(c.id)}`}
                >
                  <button
                    type="button"
                    className={`flex-1 min-w-0 flex items-center gap-1.5 py-3 text-left truncate ${
                      editable ? "press-row" : "cursor-default"
                    }`}
                    disabled={!editable}
                    onClick={() => onEdit(c)}
                  >
                    {locked && (
                      <span className="text-tinta/60 dark:text-creme/50" aria-label="usada nos cálculos">
                        <LockIcon />
                      </span>
                    )}
                    <span className="truncate">{c.name}</span>
                  </button>
                  <button
                    type="button"
                    className="press w-10 h-10 rounded-full flex items-center justify-center text-tinta/45 dark:text-creme/45 disabled:opacity-20"
                    aria-label={`Subir ${c.name}`}
                    disabled={busy || i === 0}
                    onClick={() => onMove(c, -1)}
                  >
                    <MoveIcon up />
                  </button>
                  <button
                    type="button"
                    className="press w-10 h-10 rounded-full flex items-center justify-center text-tinta/45 dark:text-creme/45 disabled:opacity-20"
                    aria-label={`Descer ${c.name}`}
                    disabled={busy || i === items.length - 1}
                    onClick={() => onMove(c, 1)}
                  >
                    <MoveIcon up={false} />
                  </button>
                </div>
              </Arrive>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        aria-expanded={adding}
        className="press-row w-full flex items-center gap-2 py-3 text-left text-sm text-tinta/60 dark:text-creme/50"
        onClick={() => setAdding((a) => !a)}
      >
        <PlusX open={adding} className="w-4 h-4" />
        <Swap id={adding}>{adding ? "Cancelar" : "Nova categoria"}</Swap>
      </button>
      <Expand open={adding}>
        <form
          className="flex gap-2 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && newName.trim()) void add();
          }}
        >
          <input
            className="input"
            autoFocus
            value={newName}
            aria-label={`Nome da nova categoria em ${label}`}
            placeholder="Nome da nova categoria"
            onChange={(e) => setNewName(e.target.value)}
          />
          <button className="btn-primary shrink-0" disabled={busy || !newName.trim()}>
            Adicionar
          </button>
        </form>
      </Expand>
    </Section>
  );
}

function EditCategory({
  category,
  busy,
  error,
  onClose,
  onSave,
  onRemove,
}: {
  category: Category | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (c: Category, patch: { name: string; grp: CategoryGroup }) => Promise<boolean>;
  onRemove: (c: Category, targetId: string) => Promise<boolean>;
}) {
  const { householdId, groupLabels, categoriesById } = useHousehold();
  const [name, setName] = useState("");
  const [grp, setGrp] = useState<CategoryGroup>("variavel");
  const [removing, setRemoving] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [usage, setUsage] = useState<{ movements: number; rules: number } | null>(null);
  // The sheet keeps the last category while it slides away.
  const [shown, setShown] = useState<Category | null>(category);

  useEffect(() => {
    // Closing keeps what was on screen while the sheet slides away.
    if (!category) return;
    setShown(category);
    setName(category.name);
    setGrp(category.grp);
    setRemoving(false);
    setTarget(null);
    setUsage(null);
  }, [category]);

  useEffect(() => {
    if (!removing || !category || !householdId) return;
    let active = true;
    categoryUsage(householdId, category.id)
      .then((u) => active && setUsage(u))
      .catch(() => active && setUsage(null));
    return () => {
      active = false;
    };
  }, [removing, category, householdId]);

  const c = category ?? shown;
  if (!c) return null;
  const locked = isProtectedCategory(c);
  const changed = name.trim() !== c.name || grp !== c.grp;
  const budget = c.budget_cents ?? 0;
  const targetCat = target ? categoriesById.get(target) : undefined;

  return (
    <Sheet open={!!category} onClose={onClose} title="Categoria">
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="cat-name">Nome</label>
          <input id="cat-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="cat-grp">Separador</label>
          <select
            id="cat-grp"
            className="input appearance-none disabled:opacity-60"
            value={grp}
            disabled={locked}
            onChange={(e) => setGrp(e.target.value as CategoryGroup)}
          >
            {GROUP_ORDER.map((g) => (
              <option key={g} value={g}>
                {groupLabels[g]}
              </option>
            ))}
          </select>
          <p className="text-xs text-tinta/60 dark:text-creme/50 mt-1.5">
            {locked
              ? "A app usa esta categoria nos cálculos, por isso fica neste separador."
              : "O separador decide onde a categoria conta em Este mês, Meses e Plano (entradas, contas fixas, dia a dia…)."}
          </p>
        </div>
        <button
          className="btn-primary w-full min-h-12"
          disabled={busy || !changed || !name.trim()}
          onClick={async () => {
            if (category && (await onSave(category, { name, grp }))) onClose();
          }}
        >
          Guardar
        </button>

        {error && <p className="text-sm text-terracota">{error}</p>}

        {!locked && (
          <div className="pt-3 border-t border-areia/70 dark:border-white/10">
            <button
              type="button"
              aria-expanded={removing}
              className="press-row w-full flex items-center justify-between gap-2 py-2 text-left text-sm text-terracota"
              onClick={() => setRemoving((r) => !r)}
            >
              <span>Remover esta categoria…</span>
              <Chevron open={removing} className="w-4 h-4 opacity-70" />
            </button>
            <Expand open={removing}>
              <div className="space-y-3 pt-2">
                <div className="text-sm text-tinta/70 dark:text-creme/70">
                  {usage == null ? (
                    <Skeleton className="inline-block align-middle h-4 w-40 mr-1" />
                  ) : (
                    `Tem ${usage.movements} movimento${usage.movements === 1 ? "" : "s"} e ${usage.rules} regra${
                      usage.rules === 1 ? "" : "s"
                    }.`
                  )}{" "}
                  Para onde passam?
                </div>
                <CategoryPicker value={target} allowNone={false} onChange={setTarget} />
                {budget > 0 && targetCat && targetCat.id !== c.id && (
                  <p className="text-xs text-tinta/60 dark:text-creme/50">
                    {targetCat.grp === c.grp
                      ? `O orçamento (${formatCents(budget)}) junta-se ao de «${targetCat.name}».`
                      : `O orçamento (${formatCents(budget)}) deixa de contar: «${targetCat.name}» está noutro separador.`}
                  </p>
                )}
                <p className="text-xs text-tinta/60 dark:text-creme/50">
                  Isto não se pode anular: os movimentos ficam na categoria escolhida.
                </p>
                <button
                  className="btn-ghost w-full min-h-12 text-terracota"
                  disabled={busy || !target || target === c.id}
                  onClick={async () => {
                    if (category && target && (await onRemove(category, target))) onClose();
                  }}
                >
                  Remover e passar tudo para a categoria escolhida
                </button>
              </div>
            </Expand>
          </div>
        )}
      </div>
    </Sheet>
  );
}
