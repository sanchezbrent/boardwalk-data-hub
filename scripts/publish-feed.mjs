import { pathToFileURL, fileURLToPath } from "node:url";
import {
  ROOT,
  PLUGIN_ID,
  loadContract,
  readRelease,
  createFeed,
  releaseKey,
} from "./plugin-data.mjs";
import { validatePluginNudge } from "../vendor/boardwalk/plugins.ts";
import {
  HOST_NUDGE_URL,
  HOST_NUDGE_AUDIENCE,
  readPreviousFeed,
  responseJson,
  rateLimitMessage,
} from "./feed-protocol.mjs";

const BRANCH = "boardwalk-data";
const sha = (value) =>
  typeof value === "string" && /^[a-f0-9]{40}$/.test(value);
const stable = (value) => JSON.stringify(sort(value));
function sort(value) {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sort(value[key])]),
    );
  return value;
}

export async function publishFeed({
  root = ROOT,
  env = process.env,
  fetchImpl = fetch,
  now = () => new Date().toISOString(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (env.DATA_HUB_PUBLISH_ENABLED !== "true")
    throw new Error(
      "Data publication is disabled. Complete the host rollout before enabling it.",
    );
  const repository = env.GITHUB_REPOSITORY;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? ""))
    throw new Error("The workflow needs its GitHub repository identity.");
  if (
    !env.DEFAULT_BRANCH ||
    env.GITHUB_REF !== `refs/heads/${env.DEFAULT_BRANCH}`
  )
    throw new Error("Publish only from the repository's default branch.");
  if (!sha(env.GITHUB_SHA))
    throw new Error("The workflow needs its exact source commit.");
  if (!env.GH_TOKEN || !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN)
    throw new Error(
      "Run publication in GitHub Actions with its job credentials.",
    );
  if (
    env.NUDGE_URL !== HOST_NUDGE_URL ||
    env.NUDGE_AUDIENCE !== HOST_NUDGE_AUDIENCE
  )
    throw new Error(
      "Configure the exact Boardwalk nudge URL and audience from the host guide.",
    );
  const nudgeUrl = new URL(HOST_NUDGE_URL);
  const oidcUrl = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  for (const url of [nudgeUrl, oidcUrl]) {
    if (url.protocol !== "https:" || url.username || url.password || url.hash)
      throw new Error(
        "Workflow endpoints must be credential-free HTTPS addresses.",
      );
  }
  oidcUrl.searchParams.set("audience", HOST_NUDGE_AUDIENCE);
  const release = await readRelease(fileURLToPath(root), env.RELEASE_PATH);
  const contract = await loadContract(root, releaseKey(env.RELEASE_PATH));
  // Invalid local input cannot create a public commit or request an identity token.
  let feed = createFeed(release, now(), contract);
  const prefix = `https://api.github.com/repos/${repository}`;
  async function api(
    path,
    { method = "GET", body, allowMissing = false } = {},
  ) {
    let response;
    try {
      response = await fetchImpl(`${prefix}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${env.GH_TOKEN}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "Content-Type": "application/json",
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error(
        "GitHub request failed. The branch update was not retried.",
      );
    }
    if (allowMissing && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `GitHub ${method} failed (${response.status}). No branch update was retried.`,
      );
    return responseJson(response, "GitHub");
  }

  const source = await api(
    `/git/ref/heads/${encodeURIComponent(env.DEFAULT_BRANCH)}`,
  );
  if (source.object?.sha !== env.GITHUB_SHA)
    throw new Error(
      "The source branch changed. Start a new run on its latest commit.",
    );
  const head = await api(`/git/ref/heads/${BRANCH}`, { allowMissing: true });
  let commit = head?.object?.sha;
  let baseTree;
  let unchanged = false;
  if (head) {
    if (!sha(commit))
      throw new Error("GitHub returned an invalid data-branch commit.");
    const previous = await api(`/git/commits/${commit}`);
    baseTree = previous.tree.sha;
    const tree = await api(`/git/trees/${baseTree}?recursive=1`);
    const paths = new Set(contract.manifest.datasets.map((item) => item.feed));
    if (tree.truncated || !Array.isArray(tree.tree))
      throw new Error("The data branch tree is incomplete.");
    for (const item of tree.tree) {
      const directory =
        item.type === "tree" &&
        [...paths].some((path) => path.startsWith(`${item.path}/`));
      if (
        !directory &&
        !(
          item.type === "blob" &&
          item.mode === "100644" &&
          paths.has(item.path)
        )
      )
        throw new Error(
          "The data branch must contain only manifest feed files.",
        );
    }
    const file = tree.tree.find(
      (item) => item.path === contract.dataset.feed && item.type === "blob",
    );
    if (file) {
      const blob = await api(`/git/blobs/${file.sha}`);
      if (blob.encoding !== "base64")
        throw new Error("GitHub returned an unsupported feed encoding.");
      const previousFeed = readPreviousFeed(
        Buffer.from(blob.content, "base64"),
        contract.dataset.key,
      );
      unchanged = stable(previousFeed.data) === stable(feed.data);
      // Some periods always start on January 1, so the end shows which one is newer.
      if (feed.data.period.end < previousFeed.data.period.end)
        throw new Error(
          "An earlier reporting period needs the staff correction path.",
        );
      if (!unchanged)
        if (feed.data.period.end === previousFeed.data.period.end)
          throw new Error(
            "A changed value or note for an existing reporting month needs the staff correction path.",
          );
      if (!unchanged)
        feed = createFeed(
          release,
          feed.generatedAt,
          contract,
          previousFeed.generatedAt,
        );
    }
  }

  if (!unchanged) {
    const blob = await api("/git/blobs", {
      method: "POST",
      body: {
        content: `${JSON.stringify(feed, null, 2)}\n`,
        encoding: "utf-8",
      },
    });
    const tree = await api("/git/trees", {
      method: "POST",
      body: {
        ...(baseTree ? { base_tree: baseTree } : {}),
        tree: [
          {
            path: contract.dataset.feed,
            mode: "100644",
            type: "blob",
            sha: blob.sha,
          },
        ],
      },
    });
    const next = await api("/git/commits", {
      method: "POST",
      body: {
        message: `Update public ${contract.dataset.key} feed`,
        tree: tree.sha,
        parents: commit ? [commit] : [],
      },
    });
    if (!sha(next.sha))
      throw new Error("GitHub returned an invalid feed commit.");
    if (commit) {
      await api(`/git/refs/heads/${BRANCH}`, {
        method: "PATCH",
        body: { sha: next.sha, force: false },
      });
    } else {
      await api("/git/refs", {
        method: "POST",
        body: { ref: `refs/heads/${BRANCH}`, sha: next.sha },
      });
    }
    commit = next.sha;
  }

  const body = {
    plugin: PLUGIN_ID,
    dataset: contract.dataset.key,
    commit,
  };
  validatePluginNudge(body);
  let identity;
  try {
    identity = await fetchImpl(oidcUrl.href, {
      headers: {
        Authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}`,
      },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error(
      "GitHub identity request failed. The feed commit is retained.",
    );
  }
  if (!identity.ok)
    throw new Error(
      `GitHub identity request failed (${identity.status}). The feed commit is retained.`,
    );
  const { value: token } = await responseJson(identity, "GitHub identity");
  if (typeof token !== "string" || !token)
    throw new Error("GitHub did not return an identity token.");

  for (let attempt = 0; attempt < 4; attempt++) {
    let response;
    try {
      response = await fetchImpl(nudgeUrl.href, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      if (attempt === 3)
        throw new Error(
          "The Boardwalk nudge could not be delivered. Retry this workflow; the feed commit is retained.",
        );
    }
    if (response?.status === 202) return { commit, unchanged, accepted: true };
    if (response?.status === 429) throw new Error(rateLimitMessage(response));
    const retry = !response || response.status >= 500;
    if (!retry || attempt === 3)
      throw new Error(
        `Boardwalk nudge refused (${response.status}). The feed commit is retained; no publication success is claimed.`,
      );
    await wait(500 * 2 ** attempt);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const result = await publishFeed();
    process.stdout.write(
      `Feed ${result.commit}: nudge accepted. Check Boardwalk's refresh receipt and public page for publication.\n`,
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
