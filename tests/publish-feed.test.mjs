import test from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, symlink } from "node:fs/promises";
import { ROOT } from "../scripts/plugin-data.mjs";
import { createHash } from "node:crypto";
import {
  HOST_NUDGE_URL,
  HOST_NUDGE_AUDIENCE,
  readPreviousFeed,
} from "../scripts/feed-protocol.mjs";
import { publishFeed } from "../scripts/publish-feed.mjs";
import { fixture } from "./helpers/plugin-fixture.mjs";

const sample = JSON.parse(
  await readFile(new URL("samples/electricity-price.json", ROOT)),
);
const env = {
  DATA_HUB_PUBLISH_ENABLED: "true",
  GITHUB_REPOSITORY: "example-org/data-hub",
  DEFAULT_BRANCH: "main",
  GITHUB_REF: "refs/heads/main",
  GITHUB_SHA: "f".repeat(40),
  RELEASE_PATH: "releases/electricity-price.json",
  GH_TOKEN: "example-github-job-token",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "example-identity-request-token",
  ACTIONS_ID_TOKEN_REQUEST_URL:
    "https://identity.example.org/token?request=example",
  NUDGE_URL: HOST_NUDGE_URL,
  NUDGE_AUDIENCE: HOST_NUDGE_AUDIENCE,
};
const before = "a".repeat(40),
  after = "c".repeat(40);
const result = (value, status = 200) =>
  new Response(JSON.stringify(value), { status });

function service({
  existing = false,
  statuses = [202],
  extraFile = false,
  conflict = false,
  staleSource = false,
  previousFeed = sample,
  retryAfter = "3600",
} = {}) {
  const calls = [];
  let head = existing ? before : null;
  let content = JSON.stringify(previousFeed);
  let pending;
  const fetchImpl = async (address, options = {}) => {
    const url = new URL(address),
      method = options.method ?? "GET";
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({
      url,
      method,
      body,
      headers: options.headers,
      redirect: options.redirect,
    });
    if (url.hostname === "identity.example.org") {
      assert.equal(url.searchParams.get("audience"), env.NUDGE_AUDIENCE);
      assert.equal(
        options.headers.Authorization,
        `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`,
      );
      assert.equal(options.redirect, "error");
      return result({ value: "example-short-lived-oidc-token" });
    }
    if (url.href === HOST_NUDGE_URL) {
      assert.equal(
        options.headers.Authorization,
        "Bearer example-short-lived-oidc-token",
      );
      assert.deepEqual(body, {
        plugin: "data-hub",
        dataset: "electricity-price",
        commit: head,
      });
      assert.equal(options.redirect, "manual");
      const status = statuses.length > 1 ? statuses.shift() : statuses[0];
      if (status instanceof Error) throw status;
      return new Response(JSON.stringify({ accepted: status === 202 }), {
        status,
        headers: { "retry-after": retryAfter },
      });
    }
    assert.equal(url.hostname, "api.github.com");
    assert.equal(options.headers.Authorization, `Bearer ${env.GH_TOKEN}`);
    assert.equal(options.redirect, "error");
    const path = url.pathname.replace("/repos/example-org/data-hub", "");
    if (method === "GET" && path === "/git/ref/heads/main")
      return result({
        object: { sha: staleSource ? "1".repeat(40) : env.GITHUB_SHA },
      });
    if (method === "GET" && path === "/git/ref/heads/boardwalk-data")
      return head ? result({ object: { sha: head } }) : result({}, 404);
    if (method === "GET" && path.startsWith("/git/commits/"))
      return result({ tree: { sha: "d".repeat(40) } });
    if (method === "GET" && path.startsWith("/git/trees/"))
      return result({
        truncated: false,
        tree: [
          { path: "data", type: "tree", mode: "040000" },
          {
            path: "data/electricity-price.json",
            type: "blob",
            mode: "100644",
            sha: "e".repeat(40),
          },
          ...(extraFile
            ? [{ path: "source.js", type: "blob", mode: "100644" }]
            : []),
        ],
      });
    if (method === "GET" && path.startsWith("/git/blobs/"))
      return result({
        encoding: "base64",
        content: Buffer.from(content).toString("base64"),
      });
    if (method === "POST" && path === "/git/blobs") {
      pending = body.content;
      return result({ sha: "e".repeat(40) }, 201);
    }
    if (method === "POST" && path === "/git/trees")
      return result({ sha: "b".repeat(40) }, 201);
    if (method === "POST" && path === "/git/commits")
      return result({ sha: after }, 201);
    if (
      (method === "POST" && path === "/git/refs") ||
      (method === "PATCH" && path === "/git/refs/heads/boardwalk-data")
    ) {
      if (conflict) return result({}, 422);
      head = body.sha;
      content = pending;
      return result({}, method === "POST" ? 201 : 200);
    }
    throw new Error(`Unexpected request ${method} ${path}`);
  };
  return { fetchImpl, calls, content: () => content };
}

