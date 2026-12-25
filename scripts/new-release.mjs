import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ROOT, createFeed, loadContract } from "./plugin-data.mjs";

const YEAR_TO_DATE = ["housing-permits", "precipitation"];
const monthName = (date) =>
  new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
/** Moves a date by whole months. The last day of a month stays the last day. */
function shift(date, months) {
  const [year, month, day] = date.split("-").map(Number);
  const end = (m) => new Date(Date.UTC(year, m, 0)).getUTCDate();
  const next = day === end(month) ? end(month + months) : day;
  const moved = new Date(Date.UTC(year, month - 1 + months, next));
  return moved.toISOString().slice(0, 10);
}

/** The release after `data`. What a person must fill in is null, which the checks refuse. */
export function nextRelease(key, data, schema) {
  const toDate = YEAR_TO_DATE.includes(key);
  const { start, end } = data.period;
  const months = !toDate && start.slice(0, 7) !== end.slice(0, 7) ? 12 : 1;
  const words = (text) =>
    months === 12
      ? text.replace(/\b(20\d\d)(?:–(\d\d))?\b/g, (_all, year, short) =>
          short ? `${+year + 1}–${+short + 1}` : `${+year + 1}`,
        )
      : text.replace(/\b[A-Z][a-z]+ 20\d\d\b/g, (month) =>
          monthName(
            shift(new Date(`${month} 1 UTC`).toISOString().slice(0, 10), 1),
          ),
        );
  // Moves every date and month name, and empties every number.
  const move = (part) =>
    JSON.parse(JSON.stringify(part), (name, item) => {
      if (name === "value" || name === "marginOfError") return null;
      if (typeof item !== "string") return item;
      return /^\d{4}-\d\d-\d\d$/.test(item) ? shift(item, months) : words(item);
    });
  const { minItems, maxItems } = schema.properties.points;
  const next = {
    ...data,
    ...move({ value: 0, period: data.period }),
    ...("marginOfError" in data ? { marginOfError: null } : {}),
    // A fixed number of points moves forward. A longer series gets one more.
    points:
      minItems === maxItems
        ? move(data.points)
        : [
            ...data.points,
            { period: shift(data.points.at(-1).period, months), value: null },
          ],
    comparators: data.comparators.map((row) => ({
      ...move(row),
      source: row.source,
    })),
    ...{ chartText: null, releasedOn: null, verifiedOn: null },
  };
  if (toDate) {
    const last = next.period.end;
    next.period.start = `${last.slice(0, 4)}-01-01`;
    next.period.label = `${last.slice(5, 7) === "01" ? "" : "January to "}${monthName(last)}`;
  }
  if (data.breakdowns)
    next.breakdowns = data.breakdowns.map((list) =>
      list.title.endsWith(" normal") ? list : move(list),
    );
  delete next.nextReleaseOn;
  return next;
}

/** Writes the next release file of a dataset, and returns its period. */
export async function newRelease(key, root = ROOT) {
  const contract = await loadContract(root, key);
  if (key === "voter-registration")
    throw new Error(
      "This figure compares three county reports with their own dates. Change the last release by hand.",
    );
  const file = new URL(`releases/${key}.json`, root);
  const read = async (url) => JSON.parse(await readFile(url));
  const data = await read(file).catch(async (error) => {
    if (error.code !== "ENOENT") throw error;
    return (await read(new URL(`samples/${key}.json`, root))).data;
  });
  // An unfinished file must not be replaced by the file after it.
  try {
    createFeed(data, new Date().toISOString(), contract);
  } catch (error) {
    throw new Error(
      `releases/${key}.json is not finished. Fix it first: ${error.message}`,
    );
  }
  const next = nextRelease(key, data, contract.schema);
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
  return next.period.label;
}

async function main(key) {
  const period = await newRelease(key);
  process.stdout.write(
    `releases/${key}.json is ready for ${period}. Fill in each null from the source. Then read methodNote, source and the older points again, because the source can change them.\n`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main(process.argv[2]).catch((error) => {
    process.stderr.write(`No new release: ${error.message}\n`);
    process.exitCode = 1;
  });
}
