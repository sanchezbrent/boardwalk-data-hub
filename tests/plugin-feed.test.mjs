import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import {
  ROOT,
  loadContract,
  validateFeed,
  createFeed,
  readRelease,
  checkHostSnapshot,
} from "../scripts/plugin-data.mjs";
import { buildPlugin } from "../scripts/build-plugin.mjs";
import { fixture } from "./helpers/plugin-fixture.mjs";

const sample = JSON.parse(
  await readFile(new URL("tests/fixtures/electricity-price.json", ROOT)),
);
const contract = await loadContract();
const raw = (value) => JSON.stringify(value);
test("optional reuse license survives validation for Boardwalk downloads", () => {
  const feed = structuredClone(sample);
  feed.data.reuse.license =
    "Synthetic fixture license; not a real source clearance.";
  assert.deepEqual(validateFeed(raw(feed), contract).data, feed.data);
  assert.equal(
    validateFeed(raw(sample), contract).data.reuse.license,
    undefined,
  );
});

for (const [name, license, message] of [
  ["empty", "", /Electricity schema: \/reuse\/license.*fewer than 1/],
  ["oversized", "x".repeat(301), /reuse.license/],
  ["non-text", 7, /reuse.license/],
  ["HTML", "<script>alert(1)</script>", /Feed text must contain no HTML/],
])
  test(`reuse license refuses ${name} values`, () => {
    const feed = structuredClone(sample);
    feed.data.reuse.license = license;
    assert.throws(() => validateFeed(raw(feed), contract), message);
  });

test("public credit normalizes to NFC before the strict schema check", () => {
  const feed = structuredClone(sample);
  feed.data.reuse.note = "Cafe\u0301 source";
  assert.equal(
    validateFeed(raw(feed), contract).data.reuse.note,
    "Café source",
  );
});

test("the initial manifest requests only a public electricity connection", () => {
  assert.equal(contract.manifest.hostApi, "2026-12");
  assert.deepEqual(contract.manifest.permissions, ["datasets:connect"]);
  assert.deepEqual(contract.manifest.screens, []);
  assert.deepEqual(contract.manifest.embeds, []);
  assert.deepEqual(contract.manifest.secrets, []);
  assert.equal(contract.manifest.datasets.length, 1);
  assert.equal(contract.dataset.visibility, "public");
  assert.equal(
    validateFeed(raw(sample), contract).data.value,
    sample.data.value,
  );
  assert.match(sample.data.methodNote, /Synthetic test fixture/);
});

test("the shipped sample and the committed releases hold real figures that pass", async () => {
  const shipped = await readFile(
    new URL("samples/electricity-price.json", ROOT),
  );
  const feeds = [validateFeed(shipped, contract)];
  for (const name of await readdir(new URL("releases/", ROOT)))
    if (name.endsWith(".json"))
      feeds.push(
        createFeed(
          await readRelease(fileURLToPath(ROOT), `releases/${name}`),
          "2026-12-23T13:00:00Z",
          contract,
        ),
      );
  // Boardwalk's Create from example copies the shipped sample into a real dataset.
  for (const feed of feeds)
    assert.doesNotMatch(raw(feed), /synthetic|fixture|not real/i);
});

const rejected = [
  [
    "unknown envelope field",
    (f) => {
      f.extra = true;
    },
  ],
  [
    "wrong plugin",
    (f) => {
      f.plugin = "another-plugin";
    },
  ],
  [
    "wrong dataset",
    (f) => {
      f.dataset = "another-dataset";
    },
  ],
  [
    "impossible feed date",
    (f) => {
      f.generatedAt = "2026-02-30T12:00:00Z";
    },
  ],
  [
    "unknown nested field",
    (f) => {
      f.data.source.extra = "ignored?";
    },
  ],
  [
    "impossible observation date",
    (f) => {
      f.data.points[0].period = "2025-02-30";
    },
  ],
  [
    "verification before release",
    (f) => {
      f.data.verifiedOn = "2026-11-23";
    },
  ],
  [
    "unsafe source URL",
    (f) => {
      f.data.source.url = "https://user:password@example.org/";
    },
  ],
  [
    "wrong electricity series",
    (f) => {
      f.data.source.seriesId = "OTHER";
    },
  ],
  [
    "wrong electricity unit",
    (f) => {
      f.data.unit = "usd";
    },
  ],
  [
    "wrong geography",
    (f) => {
      f.data.geography.code = "NY";
    },
  ],
  [
    "value unlike current NJ point",
    (f) => {
      f.data.value += 1;
    },
  ],
  [
    "missing prior-year NJ point",
    (f) => {
      f.data.points.shift();
    },
  ],
  [
    "missing prior-year US price",
    (f) => {
      f.data.comparators.pop();
    },
  ],
  [
    "mismatched US series",
    (f) => {
      f.data.comparators[0].source.seriesId = "OTHER";
    },
  ],
  [
    "mismatched US publisher",
    (f) => {
      f.data.comparators[0].source.publisher = "Other publisher";
    },
  ],
  [
    "partial reporting month",
    (f) => {
      f.data.period.end = "2026-09-29";
    },
  ],
  [
    "duplicate observation",
    (f) => {
      f.data.points[0].period = f.data.points[1].period;
    },
  ],
  [
    "uncleared display rights",
    (f) => {
      f.data.reuse.display = "unknown";
    },
  ],
  [
    "uncleared export rights",
    (f) => {
      f.data.reuse.exports = "denied";
    },
  ],
  [
    "missing rights evidence",
    (f) => {
      f.data.reuse.evidence = "";
    },
  ],
  [
    "unsupported public credit",
    (f) => {
      f.data.reuse.note = "電力";
    },
  ],
  [
    "HTML in feed text",
    (f) => {
      f.data.chartText = "<img src=x onerror=alert(1)>";
    },
  ],
  [
    "number outside schema bound",
    (f) => {
      f.data.value = 201;
      f.data.points[1].value = 201;
    },
  ],
];
for (const [name, change] of rejected)
  test(`rejects ${name}`, () => {
    const feed = structuredClone(sample);
    change(feed);
    assert.throws(() => validateFeed(raw(feed), contract));
  });

