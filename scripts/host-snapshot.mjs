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
  "data-hub-releases.ts": {
    source: "packages/content-core/src/data-hub-releases.ts",
    sha256: "e7f81e81c1d6f8594ed5acd0a1bbcc4f4ba961b74ae3662c35ec5f3a2a0a233b",
  },
  "data-hub-absence.ts": {
    source: "packages/content-core/src/data-hub-absence.ts",
    sha256: "b6ebe8b2806ac7505a66f37e708b999e55adfa2a8b0eb162a27537ca504ce5b6",
  },
  "data-hub-budget.ts": {
    source: "packages/content-core/src/data-hub-budget.ts",
    sha256: "63b119347d39f037efbeefcb171265b5052b6a0d4e97f69188ac0e8f1983aaf6",
  },
  "data-hub-electricity.ts": {
    source: "packages/content-core/src/data-hub-electricity.ts",
    sha256: "3a57eb5c7db5be8ff39d8c82c8a0c70264ad7cd7a49a634f35b34bf81ab2017a",
  },
  "data-hub-familycare.ts": {
    source: "packages/content-core/src/data-hub-familycare.ts",
    sha256: "5bbbafa7fc60cb4d252c1362241db7d5996a5ae9ef6014b751aa214bbd5865b8",
  },
  "data-hub-graduation.ts": {
    source: "packages/content-core/src/data-hub-graduation.ts",
    sha256: "61951e6cc378bb2f803d19fd3d4dc6e4a98f39ae55e24b57153932399b9d1aea",
  },
  "data-hub-income.ts": {
    source: "packages/content-core/src/data-hub-income.ts",
    sha256: "349645e588d61800e4b7c3d759acf5a7079789d4a641121fc22bb379be85f03d",
  },
  "data-hub-inflation.ts": {
    source: "packages/content-core/src/data-hub-inflation.ts",
    sha256: "36629649a621a68b849f6eead1776d11bf0abc0d20de8d54ff51665b67d14498",
  },
  "data-hub-jobs.ts": {
    source: "packages/content-core/src/data-hub-jobs.ts",
    sha256: "0bf5a361c580bfa095ea4731be50e3ae44463e2127af9e592e1b5519cb7f2eda",
  },
  "data-hub-permits.ts": {
    source: "packages/content-core/src/data-hub-permits.ts",
    sha256: "6c967407c167882d106cb85305a93a974a836d6aa547b127d08b1b852c5707e8",
  },
  "data-hub-precipitation.ts": {
    source: "packages/content-core/src/data-hub-precipitation.ts",
    sha256: "9006f7078983e0eddb5f2a694a8ac85c3c55a6cc8c6642474c0af1f7a76c7821",
  },
  "data-hub-property-tax.ts": {
    source: "packages/content-core/src/data-hub-property-tax.ts",
    sha256: "0653b294afd165dec0b82f4ee5069a7f8844b7ffd657fda51fcecbb61b2fa99c",
  },
  "data-hub-rent.ts": {
    source: "packages/content-core/src/data-hub-rent.ts",
    sha256: "b45faf5808db0276c19482c246e6938e98fa8a38e01dc579de4eeb1ede3953d1",
  },
  "data-hub-snap.ts": {
    source: "packages/content-core/src/data-hub-snap.ts",
    sha256: "1cd6dec64a5963994f76727c0b651a160efb5f5bb60bd3cd6c011ac3a45b754e",
  },
  "data-hub-temperature.ts": {
    source: "packages/content-core/src/data-hub-temperature.ts",
    sha256: "b29937efecb1d1ecece10d4931066dde5e38c126b0214d9c821d264b00763313",
  },
  "data-hub-unemployment.ts": {
    source: "packages/content-core/src/data-hub-unemployment.ts",
    sha256: "cb2671d960ca4af61c625d6f8e0a80925d705286733120104b259b8cd08ce37e",
  },
  "data-hub-uninsured.ts": {
    source: "packages/content-core/src/data-hub-uninsured.ts",
    sha256: "14aa659403bb0b4a9146c23a3a8445dc3aafbd8425c222b320f19907b45744a3",
  },
  "data-hub-voters.ts": {
    source: "packages/content-core/src/data-hub-voters.ts",
    sha256: "80008ff6b92d545826d53881fb8ad84c4b8993b3b5706a0057de61effede702e",
  },
  "data-hub-wage.ts": {
    source: "packages/content-core/src/data-hub-wage.ts",
    sha256: "9835cf0e2de13824c5cbdd9797b30f82070b35a96afb20703f96e2e7ee45f41a",
  },
  "data-hub-text-embed.ts": {
    source: "packages/content-core/src/data-hub-text-embed.ts",
    sha256: "f67fa4f6672ff7614409d7da8f78a44ecf6df69c199fade973918b7623c50324",
  },
  "public-pages.ts": {
    source: "packages/content-core/src/public-pages.ts",
    sha256: "63930cf0beda5aacc590a95c575d0b1b85228aff6d74735eb008face1122ed4d",
  },
  "dataset-downloads.ts": {
    source: "packages/content-core/src/dataset-downloads.ts",
    sha256: "6bf647f105ea32fd2e786b68a8bb3831a5e7cf5e9fa69a2d8e24390393835689",
  },
  "data-hub-months.ts": {
    source: "packages/content-core/src/data-hub-months.ts",
    sha256: "08d771160bc12a675071d100d07c0da1e719f8da5ceefad691d19d49b7e88827",
  },
  "data-hub-census.ts": {
    source: "packages/content-core/src/data-hub-census.ts",
    sha256: "e599a816f8312e1d1b7739f61fe137877ccf5f68bec2dad588490eea756601d8",
  },
  "data-hub-normals.ts": {
    source: "packages/content-core/src/data-hub-normals.ts",
    sha256: "ed40abdea40bb83e478a69a33c0637ddf53bebb43f314687ea5e22073956892f",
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
