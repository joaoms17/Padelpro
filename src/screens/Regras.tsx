import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PageHeader, EmptyState } from "@/components/ui";
import { Loading, Skeleton } from "@/components/kit";
import { Expand, PlusX, Swap } from "@/components/motion";
import { useToast } from "@/components/Toast";
import { Sheet } from "@/components/Sheet";
import { CategoryPicker } from "@/components/CategoryPicker";
import { BackToSettings } from "@/screens/Definicoes";
import { useAuth } from "@/auth/AuthProvider";
import { useHousehold } from "@/data/household";
import {
  applyKeywordToPast,
  createRule,
  deleteRule,
  learnKeywordRule,
  listRules,
  updateRule,
} from "@/data/rules";
import { isUsableKeyword, normalizeKeyword } from "@shared/categorize";
import { GROUP_ORDER } from "@/lib/categories";
import type { Rule } from "@/lib/types";
import { errorMessage } from "@/lib/errors";

const FIELD_LABEL: Record<Rule["field"], string> = {
  merchant: "Descrição",
  description: "Descrição exata",
  counterparty: "Contraparte",
  iban: "IBAN",
};
const MATCH_LABEL: Record<Rule["match_type"], string> = {
  equals: "igual a",
  contains: "contém",
  regex: "regex",
};

const isKeywordRule = (r: Rule) => r.field === "merchant" && r.match_type === "contains";

const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** Opens in place when it is new on screen (a rule just made or brought back); closes when it leaves. */
function Arrive({ isNew, open = true, children }: { isNew: boolean; open?: boolean; children: ReactNode }) {
  const [appear] = useState(isNew);
  return (
    <Expand open={open} appear={appear}>
      {children}
    </Expand>
  );
}

