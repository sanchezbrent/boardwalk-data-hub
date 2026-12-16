/** Manual entry for an existing approved electricity figure. The host validates saves. */
export const DATASET = "electricity-price";
export const SOURCE =
  "https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_5_6_a";
type Period = { start: string; end: string; label: string };
type Source = {
  publisher: string;
  title: string;
  url: string;
  seriesId: string;
};
type Comparator = {
  label: string;
  unit: "cents_kwh";
  value: number;
  period: Period;
  geography: { level: "nation"; code: "US"; label: "United States" };
  adjustment: "not_applicable";
  source: Source;
  comparisonNote: string;
};
export interface Electricity {
  label: string;
  unit: "cents_kwh";
  value: number;
  period: Period;
  geography: { level: "state"; code: "NJ"; label: "New Jersey" };
  adjustment: "not_applicable";
  points: { period: string; value: number }[];
  chartText: string;
  methodNote: string;
  comparators: Comparator[];
  source: Source;
  releasedOn: string;
  verifiedOn: string;
  nextReviewOn?: string;
  changeKind: "new_release";
  changeNote: string;
  reuse: {
    display: "allowed";
    exports: "allowed";
    evidence: string;
    note: string;
    license?: string;
  };
}
export interface Entry {
  month: string;
  nj: string;
  us: string;
  njPrior: string;
  usPrior: string;
  releasedOn: string;
  verifiedOn: string;
  checked: boolean;
}
export interface Snapshot {
  version: number;
  state: "none" | "draft" | "review" | "approved";
  data: Electricity | null;
}
const fail = (message: string): never => {
  throw new Error(message);
};
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const price = (v: unknown): v is number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 200;
export function date(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  );
}
export function period(month: string): Period {
  if (
    !/^\d{4}-\d{2}$/.test(month) ||
    !date(`${month}-01`) ||
    Number(month.slice(0, 4)) < 1901
  )
    fail("Choose a valid reporting month after 1900.");
  const start = `${month}-01`;
  const end = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  )
    .toISOString()
    .slice(0, 10);
  const label = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${start}T00:00:00Z`));
  return { start, end, label };
}
export function newYorkToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (name: string) => parts.find((p) => p.type === name)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Check the shape we consume; this does not replace the host's complete validators. */
export function snapshot(value: unknown): Snapshot {
  if (
    !object(value) ||
    !Number.isSafeInteger(value.version) ||
    Number(value.version) < 0 ||
    !["none", "draft", "review", "approved"].includes(String(value.state))
  )
    return fail(
      "Boardwalk returned an unreadable dataset. Open the dataset in Boardwalk.",
    );
  if (value.data === null) return value as unknown as Snapshot;
  const d = value.data as Electricity | undefined;
  const source = (s: Source | undefined, geography: string) =>
    s?.url === SOURCE &&
    s.publisher === "U.S. Energy Information Administration" &&
    s.seriesId === `EIA-EPM-5.6.A-${geography}-RES` &&
    typeof s.title === "string";
  if (
    !d ||
    d.unit !== "cents_kwh" ||
    d.geography?.code !== "NJ" ||
    d.adjustment !== "not_applicable" ||
    !source(d.source, "NJ") ||
    !price(d.value) ||
    !Array.isArray(d.points) ||
    d.points.length !== 2 ||
    !Array.isArray(d.comparators) ||
    d.comparators.length !== 2 ||
    !d.period ||
    !date(d.period.start) ||
    !date(d.period.end) ||
    !date(d.releasedOn) ||
    !date(d.verifiedOn) ||
    ![
      d.label,
      d.chartText,
      d.methodNote,
      d.reuse?.evidence,
      d.reuse?.note,
    ].every((s) => typeof s === "string") ||
    d.reuse.display !== "allowed" ||
    d.reuse.exports !== "allowed"
  )
    return fail(
      "This dataset does not match the electricity editor. Open it in Boardwalk.",
    );
  const current = period(d.period.start.slice(0, 7));
  const prior = period(
    `${Number(current.start.slice(0, 4)) - 1}-${current.start.slice(5, 7)}`,
  );
  if (
    d.period.start !== current.start ||
    d.period.end !== current.end ||
    d.points[0]?.period !== prior.start ||
    d.points[1]?.period !== current.start ||
    d.points[1]?.value !== d.value ||
    d.points.some((p) => !price(p.value)) ||
    ![prior, current].every(
      (p) =>
        d.comparators.filter(
          (c) =>
            c?.geography?.code === "US" &&
            c.unit === "cents_kwh" &&
            c.adjustment === "not_applicable" &&
            c.period?.start === p.start &&
            c.period.end === p.end &&
            source(c.source, "US") &&
            price(c.value),
        ).length === 1,
    )
  )
    return fail(
      "The approved electricity comparisons need review in Boardwalk.",
    );
  return structuredClone(value) as unknown as Snapshot;
}
export function entryFrom(d: Electricity): Entry {
  return {
    month: d.period.start.slice(0, 7),
    nj: String(d.value),
    us: String(
      d.comparators.find((c) => c.period.start === d.period.start)!.value,
    ),
    njPrior: String(d.points[0]!.value),
    usPrior: String(
      d.comparators.find((c) => c.period.start === d.points[0]!.period)!.value,
    ),
    releasedOn: d.releasedOn,
    verifiedOn: "",
    checked: false,
  };
}
export function prepareUpdate(
  approved: Electricity,
  input: Entry,
  today = newYorkToday(),
): Electricity {
  const current = period(input.month);
  if (current.start <= approved.period.start)
    fail(
      "Choose a month after the published month. Open the saved draft in Boardwalk to correct an existing month.",
    );
  const prior = period(
    `${Number(input.month.slice(0, 4)) - 1}-${input.month.slice(5)}`,
  );
  const read = (value: string, name: string): number => {
    if (
      !/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) ||
      !price(Number(value))
    )
      fail(
        `Enter ${name} as a price greater than zero and at most 200 cents per kWh, with at most two decimal places.`,
      );
    return Number(value);
  };
  const nj = read(input.nj, "the New Jersey price");
  const us = read(input.us, "the U.S. price");
  const njPrior = read(input.njPrior, "the prior-year New Jersey price");
  const usPrior = read(input.usPrior, "the prior-year U.S. price");
  if (
    !date(today) ||
    !date(input.releasedOn) ||
    !date(input.verifiedOn) ||
    input.releasedOn < current.end ||
    input.verifiedOn < input.releasedOn ||
    input.verifiedOn > today
  )
    fail(
      "Use valid source dates: the release follows the reporting month, and verification is between release and today.",
    );
  if (!input.checked)
    fail(
      "Confirm that you checked all four prices, the source dates and the reuse terms.",
    );
  const comparator = (p: Period, value: number): Comparator => ({
    label: `United States, ${p.label}`,
    unit: "cents_kwh",
    value,
    period: p,
    geography: { level: "nation", code: "US", label: "United States" },
    adjustment: "not_applicable",
    source: {
      publisher: approved.source.publisher,
      title: approved.source.title,
      url: SOURCE,
      seriesId: "EIA-EPM-5.6.A-US-RES",
    },
    comparisonNote:
      "National residential average for the same reporting month.",
  });
  // Explicit fields prevent stale reporting labels, chart prose or review dates being copied.
  return {
    label: approved.label,
    unit: "cents_kwh",
    value: nj,
    period: current,
    geography: { level: "state", code: "NJ", label: "New Jersey" },
    adjustment: "not_applicable",
    points: [
      { period: prior.start, value: njPrior },
      { period: current.start, value: nj },
    ],
    chartText: `New Jersey's average residential electricity price was ${nj.toFixed(2)} cents per kilowatt-hour in ${current.label}, compared with ${us.toFixed(2)} cents nationally. In ${prior.label}, prices were ${njPrior.toFixed(2)} cents in New Jersey and ${usPrior.toFixed(2)} cents nationally.`,
    methodNote: approved.methodNote,
    comparators: [comparator(current, us), comparator(prior, usPrior)],
    source: {
      publisher: approved.source.publisher,
      title: approved.source.title,
      url: SOURCE,
      seriesId: "EIA-EPM-5.6.A-NJ-RES",
    },
    releasedOn: input.releasedOn,
    verifiedOn: input.verifiedOn,
    changeKind: "new_release",
    changeNote: "",
    reuse: {
      display: "allowed",
      exports: "allowed",
      evidence: approved.reuse.evidence,
      note: approved.reuse.note,
      ...(approved.reuse.license ? { license: approved.reuse.license } : {}),
    },
  };
}
