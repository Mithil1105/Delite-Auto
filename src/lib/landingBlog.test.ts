import { describe, expect, it } from "vitest";
import type { BlogPost } from "./blog";
import { pickBlogSections } from "./landingBlog";

const post = (id: string, category: string) => ({ id, category }) as BlogPost;
// newest first, as the database returns them
const posts = [post("1", "Car Safety"), post("2", "Car Care"), post("3", "News"), post("4", "Car Care"), post("5", "News"), post("6", "News"), post("7", "News")];
const all = { visible: true, category: "" };
const only = (category: string) => ({ visible: true, category });
const ids = (pair: BlogPost[][]) => pair.map((list) => list.map((p) => p.id));

describe("pickBlogSections", () => {
  it("gives the first section the newest three and the second the next three", () => {
    expect(ids(pickBlogSections(posts, all, all))).toEqual([["1", "2", "3"], ["4", "5", "6"]]);
  });

  it("lets a chosen category pick first, so 'all categories' never repeats its articles", () => {
    expect(ids(pickBlogSections(posts, all, only("Car Care")))).toEqual([["1", "3", "5"], ["2", "4"]]);
    expect(ids(pickBlogSections(posts, only("car care "), all))).toEqual([["2", "4"], ["1", "3", "5"]]);
  });

  it("leaves a section empty when it is hidden or its category has no article", () => {
    expect(ids(pickBlogSections(posts, { visible: false, category: "" }, only("Offers")))).toEqual([[], []]);
    expect(ids(pickBlogSections(posts, { visible: false, category: "Car Care" }, all))).toEqual([[], ["1", "2", "3"]]);
  });

  it("never shows an article twice when both sections use the same category", () => {
    expect(ids(pickBlogSections(posts, only("News"), only("News")))).toEqual([["3", "5", "6"], ["7"]]);
  });
});
