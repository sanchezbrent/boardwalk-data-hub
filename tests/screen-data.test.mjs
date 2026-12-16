import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  snapshot,
  prepareUpdate,
  period,
  newYorkToday,
  entryFrom,
} from "../dist/screen/electricity.js";
import { loadContract, createFeed } from "../scripts/plugin-data.mjs";
const baseline = JSON.parse(
  await readFile(new URL("../samples/electricity-price.json", import.meta.url)),
).data;
const contract = await loadContract();
const valid = () => ({
  month: "2026-10",
  nj: "23.19",
  us: "18.29",
  njPrior: "21.13",
  usPrior: "17.83",
  releasedOn: "2026-11-30",
  verifiedOn: "2026-12-14",
  checked: true,
});
const prepare = (entry = valid(), data = baseline) =>
  prepareUpdate(data, entry, "2026-12-14");
test("manual entry creates a host-valid release without changing the approved input", () => {
  const original = structuredClone(baseline);
  const update = prepare();
  assert.deepEqual(
    createFeed(update, "2026-12-14T15:00:00Z", contract).data,
    update,
  );
  assert.equal(update.period.start, "2026-10-01");
  assert.equal(update.period.end, "2026-10-31");
  assert.equal(update.value, 23.19);
  assert.equal(update.points[0].period, "2025-10-01");
  assert.equal(update.points[0].value, 21.13);
  assert.equal(update.comparators[0].value, 18.29);
  assert.equal(update.comparators[1].value, 17.83);
  assert.match(update.chartText, /October 2026/);
  assert.match(update.chartText, /October 2025/);
  assert.doesNotMatch(update.chartText, /September/);
  assert.deepEqual(baseline, original);
});
test("keeps verified reuse terms but drops old review dates and server fields", () => {
  const data = structuredClone(baseline);
  data.nextReviewOn = "2026-12-01";
  data.reuse.license = "Synthetic fixture terms";
  data.approvedBy = "must-not-leak";
  const update = prepare(valid(), data);
  assert.equal(update.reuse.license, data.reuse.license);
  assert.equal(update.nextReviewOn, undefined);
  assert.equal(update.approvedBy, undefined);
  assert.deepEqual(
    createFeed(update, "2026-12-14T15:00:00Z", contract).data,
    update,
  );
});
for (const [field, value] of [
  ["nj", ""],
  ["nj", "NaN"],
  ["nj", "Infinity"],
  ["nj", "23 cents"],
  ["nj", "1e2"],
  ["us", "0"],
  ["us", "-2"],
  ["us", "200.01"],
  ["nj", "0.001"],
  ["njPrior", ""],
  ["usPrior", ""],
  ["releasedOn", "2026-11-31"],
  ["releasedOn", "2026-10-01"],
  ["verifiedOn", "2026-11-20"],
  ["verifiedOn", "2026-12-15"],
  ["month", "2026-13"],
  ["month", "2026-09"],
  ["month", "2025-09"],
  ["month", "1900-01"],
  ["checked", false],
])
  test(`manual entry refuses invalid ${field}: ${String(value)}`, () => {
    assert.throws(() => prepare({ ...valid(), [field]: value }));
  });
test("calendar boundaries and verification dates use explicit time zones", () => {
  assert.equal(period("2028-02").end, "2028-02-29");
  assert.equal(period("2027-02").end, "2027-02-28");
  assert.equal(period("2026-12").end, "2026-12-31");
  assert.equal(newYorkToday(new Date("2026-12-15T01:00:00Z")), "2026-12-14");
});
test("reads only an approved electricity shape, never inventing a missing baseline", () => {
  assert.deepEqual(
    snapshot({ version: 7, state: "approved", data: baseline }).data,
    baseline,
  );
  assert.equal(snapshot({ version: 0, state: "none", data: null }).data, null);
  assert.throws(() =>
    snapshot({ version: "7", state: "approved", data: baseline }),
  );
  assert.throws(() =>
    snapshot({ version: 7, state: "unknown", data: baseline }),
  );
  const data = structuredClone(baseline);
  data.comparators[1].period = data.comparators[0].period;
  assert.throws(() => snapshot({ version: 7, state: "approved", data }));
  assert.equal(entryFrom(baseline).checked, false);
  assert.equal(entryFrom(baseline).verifiedOn, "");
});
