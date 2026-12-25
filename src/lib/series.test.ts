import { test } from "node:test";
import assert from "node:assert/strict";
import { STATE_BITS } from "./evidence/checklist";
import { steps } from "./series";

const ok = String(STATE_BITS.found << 2);
test("history starts when every service was read, and merges one refresh into one point", () => {
  const s = steps([
    { id: "a", history: [{ t: 100, b: ok, ms: 10 }, { t: 1000, b: "0", ms: null }] },
    { id: "b", history: [{ t: 110, b: ok, ms: 30 }, { t: 1010, b: ok, ms: 50 }] },
  ]);
  assert.deepEqual(s, [{ t: 110, verified: 2, median: 30 }, { t: 1010, verified: 1, median: 50 }]);
  assert.deepEqual(steps([{ id: "a", history: [{ t: 1, b: ok, ms: 1 }] }, { id: "b", history: [] }]), []);
});