function nextMonth() {
  const data = structuredClone(sample.data);
  data.period = {
    start: "2026-10-01",
    end: "2026-10-31",
    label: "October 2026",
  };
  data.points[0].period = "2025-10-01";
  data.points[1].period = "2026-10-01";
  for (const [index, item] of data.comparators.entries()) {
    const year = index === 0 ? "2026" : "2025";
    item.period = {
      start: `${year}-10-01`,
      end: `${year}-10-31`,
      label: `October ${year}`,
    };
  }
  return data;
}

async function setup(t, serviceOptions) {
  const { root } = await fixture(t);
  await writeFile(new URL(env.RELEASE_PATH, root), JSON.stringify(sample.data));
  const remote = service(serviceOptions);
  const options = {
    root,
    env,
    fetchImpl: remote.fetchImpl,
    now: () => "2026-12-03T18:00:00Z",
    wait: async () => {},
  };
  return { root, remote, options };
}
const writes = (remote) =>
  remote.calls.filter(
    (call) => call.url.hostname === "api.github.com" && call.method !== "GET",
  );

test("creates a feed-only orphan branch and nudges its exact commit", async (t) => {
  const { remote, options } = await setup(t);
  assert.deepEqual(await publishFeed(options), {
    commit: after,
    unchanged: false,
    accepted: true,
  });
  assert.deepEqual(
    writes(remote).find((call) => call.url.pathname.endsWith("/git/commits"))
      .body.parents,
    [],
  );
  assert.deepEqual(
    writes(remote)
      .find((call) => call.url.pathname.endsWith("/git/trees"))
      .body.tree.map((item) => item.path),
    ["data/electricity-price.json"],
  );
  assert.equal(
    JSON.parse(remote.content()).generatedAt,
    "2026-12-03T18:00:00Z",
  );
});

test("an unchanged release resends the original commit without creating a revision", async (t) => {
  const { remote, options } = await setup(t, { existing: true });
  assert.deepEqual(await publishFeed(options), {
    commit: before,
    unchanged: true,
    accepted: true,
  });
  assert.equal(writes(remote).length, 0);
});

test("a changed release uses the previous parent and a non-forced branch update", async (t) => {
  const { root, remote, options } = await setup(t, { existing: true });
  const release = nextMonth();
  release.value = release.points[1].value = 23.5;
  await writeFile(new URL(env.RELEASE_PATH, root), JSON.stringify(release));
  await publishFeed(options);
  assert.deepEqual(
    writes(remote).find((call) => call.url.pathname.endsWith("/git/commits"))
      .body.parents,
    [before],
  );
  assert.deepEqual(writes(remote).at(-1).body, { sha: after, force: false });
});

test("a failed nudge retains the commit and a later run retries without another commit", async (t) => {
  const statuses = [503, 503, 503, 503, 202];
  const { remote, options } = await setup(t, { statuses });
  await assert.rejects(publishFeed(options), /503.*feed commit is retained/);
  const count = writes(remote).length;
  assert.deepEqual(await publishFeed(options), {
    commit: after,
    unchanged: true,
    accepted: true,
  });
  assert.equal(writes(remote).length, count);
});

test("retries transient failures using the same feed commit", async (t) => {
  const { remote, options } = await setup(t, {
    statuses: [new Error("timeout"), 503, 202],
  });
  const pauses = [];
  await publishFeed({ ...options, wait: async (ms) => pauses.push(ms) });
  assert.deepEqual(pauses, [500, 1000]);
  assert.equal(
    writes(remote).filter((call) => call.url.pathname.endsWith("/git/commits"))
      .length,
    1,
  );
});

