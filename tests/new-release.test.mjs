import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { newRelease, nextRelease } from "../scripts/new-release.mjs";
import { fixture } from "./helpers/plugin-fixture.mjs";
import { ROOT, createFeed, loadContracts } from "../scripts/plugin-data.mjs";

/** Puts the older numbers in the places that a person fills in. */
function fill(next, last) {
  const copy = (row, old) => {
    row.value = old.value;
    if ("marginOfError" in row) row.marginOfError = old.marginOfError;
  };
  const added = next.points.length - last.points.length;
  next.points.forEach((point, index) => {
    if (point.value === null && !point.missingReason)
      copy(point, last.points[index - added]);
  });
  copy(next, last);
  // A year to date adds the new month.
  if (
    last.period.end.slice(0, 7) === last.points.at(-1).period.slice(0, 7) &&
    last.period.start.slice(0, 7) !== last.period.end.slice(0, 7) &&
    last.points.length > 12
  )
    next.value = +(last.value + last.points.at(-1).value).toFixed(2);
  next.comparators.forEach((row, index) => copy(row, last.comparators[index]));
  next.breakdowns?.forEach(({ rows }, list) =>
    rows.forEach((row, index) => copy(row, last.breakdowns[list].rows[index])),
  );
  next.chartText = "Filled in for this test.";
  next.releasedOn = next.verifiedOn = "2027-10-29";
  return next;
}

test("a new release moves every date, and passes only after it is filled in", async () => {
  for (const contract of await loadContracts()) {
    const { key } = contract.dataset;
    if (key === "voter-registration") continue;
    const { data } = JSON.parse(
      await readFile(new URL(`samples/${key}.json`, ROOT)),
    );
    const check = (value) =>
      createFeed(value, "2027-10-30T13:00:00Z", contract).data;
    const next = nextRelease(key, data, contract.schema);
    assert.throws(() => check(next), /value/, key);
    assert.ok(next.period.end > data.period.end, key);
    check(fill(next, data));
  }
});

test("an unfinished release is not replaced", async (t) => {
  const { root } = await fixture(t);
  const file = new URL("releases/household-income.json", root);
  await newRelease("household-income", root);
  const partial = JSON.parse(await readFile(file));
  partial.value = 110000;
  await writeFile(file, JSON.stringify(partial));
  await assert.rejects(newRelease("household-income", root), /not finished/);
  assert.deepEqual(JSON.parse(await readFile(file)), partial);
});

// Fixed periods, so that a newer sample cannot change this test.
for (const [key, start, end, label, expected] of [
  [
    "housing-permits",
    "2026-01-01",
    "2026-11-30",
    "January to November 2026",
    [
      "January to December 2026",
      "January 2027",
      "January to February 2027",
      "January to March 2027",
    ],
  ],
  [
    "electricity-price",
    "2026-11-01",
    "2026-11-30",
    "November 2026",
    ["December 2026", "January 2027"],
  ],
  [
    "chronic-absence",
    "2024-07-01",
    "2025-06-30",
    "2024–25 school year",
    ["2025–26 school year"],
  ],
])
  test(`the periods of ${key} follow each other`, async () => {
    const read = async (path) =>
      JSON.parse(await readFile(new URL(path, ROOT)));
    const schema = await read(`schemas/${key}.schema.json`);
    let { data } = await read(`samples/${key}.json`);
    data.period = { start, end, label };
    for (const next of expected) {
      data = nextRelease(key, data, schema);
      assert.equal(data.period.label, next);
    }
    if (key === "housing-permits")
      assert.deepEqual(
        [data.period.start, data.period.end],
        ["2027-01-01", "2027-03-31"],
      );
  });
