import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const ROOT = new URL("../", import.meta.url);
const REPOSITORY = "https://github.com/CenterCoopMedia/njpbs";
// Review this code pin together with snapshot.json; file contents never select
// a revision for an outbound request.
const PINNED_COMMIT = "4b07bcfd8ee9703104360450bbe8acb781c8076e";
const SOURCES = {
  "plugins.ts": {
    source: "packages/content-core/src/plugins.ts",
    sha256: "c74e5842d6bb2701c7725cc24df0dec0d1d02a2a0a35a45863d08f8f8b94b81e",
  },
  "datasets.ts": {
    source: "packages/content-core/src/datasets.ts",
    sha256: "4e2a583cedd99c080747541da6bcc31dd930322951f641ba945851b08ae9cd84",
  },
  "data-hub-electricity.ts": {
    source: "packages/content-core/src/data-hub-electricity.ts",
    sha256: "58bcb712449de83bea7c73b44964c89770c83d90c9e8606dd5c4ddeb897712ad",
  },
  "dataset-downloads.ts": {
    source: "packages/content-core/src/dataset-downloads.ts",
    sha256: "43828da8b72ccb2c19a47652d56ed733397d0b8da5ef7804d57d638924443b4d",
  },
  "public-pages.ts": {
    source: "packages/content-core/src/public-pages.ts",
    sha256: "63930cf0beda5aacc590a95c575d0b1b85228aff6d74735eb008face1122ed4d",
  },
  LICENSE: {
    source: "LICENSE",
    sha256: "c51fd271c35d4a87a79b8c20a7044fa8876f848f1cf733db818e18616f69fc37",
  },
  "author-guide.md": {
    source: "docs/plugins/author-guide.md",
    sha256: "7a1434e158642a3a3caca0201e172d585400a57f41cd1b970c04c050028328e4",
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
