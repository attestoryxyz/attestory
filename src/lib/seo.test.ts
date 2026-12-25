import assert from "node:assert/strict";
import { test } from "node:test";
import { DOMAIN_LIVE } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

test("pages stay out of search results until the domain is live", () => {
  const { robots } = pageMeta({ path: "/token", title: "t", description: "d" });
  if (DOMAIN_LIVE) assert.equal(robots, undefined);
  else assert.deepEqual(robots, { index: false, follow: true });
  assert.deepEqual(pageMeta({ path: "/x", title: "t", description: "d", noindex: true }).robots, { index: false, follow: true });
});
