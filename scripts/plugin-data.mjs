import { readFile, realpath } from "node:fs/promises";
import { checkHostSnapshot } from "./host-snapshot.mjs";
export { checkHostSnapshot } from "./host-snapshot.mjs";
import { resolve, relative, isAbsolute } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import {
  readPluginManifest,
  readPluginFeed,
} from "../vendor/boardwalk/plugins.ts";
import {
  hubReleaseFigure,
  hubReleaseName,
  hubReleaseProblem,
} from "../vendor/boardwalk/data-hub-releases.ts";

export const ROOT = new URL("../", import.meta.url);
export const PLUGIN_ID = "data-hub";

// The Data Hub figure that each dataset feeds, and its name in error messages.
// Boardwalk gives no error when it does not recognize a release as a figure.
const FIGURES = {
  "electricity-price": { id: "electricity", name: "Electricity" },
  "minimum-wage": { id: "minimumwage", name: "Minimum wage" },
  "unemployment-rate": { id: "unemployment", name: "Unemployment" },
  "jobs-by-industry": { id: "industryjobs", name: "Jobs" },
  "metro-inflation": { id: "inflationmetro", name: "Inflation" },
  "snap-participation": { id: "snap", name: "SNAP" },
  "familycare-enrollment": { id: "familycare", name: "FamilyCare" },
  "housing-permits": { id: "housingpermits", name: "Housing permits" },
  precipitation: { id: "precipitation", name: "Precipitation" },
  temperature: { id: "temperature", name: "Temperature" },
  "property-tax-bill": { id: "propertytax", name: "Property tax" },
  "graduation-rate": { id: "graduation", name: "Graduation" },
  "chronic-absence": { id: "schoolabsence", name: "Chronic absence" },
  "state-budget": { id: "statebudget", name: "State budget" },
  "voter-registration": { id: "voterregistration", name: "Voter registration" },
  "household-income": { id: "medianincome", name: "Household income" },
  "median-rent": { id: "medianrent", name: "Median rent" },
  "uninsured-rate": { id: "uninsured", name: "Uninsured rate" },
};

export async function loadContract(root = ROOT, key = "electricity-price") {
  await checkHostSnapshot(root);
  const manifest = readPluginManifest(
    await readFile(new URL("boardwalk-plugin.json", root)),
  );
  if (manifest.id !== PLUGIN_ID)
    throw new Error("This repository's permanent plugin id is data-hub.");
  const dataset = manifest.datasets.find((item) => item.key === key);
  if (!dataset)
    throw new Error(`The manifest has no dataset with the key ${key}.`);
  if (dataset.kind !== "dataset-release")
    throw new Error(
      `The ${key} dataset must use Boardwalk's dataset-release kind.`,
    );
  const figure = Object.hasOwn(FIGURES, key) ? FIGURES[key] : null;
  if (!figure)
    throw new Error(`Name the Data Hub figure that the ${key} dataset feeds.`);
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
  return { manifest, dataset, figure, schema, validate: ajv.compile(schema) };
}

function walk(value, visit, key = "") {
  visit(value, key);
  if (value && typeof value === "object")
    for (const [childKey, child] of Object.entries(value))
      walk(child, visit, childKey);
}

/** Loads every dataset in the manifest. */
export async function loadContracts(root = ROOT) {
  const { manifest } = await loadContract(root);
  return Promise.all(
    manifest.datasets.map(({ key }) => loadContract(root, key)),
  );
}

export function validateFeed(raw, contract, lastGeneratedAt) {
  const { dataset, figure } = contract;
  const feed = readPluginFeed(raw, contract.manifest, lastGeneratedAt);
  if (feed.dataset !== dataset.key)
    throw new Error(`The feed must be for the ${dataset.key} dataset.`);
  feed.data.reuse.note = feed.data.reuse.note.normalize("NFC");
  if (!contract.validate(feed.data)) {
    const error = contract.validate.errors[0];
    throw new Error(
      `${figure.name} schema: ${error.instancePath || "/"} ${error.message}`,
    );
  }
  if (hubReleaseFigure(feed.data) !== figure.id)
    throw new Error(
      `Boardwalk does not recognize this release as the ${hubReleaseName(figure.id)}. Check source.seriesId, unit and geography.`,
    );
  const problem = hubReleaseProblem(feed.data);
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

/** The dataset that a release file belongs to: releases/<dataset key>.json. */
export const releaseKey = (input) =>
  input.replace(/^releases\//, "").replace(/\.json$/, "");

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
