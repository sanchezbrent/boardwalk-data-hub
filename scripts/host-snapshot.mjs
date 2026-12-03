import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../", import.meta.url);
const REPOSITORY = "https://github.com/CenterCoopMedia/njpbs";
// Review this code pin together with snapshot.json; file contents never select
// a revision for an outbound request.
const PINNED_COMMIT = "4632a3a5fd6129ba284b7c26498e20db0666f1a9";
const SOURCES = {
  "plugins.ts": "packages/content-core/src/plugins.ts",
  "datasets.ts": "packages/content-core/src/datasets.ts",
  "data-hub-electricity.ts":
    "packages/content-core/src/data-hub-electricity.ts",
  LICENSE: "LICENSE",
  "author-guide.md": "docs/plugins/author-guide.md",
};
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function checkHostSnapshot(root = ROOT) {
  const snapshot = JSON.parse(
    await readFile(new URL("vendor/boardwalk/snapshot.json", root), "utf8"),
  );
  if (
    snapshot.repository !== REPOSITORY ||
    snapshot.commit !== PINNED_COMMIT ||
    !Array.isArray(snapshot.files) ||
    snapshot.files.length !== Object.keys(SOURCES).length
  )
    throw new Error(
      "The host snapshot needs its canonical repository, exact commit and all five sources.",
    );
  const seen = new Set();
  for (const file of snapshot.files) {
    if (
      SOURCES[file.file] !== file.source ||
      seen.has(file.file) ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error("Unexpected host snapshot source.");
    seen.add(file.file);
    const bytes = await readFile(
      new URL(`vendor/boardwalk/${file.file}`, root),
    );
    if (digest(bytes) !== file.sha256)
      throw new Error(`Host snapshot changed: ${file.file}`);
  }
  return snapshot;
}

/** Network checks are separate from the offline build; drift never updates the pin automatically. */
export async function checkHostDrift({
  root = ROOT,
  fetchImpl = fetch,
  token,
} = {}) {
  const snapshot = await checkHostSnapshot(root);
  async function get(url, headers = {}) {
    let response;
    try {
      response = await fetchImpl(url, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("The upstream contract could not be read.");
    }
    if (!response.ok)
      throw new Error(
        `The upstream contract read failed (${response.status}).`,
      );
    return response;
  }
  const response = await get(
    "https://api.github.com/repos/CenterCoopMedia/njpbs/commits/main",
    token ? { Authorization: `Bearer ${token}` } : {},
  );
  const latest = await response.json();
  if (!/^[a-f0-9]{40}$/.test(latest.sha))
    throw new Error("Upstream returned no exact main commit.");
  const differences = [];
  for (const [file, source] of Object.entries(SOURCES)) {
    const expected = snapshot.files.find((entry) => entry.file === file).sha256;
    const read = async (commit) => {
      const upstream = await get(
        `https://raw.githubusercontent.com/CenterCoopMedia/njpbs/${commit}/${source}`,
      );
      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength > 1024 * 1024)
        throw new Error("An upstream contract file exceeds 1 MiB.");
      return digest(new Uint8Array(bytes));
    };
    if ((await read(PINNED_COMMIT)) !== expected)
      throw new Error(`Pinned upstream source differs: ${file}`);
    if ((await read(latest.sha)) !== expected) differences.push(file);
  }
  return { pinned: snapshot.commit, latest: latest.sha, differences };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const result = await checkHostDrift({ token: process.env.GITHUB_TOKEN });
    process.stdout.write(
      `Verified pinned sources at ${result.pinned}; checked main at ${result.latest}.\n`,
    );
    if (result.differences.length) {
      process.stderr.write(
        `Host contract changed: ${result.differences.join(", ")}. Review and update the snapshot deliberately.\n`,
      );
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
