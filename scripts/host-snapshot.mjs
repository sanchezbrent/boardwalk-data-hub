import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../", import.meta.url);
const REPOSITORY = "https://github.com/CenterCoopMedia/njpbs";
// Review this code pin together with snapshot.json; file contents never select
// a revision for an outbound request.
const PINNED_COMMIT = "213d18d7bf52438415282ce8b902687036c26b7c";
const SOURCES = {
  "plugins.ts": {
    source: "packages/content-core/src/plugins.ts",
    sha256: "c74e5842d6bb2701c7725cc24df0dec0d1d02a2a0a35a45863d08f8f8b94b81e",
  },
  "datasets.ts": {
    source: "packages/content-core/src/datasets.ts",
    sha256: "9e0175aabfb10b18a3db1743b629b2cd9401cd6300429987c94af08b00534cae",
  },
  "data-hub-electricity.ts": {
    source: "packages/content-core/src/data-hub-electricity.ts",
    sha256: "3a57eb5c7db5be8ff39d8c82c8a0c70264ad7cd7a49a634f35b34bf81ab2017a",
  },
  "dataset-downloads.ts": {
    source: "packages/content-core/src/dataset-downloads.ts",
    sha256: "6bf647f105ea32fd2e786b68a8bb3831a5e7cf5e9fa69a2d8e24390393835689",
  },
  "public-pages.ts": {
    source: "packages/content-core/src/public-pages.ts",
    sha256: "63930cf0beda5aacc590a95c575d0b1b85228aff6d74735eb008face1122ed4d",
  },
  "dataset-id.ts": {
    source: "packages/content-core/src/dataset-id.ts",
    sha256: "04a17bec8ee19fa4fe70a5b791c04b74b1e3928a07e2e68dac7b2c6bd834093b",
  },
  "data-hub-schedule.ts": {
    source: "packages/content-core/src/data-hub-schedule.ts",
    sha256: "216cb859cc59f4572a30e3d16fe884ce7b72e0e8d3bf4afc3bc71c0af9613011",
  },
  LICENSE: {
    source: "LICENSE",
    sha256: "c51fd271c35d4a87a79b8c20a7044fa8876f848f1cf733db818e18616f69fc37",
  },
  "author-guide.md": {
    source: "docs/plugins/author-guide.md",
    sha256: "e393db1f8501bdb3f49c007a8e82f99ae50a0097d0031e77cea19f875635582e",
  },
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
      "The host snapshot needs its canonical repository, exact commit and all reviewed sources.",
    );
  const seen = new Set();
  for (const file of snapshot.files) {
    const expected = SOURCES[file.file];
    if (
      !expected ||
      expected.source !== file.source ||
      expected.sha256 !== file.sha256 ||
      seen.has(file.file) ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error("Unexpected host snapshot source.");
    seen.add(file.file);
    const bytes = await readFile(
      new URL(`vendor/boardwalk/${file.file}`, root),
    );
    if (digest(bytes) !== expected.sha256)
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
  for (const [file, { source, sha256: expected }] of Object.entries(SOURCES)) {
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
