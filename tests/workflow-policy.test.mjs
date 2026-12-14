import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stringify, parse } from "yaml";
import { checkWorkflow } from "../scripts/workflow-policy.mjs";

const original = await readFile(
  new URL("../.github/workflows/data.yml", import.meta.url),
  "utf8",
);
test("publishing policy checks actual YAML fields instead of comments", () => {
  checkWorkflow("data.yml", original);
  const config = parse(original);
  delete config.jobs.publish.if;
  const comment = "# vars.DATA_HUB_PUBLISH_ENABLED == 'true'\n";
  assert.throws(
    () => checkWorkflow("data.yml", comment + stringify(config)),
    /real default-branch and enable/,
  );
});
for (const [name, mutate, message] of [
  [
    "automatic cache default",
    (c) => {
      delete c.jobs.publish.steps[1].with["package-manager-cache"];
    },
    /Automatic package caching/,
  ],
  [
    "unconditional job",
    (c) => {
      c.jobs.publish.if = "true";
    },
    /real default-branch/,
  ],
  [
    "PR trigger",
    (c) => {
      c.on.pull_request = {};
    },
    /must be manual/,
  ],
  [
    "shared cache",
    (c) => {
      c.jobs.publish.steps[1].with.cache = "npm";
    },
    /No shared cache/,
  ],
  [
    "additional job",
    (c) => {
      c.jobs.other = structuredClone(c.jobs.publish);
    },
    /Unexpected publication job/,
  ],
  [
    "unscoped rights",
    (c) => {
      c.permissions.contents = "write";
    },
    /read only/,
  ],
  [
    "unversioned action",
    (c) => {
      c.jobs.publish.steps[0].uses = "actions/checkout@main";
    },
    /Unpinned/,
  ],
  [
    "persisted token",
    (c) => {
      c.jobs.publish.steps[0].with["persist-credentials"] = true;
    },
    /credentials persisted/,
  ],
  [
    "indexed secret",
    (c) => {
      c.jobs.publish.steps[0].env = { TOKEN: "${{ secrets['TOKEN'] }}" };
    },
    /No repository secrets/,
  ],
])
  test(`publishing policy refuses ${name}`, () => {
    const config = parse(original);
    mutate(config);
    assert.throws(() => checkWorkflow("data.yml", stringify(config)), message);
  });
