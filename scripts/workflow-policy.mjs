import assert from "node:assert/strict";
import { parseDocument } from "yaml";

export function checkWorkflow(name, text) {
  const document = parseDocument(text, { uniqueKeys: true });
  assert.equal(document.errors.length, 0, `Invalid workflow YAML: ${name}`);
  const config = document.toJS({ maxAliasCount: 0 });
  const events = Object.keys(config.on ?? {});
  assert(
    !events.includes("pull_request_target"),
    "Untrusted privileged PR trigger",
  );
  assert.deepEqual(
    config.permissions,
    { contents: "read" },
    "Default workflow rights must be read only",
  );
  for (const job of Object.values(config.jobs)) {
    assert(
      !JSON.stringify(job["runs-on"]).includes("self-hosted"),
      "Do not run repository code on a privileged host",
    );
    for (const step of job.steps ?? []) {
      if (step.uses)
        assert(
          /@[a-f0-9]{40}$/.test(step.uses),
          `Unpinned action ${step.uses}`,
        );
      if (step.uses?.startsWith("actions/checkout@"))
        assert.equal(
          step.with?.["persist-credentials"],
          false,
          "Checkout credentials persisted",
        );
      assert(
        !/npm\s+publish/.test(step.run ?? ""),
        "No registry publication from CI",
      );
    }
  }
  assert(
    !JSON.stringify(config).includes("secrets."),
    "No repository secrets in these workflows",
  );
  if (name === "data.yml") {
    assert.deepEqual(
      events,
      ["workflow_dispatch"],
      "Feed publication must be manual",
    );
    assert.deepEqual(
      Object.keys(config.jobs),
      ["publish"],
      "Unexpected publication job",
    );
    const job = config.jobs.publish;
    const condition = job.if
      ?.trim()
      .replace(/^\$\{\{\s*|\s*\}\}$/g, "")
      .replace(/\s+/g, " ");
    assert.equal(
      condition,
      "github.ref == format('refs/heads/{0}', github.event.repository.default_branch) && vars.DATA_HUB_PUBLISH_ENABLED == 'true'",
      "Feed publication needs the real default-branch and enable conditions",
    );
    assert.deepEqual(
      job.permissions,
      { contents: "write", "id-token": "write" },
      "Unexpected publication rights",
    );
    assert.equal(
      config.concurrency?.["cancel-in-progress"],
      false,
      "Do not cancel an in-flight feed write",
    );
    for (const step of job.steps) {
      assert(
        !step.uses?.startsWith("actions/cache@") && !step.with?.cache,
        "No shared cache in the privileged publish job",
      );
      if (step.uses?.startsWith("actions/setup-node@"))
        assert.equal(
          step.with?.["package-manager-cache"],
          false,
          "Automatic package caching must be disabled",
        );
    }
  } else {
    assert(
      events.includes("pull_request") && events.includes("merge_group"),
      `Missing PR/queue event: ${name}`,
    );
  }
  return config;
}