export function Regras() {
  const { session } = useAuth();
  const { householdId, categories, categoriesById, groupLabels } = useHousehold();
  const toast = useToast();
  const [rules, setRules] = useState<Rule[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Rule | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Rules on their way out (deleted, the row closing).
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());
  const [flash, setFlash] = useState<string | null>(null);

  const [adding, setAdding] = useState(false);
  const [pattern, setPattern] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!householdId) return;
    try {
      setRules(await listRules(householdId));
      setLoadError(null);
    } catch (e) {
      // A failed load is not "no rules yet".
      setLoadError(errorMessage(e));
    } finally {
      setLoaded(true);
    }
  }, [householdId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Rules that were not on screen before open in place when they arrive.
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (loaded) seen.current = new Set(rules.map((r) => r.id));
  }, [rules, loaded]);
  const isNew = (id: string) => seen.current != null && !seen.current.has(id);

  // The categories as they are now, for an "Anular" tapped a few seconds later.
  const cats = useRef(categoriesById);
  cats.current = categoriesById;
  // Deleted rules already being put back: each comes back once at most.
  const restoring = useRef(new Set<string>());
  // "Anular" can be tapped after leaving this screen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // A short pulse on the rule that was just saved.
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 450);
    return () => clearTimeout(t);
  }, [flash]);
  const pulse = (id: string) => {
    setFlash(null);
    requestAnimationFrame(() => requestAnimationFrame(() => setFlash(id)));
  };

  /** Run a change and reload; true if it worked (the error is shown otherwise). */
  async function act(fn: () => Promise<string | void>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const m = await fn();
      await load();
      if (m) toast({ message: m });
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function edit(r: Rule | null) {
    setError(null);
    setEditing(r);
  }

  function add() {
    if (!householdId || !categoryId) return;
    return act(async () => {
      const n = await learnKeywordRule({
        householdId,
        keyword: pattern,
        categoryId,
        createdBy: session?.user.id ?? null,
        applyToPast: true,
      });
      setPattern("");
      setCategoryId(null);
      return `Regra criada. ${n} movimento${n === 1 ? "" : "s"} categorizado${n === 1 ? "" : "s"}.`;
    });
  }

  const unmark = (id: string) =>
    setLeaving((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  /**
   * Delete a rule with a way back: the row closes, the rule is deleted, and
   * "Anular" creates the very same rule again (same text, field, kind,
   * category, priority and author), so it lands in the same place. Nothing
   * else points at a rule, so only its id is new.
   */
  async function removeWithUndo(r: Rule) {
    setError(null);
    const gone = deleteRule(r.id).then(
      () => null,
      (e: unknown) => e,
    );
    // The sheet slides away first, then the row closes.
    await wait(180);
    setLeaving((s) => new Set(s).add(r.id));
    const [failed] = await Promise.all([gone, wait(300)]);
    if (failed) {
      unmark(r.id);
      setError(errorMessage(failed));
      return;
    }
    setRules((rs) => rs.filter((x) => x.id !== r.id));
    unmark(r.id);
    toast({ message: "Regra apagada", action: { label: "Anular", onClick: () => void restore(r) } });
  }

  /**
   * "Anular": create the deleted rule again, once. The toast is global, so
   * this may run after the user has left Regras: a failure is told through a
   * toast, never through this screen's error line.
   */
  async function restore(r: Rule) {
    if (restoring.current.has(r.id)) return;
    restoring.current.add(r.id);
    if (mounted.current) setError(null);
    // Its category was removed meanwhile: it would come back somewhere else.
    if (!cats.current.has(r.category_id)) {
      toast({ message: "A categoria desta regra foi removida, por isso a regra não voltou." });
      return;
    }
    try {
      await createRule({
        householdId: r.household_id,
        field: r.field,
        matchType: r.match_type,
        pattern: r.pattern,
        categoryId: r.category_id,
        priority: r.priority,
        createdBy: r.created_by,
      });
    } catch (e) {
      toast({ message: `Não consegui repor a regra: ${errorMessage(e)}` });
      return;
    }
    if (mounted.current) await load().catch(() => {});
  }

  // Rules grouped by their category, in the same order as the category picker.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const visible = rules.filter((r) => {
      if (!q) return true;
      const cat = categoriesById.get(r.category_id)?.name.toLowerCase() ?? "";
      return r.pattern.toLowerCase().includes(q) || cat.includes(q);
    });
    const order = new Map(
      [...categories]
        .sort((a, b) => GROUP_ORDER.indexOf(a.grp) - GROUP_ORDER.indexOf(b.grp) || a.sort - b.sort)
        .map((c, i) => [c.id, i]),
    );
    const byCat = new Map<string, Rule[]>();
    for (const r of visible) byCat.set(r.category_id, [...(byCat.get(r.category_id) ?? []), r]);
    return [...byCat.entries()].sort(([a], [b]) => (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9));
  }, [rules, query, categories, categoriesById]);

  const canAdd = !busy && isUsableKeyword(pattern) && !!categoryId;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <BackToSettings />
        <PageHeader
          title="Regras"
          subtitle="Para que categoria vai cada movimento, pelo texto da descrição. Toca numa regra para a mudar."
        />
      </div>

      <div className="border-y border-areia/70 dark:border-white/10">
        <button
          type="button"
          aria-expanded={adding}
          className="press-row w-full flex items-center gap-2 py-3.5 text-left font-medium text-petroleo"
          onClick={() => setAdding((a) => !a)}
        >
          <PlusX open={adding} />
          <Swap id={adding}>{adding ? "Fechar" : "Nova regra"}</Swap>
        </button>
        <Expand open={adding}>
          <form
            className="space-y-3 pb-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (canAdd) void add();
            }}
          >
            <div>
              <label className="label" htmlFor="new-rule-pattern">Quando a descrição contém</label>
              <input
                id="new-rule-pattern"
                className="input"
                placeholder="Por exemplo: amazon"
                value={pattern}
                onChange={(e) => setPattern(e.target.value)}
              />
              {pattern && !isUsableKeyword(pattern) && (
                <p className="text-xs text-tinta/60 dark:text-creme/50 mt-1">Pelo menos 3 letras, sem códigos.</p>
              )}
            </div>
            <div>
              <label className="label" htmlFor="new-rule-cat">Vai para a categoria</label>
              <CategoryPicker id="new-rule-cat" value={categoryId} allowNone={false} onChange={setCategoryId} />
            </div>
            <button className="btn-primary w-full min-h-12" disabled={!canAdd}>
              Criar e aplicar aos movimentos
            </button>
          </form>
        </Expand>
      </div>

      {error && !editing && <p className="text-sm text-terracota">{error}</p>}

      {rules.length > 0 && (
        <input
          className="input"
          type="search"
          aria-label="Procurar regra ou categoria"
          placeholder="Procurar regra ou categoria…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {loaded && loadError ? (
        <Loading
          error={loadError}
          onRetry={() => {
            setLoaded(false);
            void load();
          }}
        />
      ) : !loaded ? (
        <div className="space-y-6 skeleton-wait" role="status" aria-label="A carregar">
          {[0, 1].map((g) => (
            <div key={g} className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>
      ) : rules.length === 0 ? (
        <EmptyState
          title="Ainda não há regras"
          hint="Cria uma aqui ou usa «Aplicar sempre» ao categorizar um movimento."
        />
      ) : groups.length === 0 ? (
        <p className="text-sm text-tinta/60 dark:text-creme/50 text-center py-6">
          Nenhuma regra tem esse texto ou essa categoria.
        </p>
      ) : (
        <div className="space-y-1">
          {groups.map(([catId, list]) => {
            const cat = categoriesById.get(catId);
            const allLeaving = list.every((r) => leaving.has(r.id));
            const groupNew = list.every((r) => isNew(r.id));
            return (
              <Arrive key={catId} isNew={groupNew} open={!allLeaving}>
                <section className="pt-4">
                  <h2 className="flex items-baseline gap-2 text-base font-display font-semibold">
                    <span>{cat?.name ?? "Categoria removida"}</span>
                    {cat && (
                      <span className="font-sans font-normal text-sm text-tinta/60 dark:text-creme/50">
                        {groupLabels[cat.grp]}
                      </span>
                    )}
                  </h2>
                  <ul className="mt-1 border-t border-areia/70 dark:border-white/10">
                    {list.map((r) => (
                      <li key={r.id}>
                        <Arrive isNew={!groupNew && isNew(r.id)} open={!leaving.has(r.id)}>
                          <button
                            type="button"
                            className={`press-row w-full text-left py-3 flex items-center gap-3 border-b border-areia/70 dark:border-white/10 ${
                              flash === r.id ? "pulse-once" : ""
                            }`}
                            onClick={() => edit(r)}
                          >
                            <span className="min-w-0 truncate">
                              {!isKeywordRule(r) && (
                                <span className="text-tinta/60 dark:text-creme/50">
                                  {FIELD_LABEL[r.field]} {MATCH_LABEL[r.match_type]}{" "}
                                </span>
                              )}
                              «{r.pattern}»
                            </span>
                          </button>
                        </Arrive>
                      </li>
                    ))}
                  </ul>
                </section>
              </Arrive>
            );
          })}
        </div>
      )}

      <EditRule
        rule={editing}
        busy={busy}
        error={error}
        onClose={() => edit(null)}
        onSave={async (r, patch) => {
          const ok = await act(async () => {
            const reapply = patch.reapply && !!householdId && isKeywordRule(r);
            await updateRule(r, { ...patch, toTop: reapply });
            if (reapply) {
              const n = await applyKeywordToPast(
                householdId!,
                patch.pattern != null ? normalizeKeyword(patch.pattern) : r.pattern,
                patch.categoryId ?? r.category_id,
              );
              return `Regra guardada. ${n} movimento${n === 1 ? "" : "s"} atualizado${n === 1 ? "" : "s"}.`;
            }
            return "Regra guardada.";
          });
          if (ok) pulse(r.id);
          return ok;
        }}
        onDeleteWithUndo={(r) => {
          edit(null);
          void removeWithUndo(r);
        }}
        onDelete={(r) =>
          act(async () => {
            await deleteRule(r.id);
            return "Regra apagada. Os movimentos já categorizados ficam como estão.";
          })
        }
      />
    </div>
  );
}

function EditRule({
  rule,
  busy,
  error,
  onClose,
  onSave,
  onDelete,
  onDeleteWithUndo,
}: {
  rule: Rule | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (r: Rule, patch: { pattern?: string; categoryId?: string; reapply: boolean }) => Promise<boolean>;
  onDelete: (r: Rule) => Promise<boolean>;
  onDeleteWithUndo: (r: Rule) => void;
}) {
  const { categoriesById } = useHousehold();
  const [pattern, setPattern] = useState("");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [reapply, setReapply] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // The sheet keeps the last rule while it slides away.
  const [shown, setShown] = useState<Rule | null>(rule);

  useEffect(() => {
    if (!rule) return;
    setShown(rule);
    setPattern(rule.pattern);
    // A rule whose category was removed must get a new one chosen.
    setCategoryId(categoriesById.has(rule.category_id) ? rule.category_id : null);
    setReapply(true);
    setConfirmDelete(false);
    // Reset only when another rule opens, not on a background category reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rule]);

  const r = rule ?? shown;
  if (!r) return null;
  const keyword = isKeywordRule(r);
  const patternChanged = pattern !== r.pattern;
  // Only a changed text is checked: an old rule that is fine as it is stays editable.
  const valid = !patternChanged || (keyword ? isUsableKeyword(pattern) : !!pattern.trim());
  const categoryChanged = !!categoryId && categoryId !== r.category_id;
  const canReapply = keyword && reapply;
  // Deleting can be undone only when the rule can come back exactly as it is:
  // a rule whose category was removed would come back under another one.
  const undoable = categoriesById.has(r.category_id);

  return (
    <Sheet open={!!rule} onClose={onClose} title="Regra">
      <div className="space-y-4">
        <div>
          <label className="label" htmlFor="rule-pattern">
            {keyword ? "Quando a descrição contém" : `${FIELD_LABEL[r.field]} ${MATCH_LABEL[r.match_type]}`}
          </label>
          <input id="rule-pattern" className="input" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          {!valid && (
            <p className="text-xs text-terracota mt-1">
              {keyword ? "Pelo menos 3 letras, sem códigos." : "Não pode ficar vazia."}
            </p>
          )}
        </div>
        <div>
          <label className="label" htmlFor="rule-cat">Vai para a categoria</label>
          <CategoryPicker id="rule-cat" value={categoryId} allowNone={false} onChange={setCategoryId} />
          {!categoriesById.has(r.category_id) && (
            <p className="text-xs text-terracota mt-1">A categoria desta regra foi removida. Escolhe outra.</p>
          )}
        </div>
        {keyword && (
          <label className="flex items-start gap-3 py-1 text-sm text-tinta/70 dark:text-creme/70">
            <input
              type="checkbox"
              className="mt-0.5 w-5 h-5 shrink-0 accent-terracota"
              checked={reapply}
              onChange={(e) => setReapply(e.target.checked)}
            />
            <span>
              Aplicar também aos movimentos que já existem. A regra passa a ter prioridade sobre as outras.
            </span>
          </label>
        )}
        <button
          className="btn-primary w-full min-h-12"
          disabled={busy || !rule || !valid || !categoryId || (!patternChanged && !categoryChanged && !canReapply)}
          onClick={async () => {
            if (!rule) return;
            const ok = await onSave(rule, {
              pattern: patternChanged ? pattern : undefined,
              categoryId: categoryChanged ? categoryId! : undefined,
              reapply: canReapply,
            });
            if (ok) onClose();
          }}
        >
          Guardar
        </button>

        {error && <p className="text-sm text-terracota">{error}</p>}

        <div className="pt-3 border-t border-areia/70 dark:border-white/10 space-y-2">
          {undoable ? (
            <>
              <button
                type="button"
                className="press -ml-3 rounded-full px-3 h-10 text-sm font-medium text-terracota"
                disabled={busy || !rule}
                onClick={() => rule && onDeleteWithUndo(rule)}
              >
                Apagar regra
              </button>
              <p className="text-xs text-tinta/60 dark:text-creme/50">
                Os movimentos já categorizados ficam como estão. Podes anular logo a seguir.
              </p>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-expanded={confirmDelete}
                className="press -ml-3 rounded-full px-3 h-10 text-sm font-medium text-terracota"
                onClick={() => setConfirmDelete((c) => !c)}
              >
                Apagar regra…
              </button>
              <Expand open={confirmDelete}>
                <div className="space-y-2 pt-1">
                  <p className="text-xs text-tinta/60 dark:text-creme/50">
                    A categoria desta regra já foi removida, por isso apagar não se pode anular. Os movimentos já
                    categorizados ficam como estão.
                  </p>
                  <button
                    className="btn-ghost w-full min-h-12 text-terracota"
                    disabled={busy || !rule}
                    onClick={async () => {
                      if (rule && (await onDelete(rule))) onClose();
                    }}
                  >
                    Confirmar: apagar esta regra
                  </button>
                </div>
              </Expand>
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}