for (const status of [200, 302, 400, 401, 403, 409])
  test(`nudge status ${status} fails without a retry or success claim`, async (t) => {
    const { remote, options } = await setup(t, { statuses: [status] });
    await assert.rejects(
      publishFeed(options),
      new RegExp(`refused \\(${status}\\)`),
    );
    assert.equal(
      remote.calls.filter((call) => call.url.href === HOST_NUDGE_URL).length,
      1,
    );
  });

test("refuses a concurrent branch change without requesting an identity token", async (t) => {
  const { remote, options } = await setup(t, { conflict: true });
  await assert.rejects(publishFeed(options), /422/);
  assert.equal(
    remote.calls.filter((call) => call.url.hostname === "identity.example.org")
      .length,
    0,
  );
});

test("refuses code or other files on the public feed branch", async (t) => {
  const { remote, options } = await setup(t, {
    existing: true,
    extraFile: true,
  });
  await assert.rejects(publishFeed(options), /only manifest feed files/);
  assert.equal(writes(remote).length, 0);
});

test("refuses a rerun of an outdated source commit", async (t) => {
  const { remote, options } = await setup(t, { staleSource: true });
  await assert.rejects(publishFeed(options), /source branch changed/);
  assert.equal(writes(remote).length, 0);
  assert.equal(remote.calls.length, 1);
});

