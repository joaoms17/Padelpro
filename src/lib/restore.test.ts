import { describe, expect, it } from "vitest";
import { restoreBatches } from "./restore";

describe("restoreBatches", () => {
  it("groups rows by what they held before and what the save wrote", () => {
    const b = restoreBatches([
      { id: "a", before: { category_id: null, category_source: null }, after_category_id: "super" },
      { id: "b", before: { category_id: null, category_source: null }, after_category_id: "super" },
      { id: "c", before: { category_id: "rest", category_source: "sugestao" }, after_category_id: "super" },
    ]);
    expect(b).toEqual([
      { ids: ["a", "b"], category_id: null, category_source: null, expect_category_id: "super" },
      { ids: ["c"], category_id: "rest", category_source: "sugestao", expect_category_id: "super" },
    ]);
  });

  it("undoes a confirmation: same category, back to the suggestion", () => {
    const b = restoreBatches([
      { id: "a", before: { category_id: "super", category_source: "sugestao" }, after_category_id: "super" },
      { id: "b", before: { category_id: "net", category_source: "ai" }, after_category_id: "net" },
    ]);
    expect(b).toEqual([
      { ids: ["a"], category_id: "super", category_source: "sugestao", expect_category_id: "super" },
      { ids: ["b"], category_id: "net", category_source: "ai", expect_category_id: "net" },
    ]);
  });

  it("skips rows the save didn't change", () => {
    expect(
      restoreBatches([{ id: "a", before: { category_id: "super", category_source: "manual" }, after_category_id: "super" }]),
    ).toEqual([]);
  });
});