test("corrections are held for staff instead of automatically published", () => {
  const feed = structuredClone(sample);
  feed.data.changeKind = "correction";
  feed.data.changeNote = "A staff member must review this correction.";
  assert.throws(
    () => validateFeed(raw(feed), contract),
    (error) => error.reason === "held",
  );
});

test("rejects oversized raw files, invalid UTF-8 and stale feed times", () => {
  assert.throws(
    () => validateFeed(`${raw(sample)}${" ".repeat(200 * 1024)}`, contract),
    /200 KiB/,
  );
  assert.throws(() => validateFeed(new Uint8Array([0xff]), contract), /UTF-8/);
  assert.throws(
    () => validateFeed(raw(sample), contract, sample.generatedAt),
    /later/,
  );
  const feed = { ...sample, generatedAt: "2026-11-25T15:00:00.000000002Z" };
  assert.throws(
    () => validateFeed(raw(feed), contract, "2026-11-25T15:00:00.000000003Z"),
    /later/,
  );
  assert.equal(
    validateFeed(raw(feed), contract, "2026-11-25T15:00:00.000000001Z")
      .generatedAt,
    feed.generatedAt,
  );
});

test("rejects private manifest data and unpinned schemas", async (t) => {
  const { root } = await fixture(t);
  const manifest = structuredClone(contract.manifest);
  manifest.datasets[0].visibility = "staff";
  await writeFile(new URL("boardwalk-plugin.json", root), raw(manifest));
  await assert.rejects(loadContract(root), /public data only/);
  await writeFile(
    new URL("boardwalk-plugin.json", root),
    raw(contract.manifest),
  );
  await writeFile(
    new URL(contract.dataset.schema, root),
    raw({ $ref: "https://example.org/schema.json" }),
  );
  await assert.rejects(loadContract(root), /inside the schema/);
});

test("the manifest cannot change this repository's permanent plugin identity", async (t) => {
  const { root } = await fixture(t);
  const manifest = structuredClone(contract.manifest);
  manifest.id = "another-plugin";
  await writeFile(new URL("boardwalk-plugin.json", root), raw(manifest));
  await assert.rejects(loadContract(root), /permanent plugin id/);
});

test("detects edits to the byte-for-byte host validator snapshot", async (t) => {
  const { root } = await fixture(t);
  await writeFile(new URL("vendor/boardwalk/plugins.ts", root), "// changed\n");
  await assert.rejects(checkHostSnapshot(root), /Host snapshot changed/);
});

async function digestFiles(directory) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  });
  const files = {};
  for (const entry of entries.filter((item) => item.isFile())) {
    const path = join(entry.parentPath, entry.name);
    files[path.slice(directory.length)] = createHash("sha256")
      .update(await readFile(path))
      .digest("hex");
  }
  return files;
}

test("the host build is deterministic and excludes all earlier editor code", async (t) => {
  const { path, root } = await fixture(t);
  const first = pathToFileURL(`${path}/build one/`);
  const second = pathToFileURL(`${path}/build two/`);
  await buildPlugin(root, first);
  await buildPlugin(root, second);
  const files = await digestFiles(`${path}/build one`);
  assert.deepEqual(files, await digestFiles(`${path}/build two`));
  assert.deepEqual(Object.keys(files).sort(), [
    "/LICENSE",
    "/NOTICE",
    "/boardwalk-plugin.json",
    "/samples/electricity-price.json",
    "/schemas/electricity-price.schema.json",
  ]);
  assert.deepEqual((await readdir(first)).sort(), [
    "LICENSE",
    "NOTICE",
    "boardwalk-plugin.json",
    "embeds",
    "samples",
    "schemas",
    "screens",
  ]);
  const previous = await readFile(
    new URL("boardwalk-plugin.json", first),
    "utf8",
  );
  const changed = structuredClone(contract.manifest);
  changed.permissions.push("datasets:read");
  await writeFile(new URL("boardwalk-plugin.json", root), raw(changed));
  await assert.rejects(buildPlugin(root, first), /only the public electricity/);
  assert.equal(
    await readFile(new URL("boardwalk-plugin.json", first), "utf8"),
    previous,
  );
});
