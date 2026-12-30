import { PLUGIN_ID } from "./plugin-data.mjs";

export const HOST_NUDGE_URL = "https://cms-api.njpbs.org/cmsPluginNudge";
export const HOST_NUDGE_AUDIENCE = "boardwalk-plugin-nudge";

/** Only historical identity and ordering are read; new data still pass today's full validators. */
export function readPreviousFeed(bytes, key = "electricity-price") {
  if (bytes.length > 200 * 1024)
    throw new Error("The previous feed exceeds 200 KiB.");
  let value;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("The previous feed must be readable UTF-8 JSON.");
  }
  const time =
    typeof value?.generatedAt === "string" &&
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d{1,9})?(?:Z|\+00:00)$/.exec(
      value.generatedAt,
    );
  const date = time ? new Date(`${time[1]}Z`) : null;
  const period = value?.data?.period?.end;
  const periodDate =
    typeof period === "string" && /^\d{4}-\d{2}-\d{2}$/.test(period)
      ? new Date(`${period}T00:00:00Z`)
      : null;
  if (
    value?.feedVersion !== 1 ||
    value.plugin !== PLUGIN_ID ||
    value.dataset !== key ||
    !date ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 19) !== time[1] ||
    !periodDate ||
    !Number.isFinite(periodDate.getTime()) ||
    periodDate.toISOString().slice(0, 10) !== period
  ) {
    throw new Error(
      "The previous feed needs the expected identity, UTC time and reporting period.",
    );
  }
  return value;
}

export async function responseJson(response, name) {
  try {
    return await response.json();
  } catch {
    throw new Error(`${name} returned unreadable JSON.`);
  }
}

export function rateLimitMessage(response) {
  const raw = response.headers.get("retry-after");
  const seconds = raw && /^\d{1,6}$/.test(raw) ? Number(raw) : null;
  const when =
    raw && Number.isFinite(Date.parse(raw))
      ? new Date(raw).toISOString()
      : null;
  const delay =
    seconds !== null
      ? ` after ${seconds} seconds`
      : when
        ? ` after ${when}`
        : " after the host's rate-limit window";
  return `Boardwalk rate limit (429). Retry${delay}; the feed commit is retained.`;
}
