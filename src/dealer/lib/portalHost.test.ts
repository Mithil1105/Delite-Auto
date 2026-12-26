// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { dealerBasename } from "./media";
import { currentPortalSlug } from "./portalHost";

afterEach(() => history.replaceState(null, "", "/"));

it("keeps every page under the dealer's own address", () => {
  history.replaceState(null, "", "/dealer/gautam-bhai/orders");
  expect([currentPortalSlug(), dealerBasename()]).toEqual(["gautam-bhai", "/dealer/gautam-bhai"]);
  history.replaceState(null, "", "/dealer/orders");
  expect([currentPortalSlug(), dealerBasename()]).toEqual([null, "/dealer"]);
});
