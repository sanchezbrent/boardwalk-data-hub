import { readFile, realpath } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, relative, isAbsolute } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  readPluginManifest,
  readPluginFeed,
} from "../vendor/boardwalk/plugins.ts";
import {
  isHubElectricity,
  hubElectricityProblem,
} from "../vendor/boardwalk/data-hub-electricity.ts";

export const ROOT = new URL("../", import.meta.url);
export const PLUGIN_ID = "data-hub";
export const DATASET_KEY = "electricity-price";

export async function checkHostSnapshot(root = ROOT) {
  const snapshot = JSON.parse(
    await readFile(new URL("vendor/boardwalk/snapshot.json", root), "utf8"),
  );
  if (!/^[a-f0-9]{40}$/.test(snapshot.commit))
    throw new Error("The host snapshot needs an exact source commit.");
  for (const file of snapshot.files) {
    const bytes = await readFile(
      new URL(`vendor/boardwalk/${file.file}`, root),
    );
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256)
      throw new Error(`Host snapshot changed: ${file.file}`);
  }
  return snapshot;
}

export async function loadContract(root = ROOT) {
  await checkHostSnapshot(root);
  const manifest = readPluginManifest(
    await readFile(new URL("boardwalk-plugin.json", root)),
  );
  if (manifest.id !== PLUGIN_ID)
    throw new Error("This repository's permanent plugin id is data-hub.");
  const dataset = manifest.datasets.find((item) => item.key === DATASET_KEY);
  if (!dataset || dataset.kind !== "dataset-release")
    throw new Error(
      "The electricity dataset must use Boardwalk's dataset-release kind.",
    );
  const schema = JSON.parse(
    await readFile(new URL(dataset.schema, root), "utf8"),
  );
  // No plugin schema may make the build or validator fetch another document.
  walk(schema, (value, key) => {
    if (key === "$ref" && (typeof value !== "string" || !value.startsWith("#")))
      throw new Error("Schema references must stay inside the schema file.");
  });
  const ajv = new Ajv2020({
    strict: true,
    allErrors: true,
    validateFormats: true,
  });
  addFormats(ajv);
  return { manifest, dataset, schema, validate: ajv.compile(schema) };
}

function walk(value, visit, key = "") {
  visit(value, key);
  if (value && typeof value === "object")
    for (const [childKey, child] of Object.entries(value))
      walk(child, visit, childKey);
}

export function validateFeed(raw, contract, lastGeneratedAt) {
  const feed = readPluginFeed(raw, contract.manifest, lastGeneratedAt);
  if (!contract.validate(feed.data)) {
    const error = contract.validate.errors[0];
    throw new Error(
      `Electricity schema: ${error.instancePath || "/"} ${error.message}`,
    );
  }
  if (!isHubElectricity(feed.data))
    throw new Error(
      "The feed must identify the New Jersey residential electricity series.",
    );
  const problem = hubElectricityProblem(feed.data);
  if (problem) throw new Error(problem);
  walk(feed.data, (value) => {
    if (typeof value === "string" && /<\/?[a-z][^>]*>/i.test(value))
      throw new Error("Feed text must contain no HTML or scripts.");
  });
  return feed;
}

export function createFeed(data, generatedAt, contract, lastGeneratedAt) {
  return validateFeed(
    JSON.stringify({
      feedVersion: 1,
      plugin: contract.manifest.id,
      dataset: contract.dataset.key,
      generatedAt,
      data,
    }),
    contract,
    lastGeneratedAt,
  );
}

/** Only explicitly supplied release files can enter the publishing workflow. */
export async function readRelease(rootPath, input) {
  if (
    typeof input !== "string" ||
    !/^releases\/[a-zA-Z0-9_-]+\.json$/.test(input)
  )
    throw new Error("Choose a JSON release file directly inside releases/.");
  const repository = await realpath(rootPath);
  const releases = await realpath(resolve(rootPath, "releases"));
  const releaseDirectory = relative(repository, releases);
  if (releaseDirectory.startsWith("..") || isAbsolute(releaseDirectory))
    throw new Error("The releases directory must stay inside the repository.");
  const file = await realpath(resolve(rootPath, input));
  const location = relative(releases, file);
  if (location.startsWith("..") || isAbsolute(location))
    throw new Error("Release files must stay inside releases/.");
  const bytes = await readFile(file);
  if (bytes.length > 200 * 1024)
    throw new Error("The release exceeds 200 KiB.");
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
