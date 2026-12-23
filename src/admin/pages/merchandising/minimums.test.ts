import { describe, expect, it, vi } from "vitest";

const drafts: Record<string, Record<string, unknown>> = {};
vi.mock("../../services/cmsService", () => ({
  getSectionDraft: (_page: string, key: string) => Promise.resolve({ content: drafts[key] ?? {} }),
}));

import { shortDraftLists, tooFew } from "./minimums";

describe("homepage list minimums", () => {
  it("allows nothing picked or four and more, not one to three", () => {
    expect([0, 1, 3, 4, 9].map(tooFew)).toEqual([false, true, true, false, false]);
  });

  it("names the tabs whose saved draft is too short, counting only visible categories", async () => {
    drafts.featured = { productIds: [1, 2, 3, 4] };
    drafts.trending = { productIds: [1, 2] };
    drafts.categories = { categorySelections: [{ visible: true }, { visible: true }, { visible: true }, { visible: false }] };
    expect(await shortDraftLists()).toEqual(["Trending", "Homepage categories"]);
  });
});
