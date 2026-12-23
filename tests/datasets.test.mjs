import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  ROOT,
  createFeed,
  loadContract,
  loadContracts,
  readRelease,
  releaseKey,
  validateFeed,
} from "../scripts/plugin-data.mjs";
import { buildPlugin } from "../scripts/build-plugin.mjs";
import { publishFeed } from "../scripts/publish-feed.mjs";
import {
  HOST_NUDGE_AUDIENCE,
  HOST_NUDGE_URL,
} from "../scripts/feed-protocol.mjs";
import { hubReleaseFigure } from "../vendor/boardwalk/data-hub-releases.ts";
import { fixture } from "./helpers/plugin-fixture.mjs";

const KEY = "housing-permits";
const json = JSON.stringify;

/** Made-up permits. The period starts on January 1 and grows by a month in each release. */
function permits(months) {
  const points = Array.from({ length: 12 + months }, (_, index) => ({
    period: `${2025 + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}-01`,
    value: 1000 + index,
  }));
  return {
    label: "Made-up housing permits",
    unit: "number",
    value: points.slice(12).reduce((sum, { value }) => sum + value, 0),
    period: {
      start: "2026-01-01",
      end: new Date(Date.UTC(2026, months, 0)).toISOString().slice(0, 10),
      label: `${months} months of 2026`,
    },
    geography: { level: "state", code: "NJ", label: "New Jersey" },
    adjustment: "not_seasonally_adjusted",
    points,
    chartText: "Synthetic test fixture.",
    methodNote: "Synthetic test fixture.",
    comparators: [],
    source: {
      publisher: "Example publisher",
      title: "Example table",
      url: "https://fred.stlouisfed.org/series/NJBPPRIV",
      seriesId: "NJBPPRIV",
    },
    releasedOn: "2026-11-25",
    verifiedOn: "2026-11-26",
    changeKind: "new_release",
    changeNote: "",
    reuse: {
      display: "allowed",
      exports: "allowed",
      evidence: "Synthetic test fixture.",
      note: "Example source",
    },
  };
}
const envelope = (data) => ({
  feedVersion: 1,
  plugin: "data-hub",
  dataset: KEY,
  generatedAt: "2026-11-26T15:00:00Z",
  data,
});

/** A copy of this plugin that has housing permits as its only other dataset. */
async function withPermits(t) {
  const { root } = await fixture(t);
  const manifest = JSON.parse(
    await readFile(new URL("boardwalk-plugin.json", root)),
  );
  manifest.datasets = [
    manifest.datasets.find(({ key }) => key === "electricity-price"),
    {
      key: KEY,
      title: "Housing permits",
      kind: "dataset-release",
      visibility: "public",
      schema: `schemas/${KEY}.schema.json`,
      feed: `data/${KEY}.json`,
    },
  ];
  const files = {
    "boardwalk-plugin.json": manifest,
    [`schemas/${KEY}.schema.json`]: { type: "object" },
    [`samples/${KEY}.json`]: envelope(permits(9)),
    [`releases/${KEY}.json`]: permits(10),
  };
  for (const [file, value] of Object.entries(files))
    await writeFile(new URL(file, root), json(value));
  return root;
}

test("every shipped sample is real, passes and is recognized as its own figure", async () => {
  const contracts = await loadContracts();
  const figures = new Set();
  for (const contract of contracts) {
    const sample = await readFile(
      new URL(`samples/${contract.dataset.key}.json`, ROOT),
    );
    const { data } = validateFeed(sample, contract);
    assert.equal(hubReleaseFigure(data), contract.figure.id);
    figures.add(contract.figure.id);
    assert.doesNotMatch(json(data), /synthetic|fixture|not real|made-up/i);
  }
  assert.equal(figures.size, contracts.length, "Two datasets feed one figure");
  // Each release file belongs to the dataset in its name.
  for (const name of await readdir(new URL("releases/", ROOT)))
    if (name.endsWith(".json")) {
      const path = `releases/${name}`;
      const { data } = createFeed(
        await readRelease(fileURLToPath(ROOT), path),
        "2026-12-23T13:00:00Z",
        await loadContract(ROOT, releaseKey(path)),
      );
      assert.doesNotMatch(json(data), /synthetic|fixture|not real|made-up/i);
    }
});

test("a release that Boardwalk does not recognize is refused with a reason", async (t) => {
  const contract = await loadContract(await withPermits(t), KEY);
  assert.equal(
    validateFeed(json(envelope(permits(10))), contract).data.value,
    permits(10).value,
  );
  for (const change of [
    (data) => (data.source.seriesId = "NJBPPRIVSA"),
    (data) => (data.unit = "people"),
    (data) => Object.assign(data.geography, { code: "NY", label: "New York" }),
  ]) {
    const data = permits(10);
    change(data);
    assert.throws(
      () => validateFeed(json(envelope(data)), contract),
      /does not recognize this release as the housing permits figure/,
    );
  }
});

test("a feed cannot carry the figure of another dataset", async (t) => {
  const root = await withPermits(t);
  const electricity = await loadContract(root);
  assert.throws(
    () => validateFeed(json(envelope(permits(10))), electricity),
    /must be for the electricity-price dataset/,
  );
  assert.throws(
    () => createFeed(permits(10), "2026-11-26T15:00:00Z", electricity),
    /Electricity schema/,
  );
});

