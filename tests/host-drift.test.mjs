import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fixture } from "./helpers/plugin-fixture.mjs";
import {
  checkHostDrift,
  checkHostSnapshot,
} from "../scripts/host-snapshot.mjs";

const root = new URL("../", import.meta.url);
const snapshot = await checkHostSnapshot(root);
function upstream({ changed = [], badPin = false } = {}) {
  const calls = [];
  const fetchImpl = async (address, config) => {
    const url = new URL(address);
    calls.push(url.href);
    assert.equal(config.redirect, "error");
    if (url.hostname === "api.github.com") {
      assert.equal(
        config.headers.Authorization,
        "Bearer example-read-only-job-token",
      );
      return new Response(JSON.stringify({ sha: "f".repeat(40) }));
    }
    assert.equal(config.headers.Authorization, undefined);
    assert.equal(url.hostname, "raw.githubusercontent.com");
    const entry = snapshot.files.find((file) =>
      url.pathname.endsWith("/" + file.source),
    );
    assert.ok(entry);
    const bytes = await readFile(
      new URL("vendor/boardwalk/" + entry.file, root),
    );
    const pinned = url.pathname.includes(snapshot.commit);
    const alter = pinned ? badPin : changed.includes(entry.file);
    return new Response(
      alter ? Buffer.concat([bytes, Buffer.from("\n")]) : bytes,
    );
  };
  return { calls, fetchImpl };
}
test("upstream checking verifies every pinned byte, including the guide, and main", async () => {
  const remote = upstream();
  const result = await checkHostDrift({
    ...remote,
    token: "example-read-only-job-token",
  });
  assert.deepEqual(result.differences, []);
  // One read of the main commit, then each file at the pin and on main.
  assert.equal(snapshot.files.length, 31);
  assert.equal(remote.calls.length, 63);
  assert.ok(
    remote.calls.filter((url) => url.endsWith("/docs/plugins/author-guide.md"))
      .length === 2,
  );
});
test("guide and code drift are reported without rewriting a pin", async () => {
  const remote = upstream({ changed: ["author-guide.md", "datasets.ts"] });
  const result = await checkHostDrift({
    ...remote,
    token: "example-read-only-job-token",
  });
  assert.deepEqual(result.differences.sort(), [
    "author-guide.md",
    "datasets.ts",
  ]);
  assert.equal((await checkHostSnapshot()).commit, snapshot.commit);
});
test("a mismatch at the exact pinned upstream commit refuses the check", async () => {
  await assert.rejects(
    checkHostDrift({
      ...upstream({ badPin: true }),
      token: "example-read-only-job-token",
    }),
    /Pinned upstream source differs/,
  );
});
test("snapshot metadata cannot select a different outbound revision", async (t) => {
  const { root: temporaryRoot } = await fixture(t);
  const metadata = structuredClone(snapshot);
  metadata.commit = "e".repeat(40);
  await writeFile(
    new URL("vendor/boardwalk/snapshot.json", temporaryRoot),
    JSON.stringify(metadata),
  );
  await assert.rejects(
    checkHostDrift({
      root: temporaryRoot,
      fetchImpl: () => assert.fail("Unreviewed metadata must make no request"),
    }),
    /canonical repository, exact commit/,
  );
});

for (const file of ["plugins.ts", "dataset-downloads.ts", "author-guide.md"])
  test(`offline checking refuses coordinated source and digest edits: ${file}`, async (t) => {
    const { root: temporaryRoot } = await fixture(t);
    const path = new URL(`vendor/boardwalk/${file}`, temporaryRoot);
    const bytes = Buffer.concat([await readFile(path), Buffer.from("\n")]);
    await writeFile(path, bytes);
    const metadata = structuredClone(snapshot);
    metadata.files.find((entry) => entry.file === file).sha256 = createHash(
      "sha256",
    )
      .update(bytes)
      .digest("hex");
    await writeFile(
      new URL("vendor/boardwalk/snapshot.json", temporaryRoot),
      JSON.stringify(metadata),
    );
    await assert.rejects(
      checkHostSnapshot(temporaryRoot),
      /Unexpected host snapshot source/,
    );
  });