test("an earlier reporting period cannot be republished as a new release", async (t) => {
  const { root, remote, options } = await setup(t, { existing: true });
  const release = structuredClone(sample.data);
  const priorYear = (date) => `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
  release.period.start = priorYear(release.period.start);
  release.period.end = priorYear(release.period.end);
  for (const point of release.points) point.period = priorYear(point.period);
  for (const comparator of release.comparators) {
    comparator.period.start = priorYear(comparator.period.start);
    comparator.period.end = priorYear(comparator.period.end);
  }
  await writeFile(new URL(env.RELEASE_PATH, root), JSON.stringify(release));
  await assert.rejects(publishFeed(options), /earlier reporting period/);
  assert.equal(writes(remote).length, 0);
});

test("disabled publication, wrong branch, sample paths and invalid releases make no network request", async (t) => {
  const { root, remote, options } = await setup(t);
  for (const changed of [
    { DATA_HUB_PUBLISH_ENABLED: "false" },
    { GITHUB_REF: "refs/heads/feature/example" },
    { RELEASE_PATH: "samples/electricity-price.json" },
    { RELEASE_PATH: "releases/../samples/electricity-price.json" },
    { NUDGE_URL: "http://boardwalk.example.org/nudge" },
  ])
    await assert.rejects(
      publishFeed({ ...options, env: { ...env, ...changed } }),
    );
  await writeFile(
    new URL(env.RELEASE_PATH, root),
    JSON.stringify({ ...sample.data, value: -1 }),
  );
  await assert.rejects(publishFeed(options));
  assert.equal(remote.calls.length, 0);
});

test("release input cannot escape through a symlink", async (t) => {
  const { root, remote, options } = await setup(t);
  await symlink(
    new URL("samples/electricity-price.json", root),
    new URL("releases/outside.json", root),
  );
  await assert.rejects(
    publishFeed({
      ...options,
      env: { ...env, RELEASE_PATH: "releases/outside.json" },
    }),
    /inside releases/,
  );
  assert.equal(remote.calls.length, 0);
});
test("changed values in the same reporting month require staff correction", async (t) => {
  const { root, remote, options } = await setup(t, { existing: true });
  const data = structuredClone(sample.data);
  data.value = data.points[1].value = 23.5;
  await writeFile(new URL(env.RELEASE_PATH, root), JSON.stringify(data));
  await assert.rejects(
    publishFeed(options),
    /existing reporting month.*staff correction/,
  );
  assert.equal(writes(remote).length, 0);
});
test("a prior schema's extra field does not block a valid new reporting month", async (t) => {
  const previousFeed = structuredClone(sample);
  previousFeed.data.retiredField = "An old schema allowed this.";
  const { root, remote, options } = await setup(t, {
    existing: true,
    previousFeed,
  });
  await writeFile(new URL(env.RELEASE_PATH, root), JSON.stringify(nextMonth()));
  await publishFeed(options);
  assert.equal(JSON.parse(remote.content()).data.retiredField, undefined);
  assert.equal(JSON.parse(remote.content()).data.period.start, "2026-10-01");
});
test("429 reports the host delay without retrying or creating another commit", async (t) => {
  const { remote, options } = await setup(t, { statuses: [429, 202] });
  const waits = [];
  await assert.rejects(
    publishFeed({ ...options, wait: async (ms) => waits.push(ms) }),
    /429.*3600 seconds/,
  );
  assert.deepEqual(waits, []);
  assert.equal(
    remote.calls.filter((call) => call.url.href === HOST_NUDGE_URL).length,
    1,
  );
});
test("wrong nudge URL or audience is refused before any network request", async (t) => {
  const { remote, options } = await setup(t);
  for (const changes of [
    { NUDGE_URL: "https://example.org/collect" },
    { NUDGE_URL: "https://api.njpbs.org/cmsPluginNudge" },
    { NUDGE_URL: "https://dev-cms-api.njpbs.org/cmsPluginNudge" },
    { NUDGE_URL: HOST_NUDGE_URL + "?redirect=elsewhere" },
    { NUDGE_AUDIENCE: "another-audience" },
  ])
    await assert.rejects(
      publishFeed({ ...options, env: { ...env, ...changes } }),
      /exact Boardwalk/,
    );
  assert.equal(remote.calls.length, 0);
});
test("the optional feed destination matches the corrected pinned host guide", async () => {
  assert.equal(HOST_NUDGE_URL, "https://cms-api.njpbs.org/cmsPluginNudge");
  const guide = await readFile(
    new URL("vendor/boardwalk/author-guide.md", ROOT),
    "utf8",
  );
  assert(guide.includes("`https://cms-api.njpbs.org/cmsPluginNudge`"));
});
test("published blob formatting is pinned independently", async (t) => {
  const { remote, options } = await setup(t);
  await publishFeed(options);
  assert.equal(
    createHash("sha256").update(remote.content()).digest("hex"),
    "edde5ee2c926c431a0f1ba19f0b181b0ed27060cabbc0d41e4a77e0cef4f6a51",
  );
  assert.ok(
    remote.content().endsWith("\n") && !remote.content().endsWith("\n\n"),
  );
});
for (const phase of [
  "github",
  "identity",
  "nudge",
  "github-json",
  "identity-json",
])
  test(`credentials do not appear in ${phase} failures`, async (t) => {
    const { remote, options } = await setup(t);
    const secrets = [
      env.GH_TOKEN,
      env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,
      "example-short-lived-oidc-token",
    ];
    const fail = secrets.join(" ");
    const fetchImpl = async (url, config) => {
      const host = new URL(url).hostname;
      if (
        (phase === "github" && host === "api.github.com") ||
        (phase === "identity" && host === "identity.example.org") ||
        (phase === "nudge" && url === HOST_NUDGE_URL)
      )
        throw new Error(fail);
      if (
        (phase === "github-json" && host === "api.github.com") ||
        (phase === "identity-json" && host === "identity.example.org")
      )
        return new Response(fail, { status: 200 });
      return remote.fetchImpl(url, config);
    };
    await assert.rejects(publishFeed({ ...options, fetchImpl }), (error) => {
      assert.ok(secrets.every((secret) => !error.message.includes(secret)));
      return /failed|unreadable|could not be delivered/.test(error.message);
    });
  });
test("previous-feed metadata stays bounded and bound to this connection", () => {
  const earlier = structuredClone(sample);
  earlier.data.extra = true;
  assert.equal(
    readPreviousFeed(Buffer.from(JSON.stringify(earlier))).data.extra,
    true,
  );
  earlier.plugin = "other-plugin";
  assert.throws(
    () => readPreviousFeed(Buffer.from(JSON.stringify(earlier))),
    /expected identity/,
  );
  assert.throws(() => readPreviousFeed(new Uint8Array([0xff])), /UTF-8/);
  assert.throws(
    () => readPreviousFeed(new Uint8Array(200 * 1024 + 1)),
    /200 KiB/,
  );
});