test("the manifest and the figure list must both name a dataset", async (t) => {
  const root = await withPermits(t);
  await assert.rejects(loadContract(root, "other"), /no dataset with the key/);
  const file = new URL("boardwalk-plugin.json", root);
  const manifest = JSON.parse(await readFile(file));
  manifest.datasets[1].key = "other";
  manifest.datasets[1].feed = "data/other.json";
  await writeFile(file, json(manifest));
  await assert.rejects(loadContracts(root), /Name the Data Hub figure/);
});

test("the build holds the schema and the sample of every dataset", async (t) => {
  const root = await withPermits(t);
  const files = await buildPlugin(root);
  for (const key of ["electricity-price", KEY])
    for (const file of [`schemas/${key}.schema.json`, `samples/${key}.json`]) {
      assert.ok(files.includes(file));
      assert.deepEqual(
        await readFile(new URL(`dist/plugin/${file}`, root)),
        await readFile(new URL(file, root)),
      );
    }
  await writeFile(
    new URL(`samples/${KEY}.json`, root),
    json(envelope({ ...permits(9), value: 1 })),
  );
  await assert.rejects(buildPlugin(root), /value/);
});

/** Publishes the permits release when the data branch holds electricity and `previous`. */
async function publish(root, previous) {
  const writes = [];
  let nudge;
  const blobs = {
    electricity: "{}",
    permits: json(envelope(previous)),
  };
  const reply = (value, status = 200) => new Response(json(value), { status });
  const fetchImpl = async (address, { method = "GET", body } = {}) => {
    const url = new URL(address);
    if (url.hostname === "identity.example.org")
      return reply({ value: "example-token" });
    if (url.href === HOST_NUDGE_URL) {
      nudge = JSON.parse(body);
      return reply({}, 202);
    }
    const path = url.pathname.replace("/repos/example-org/data-hub/git/", "");
    if (method !== "GET") {
      writes.push([path, JSON.parse(body)]);
      return reply({ sha: "c".repeat(40) }, 201);
    }
    if (path === "ref/heads/main")
      return reply({ object: { sha: "f".repeat(40) } });
    if (path === "ref/heads/boardwalk-data")
      return reply({ object: { sha: "a".repeat(40) } });
    if (path.startsWith("commits/"))
      return reply({ tree: { sha: "d".repeat(40) } });
    if (path.startsWith("trees/"))
      return reply({
        truncated: false,
        tree: [
          { path: "data", type: "tree", mode: "040000" },
          ...Object.entries({
            electricity: "electricity-price",
            permits: KEY,
          }).map(([sha, key]) => ({
            path: `data/${key}.json`,
            type: "blob",
            mode: "100644",
            sha,
          })),
        ],
      });
    return reply({
      encoding: "base64",
      content: Buffer.from(blobs[path.replace("blobs/", "")]).toString(
        "base64",
      ),
    });
  };
  const result = await publishFeed({
    root,
    fetchImpl,
    now: () => "2026-12-23T13:00:00Z",
    wait: async () => {},
    env: {
      DATA_HUB_PUBLISH_ENABLED: "true",
      GITHUB_REPOSITORY: "example-org/data-hub",
      DEFAULT_BRANCH: "main",
      GITHUB_REF: "refs/heads/main",
      GITHUB_SHA: "f".repeat(40),
      RELEASE_PATH: `releases/${KEY}.json`,
      GH_TOKEN: "example-github-job-token",
      ACTIONS_ID_TOKEN_REQUEST_TOKEN: "example-identity-request-token",
      ACTIONS_ID_TOKEN_REQUEST_URL: "https://identity.example.org/token",
      NUDGE_URL: HOST_NUDGE_URL,
      NUDGE_AUDIENCE: HOST_NUDGE_AUDIENCE,
    },
  }).catch((error) => ({ error, writes }));
  return { ...result, writes: Object.fromEntries(writes), nudge };
}

test("a release publishes to its own feed file and names its own dataset", async (t) => {
  const { writes, nudge } = await publish(await withPermits(t), permits(9));
  // The base tree keeps the feeds of the other figures.
  assert.equal(writes.trees.base_tree, "d".repeat(40));
  assert.deepEqual(
    writes.trees.tree.map(({ path }) => path),
    [`data/${KEY}.json`],
  );
  assert.equal(JSON.parse(writes.blobs.content).dataset, KEY);
  assert.deepEqual(nudge, {
    plugin: "data-hub",
    dataset: KEY,
    commit: "c".repeat(40),
  });
});

test("a longer year to date is newer, and a shorter or changed one is refused", async (t) => {
  const root = await withPermits(t);
  const later = await publish(root, permits(11));
  assert.match(later.error.message, /earlier reporting period/);
  const changed = permits(10);
  changed.points.at(-1).value += 1;
  changed.value += 1;
  const same = await publish(root, changed);
  assert.match(same.error.message, /staff correction/);
  for (const { writes, nudge } of [later, same]) {
    assert.deepEqual(writes, {});
    assert.equal(nudge, undefined);
  }
});
