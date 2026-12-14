import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

for (const input of ["releases/missing.json", "../outside.json"])
  test(`release checker explains ${input} without a raw stack trace`, () => {
    const result = spawnSync(
      process.execPath,
      ["scripts/check-release.mjs", input],
      {
        cwd: fileURLToPath(new URL("../", import.meta.url)),
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 1);
    assert.match(result.stderr, /^Release check failed:/);
    assert.doesNotMatch(result.stderr, /\n\s+at |file:\/\/|node:internal/);
  });
