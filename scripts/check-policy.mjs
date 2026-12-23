import { checkWorkflow } from "./workflow-policy.mjs";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { parse } from "yaml";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
for (const name of readdirSync(
  new URL("../.github/workflows", import.meta.url),
))
  checkWorkflow(name, read(`.github/workflows/${name}`));
assert.deepEqual(
  parse(read(".github/workflows/data.yml")).on.workflow_dispatch.inputs
    .release_path.options,
  JSON.parse(read("boardwalk-plugin.json")).datasets.map(
    ({ key }) => `releases/${key}.json`,
  ),
  "The publish workflow must offer the release file of every dataset",
);
const rules = JSON.parse(read(".github/settings/main.ruleset.json"));
assert.equal(rules.enforcement, "active");
assert.deepEqual(rules.bypass_actors, []);
assert.deepEqual(rules.conditions.ref_name.include, ["refs/heads/main"]);
const pr = rules.rules.find((r) => r.type === "pull_request").parameters;
assert.equal(pr.required_approving_review_count, 0);
for (const flag of [
  "require_code_owner_review",
  "require_last_push_approval",
  "required_review_thread_resolution",
  "dismiss_stale_reviews_on_push",
  "require_extra_approval_for_unattributed_changes",
])
  assert.equal(pr[flag], false, `Unexpected review gate: ${flag}`);
assert.deepEqual(pr.allowed_merge_methods, ["squash"]);
for (const type of ["deletion", "non_fast_forward", "required_linear_history"])
  assert(
    rules.rules.some((rule) => rule.type === type),
    `Missing ${type} protection`,
  );
assert.equal(
  JSON.parse(read(".github/settings/repository.json")).allow_auto_merge,
  false,
);
const checks = rules.rules.find(
  (r) => r.type === "required_status_checks",
).parameters;
assert.equal(checks.strict_required_status_checks_policy, false);
assert.deepEqual(checks.required_status_checks.map((c) => c.context).sort(), [
  "ci",
  "codeql",
]);
assert(checks.required_status_checks.every((c) => c.integration_id === 15368));
assert(rules.rules.some((r) => r.type === "code_scanning"));
const dataRules = JSON.parse(read(".github/settings/data.ruleset.json"));
assert.equal(dataRules.enforcement, "active");
assert.deepEqual(dataRules.bypass_actors, []);
assert.deepEqual(dataRules.conditions.ref_name.include, [
  "refs/heads/boardwalk-data",
]);
assert.deepEqual(dataRules.rules.map((rule) => rule.type).sort(), [
  "deletion",
  "non_fast_forward",
]);
const pkg = JSON.parse(read("package.json"));
assert.equal(pkg.private, true, "This project is not a registry package");
const tagRules = JSON.parse(read(".github/settings/tags.ruleset.json"));
assert.equal(tagRules.enforcement, "active");
assert.deepEqual(tagRules.bypass_actors, []);
assert.deepEqual(tagRules.conditions.ref_name.include, ["refs/tags/v*"]);
assert.deepEqual(
  tagRules.rules.map((rule) => rule.type).sort(),
  ["deletion", "non_fast_forward", "update"],
  "Release tags must not move or be deleted",
);
for (const version of Object.values(pkg.devDependencies))
  assert(/^\d+\.\d+\.\d+$/.test(version), "Dependencies must be exact");
for (const file of [
  "src/index.ts",
  "src/ui.ts",
  "src/contract.ts",
  "src/electricity.ts",
])
  assert(
    !/firebase|wrangler|process\.env|node:|https?:\/\//.test(read(file)),
    `Unexpected browser vendor/network authority in ${file}`,
  );
process.stdout.write(
  "Workflow and package policy passed. Hosted settings still require explicit application.\n",
);
