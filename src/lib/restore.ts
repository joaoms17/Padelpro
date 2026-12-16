// Undo for filing movements ("Anular"): what each row held before, and what
// the save wrote. The rows are put back in batches of the same values, and
// only where they still hold exactly what the save wrote, so an undo never
// overwrites a change made since (by the other person or the bank sync).

export interface FilingChange {
  id: string;
  before: { category_id: string | null; category_source: string | null };
  /** The category the save left on the row (its source is then "manual"). */
  after_category_id: string | null;
}

export interface RestoreBatch {
  ids: string[];
  /** What to write back. */
  category_id: string | null;
  category_source: string | null;
  /** Only rows that still hold this category with source "manual". */
  expect_category_id: string | null;
}

export function restoreBatches(changes: FilingChange[]): RestoreBatch[] {
  const out = new Map<string, RestoreBatch>();
  for (const c of changes) {
    // Nothing to put back: the save didn't change this row.
    if (c.before.category_source === "manual" && c.before.category_id === c.after_category_id) continue;
    const key = JSON.stringify([c.before.category_id, c.before.category_source, c.after_category_id]);
    const b = out.get(key);
    if (b) b.ids.push(c.id);
    else
      out.set(key, {
        ids: [c.id],
        category_id: c.before.category_id,
        category_source: c.before.category_source,
        expect_category_id: c.after_category_id,
      });
  }
  return [...out.values()];
}
