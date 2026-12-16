import {
  connectScreen,
  BridgeError,
  type Call,
  type ScreenBridge,
} from "./bridge.js";
import {
  DATASET,
  SOURCE,
  entryFrom,
  prepareUpdate,
  snapshot,
  type Entry,
  type Snapshot,
} from "./electricity.js";

function find<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node)
    throw new Error("The editor could not open. Close it and try again.");
  return node as T;
}
const status = find("status");
const fields = find<HTMLFieldSetElement>("fields");
const previewButton = find<HTMLButtonElement>("preview-button");
const save = find<HTMLButtonElement>("save");
const openDraft = find<HTMLButtonElement>("open-draft");
const reload = find<HTMLButtonElement>("reload");
const preview = find("preview");
const form = find<HTMLFormElement>("entry");
const ids = [
  "month",
  "nj",
  "us",
  "njPrior",
  "usPrior",
  "releasedOn",
  "verifiedOn",
] as const;
const controls = Object.fromEntries(
  ids.map((id) => [id, find<HTMLInputElement>(id)]),
) as Record<(typeof ids)[number], HTMLInputElement>;
const checked = find<HTMLInputElement>("checked");
let bridge: ScreenBridge;
let allowed = new Set<Call>();
let current: Snapshot | null = null;
let busy = false;
let stale = false;
let saved = false;
let generation = 0;
let previousMonth = "";
let prepared: ReturnType<typeof prepareUpdate> | null = null;
let disposed = false;
let lastHeight = 0;

function announce(message: string, focus = false) {
  status.textContent = message;
  if (focus) status.focus();
}
function resize() {
  const height = Math.min(
    6000,
    Math.max(240, Math.ceil(document.querySelector("main")!.scrollHeight)),
  );
  if (allowed.has("ui.resize") && height !== lastHeight) {
    lastHeight = height;
    void bridge.call("ui.resize", { height }).catch(() => {
      lastHeight = 0;
    });
  }
}
function editable() {
  return (
    !busy &&
    !stale &&
    !saved &&
    current?.state === "approved" &&
    !!current.data &&
    allowed.has("datasets.saveDraft")
  );
}
function actions() {
  fields.disabled = !editable();
  previewButton.disabled = !editable();
  save.hidden = !allowed.has("datasets.saveDraft");
  save.textContent = allowed.has("ui.openDraft")
    ? "Continue to publish"
    : "Save update";
  save.disabled = !editable() || !prepared;
  openDraft.hidden = !allowed.has("ui.openDraft");
  openDraft.disabled = busy;
  reload.disabled = busy || !allowed.has("datasets.get");
  resize();
}
function input(): Entry {
  return {
    ...Object.fromEntries(ids.map((id) => [id, controls[id].value])),
    checked: checked.checked,
  } as unknown as Entry;
}
function invalidate() {
  prepared = null;
  preview.hidden = true;
  actions();
}
form.addEventListener("input", (event) => {
  if (
    event.target === controls.month &&
    controls.month.value !== previousMonth
  ) {
    previousMonth = controls.month.value;
    for (const id of [
      "nj",
      "us",
      "njPrior",
      "usPrior",
      "releasedOn",
      "verifiedOn",
    ] as const)
      controls[id].value = "";
  }
  if (event.target !== checked) checked.checked = false;
  invalidate();
});
async function load() {
  const token = ++generation;
  busy = true;
  actions();
  try {
    const next = snapshot(await bridge.call("datasets.get", { key: DATASET }));
    if (disposed || token !== generation) return;
    current = next;
    saved = false;
    stale = false;
    prepared = null;
    preview.hidden = true;
    for (const id of ids) controls[id].value = "";
    checked.checked = false;
    const d = next.data;
    if (d) {
      const initial = entryFrom(d);
      for (const id of ids) controls[id].value = initial[id];
      previousMonth = initial.month;
      find("published").textContent =
        `${d.period.label}: New Jersey ${d.value.toFixed(2)}¢/kWh; United States ${Number(initial.us).toFixed(2)}¢/kWh.`;
      find<HTMLInputElement>("source").value = SOURCE;
      find("method").textContent = d.methodNote;
      find("reuse").textContent =
        `${d.reuse.evidence}${d.reuse.license ? ` Terms: ${d.reuse.license}` : ""}`;
      find("credit").textContent = d.reuse.note;
    } else {
      find("published").textContent =
        "No approved electricity figure is available.";
    }
    announce(
      !d
        ? "Ask a publisher to connect and approve the existing electricity dataset in Boardwalk."
        : next.state !== "approved"
          ? "A saved draft or review is in progress. Open it in Boardwalk to continue; the public figure is unchanged."
          : !allowed.has("datasets.saveDraft")
            ? "You can view the approved figure. Ask an administrator for permission to edit this dataset."
            : "Choose a new reporting month to start an update.",
    );
  } catch (error) {
    stale = true;
    announce(
      error instanceof Error
        ? error.message
        : "The dataset could not be loaded. Open it in Boardwalk.",
      true,
    );
  } finally {
    busy = false;
    if (!disposed) actions();
  }
}
previewButton.addEventListener("click", () => {
  if (!editable() || !current?.data) return;
  try {
    prepared = prepareUpdate(current.data, input());
    find("chart-text").textContent = prepared.chartText;
    const rows = prepared.points.map((point) => {
      const row = document.createElement("tr");
      const comparator = prepared!.comparators.find(
        (c) => c.period.start === point.period,
      )!;
      for (const text of [
        comparator.period.label,
        point.value.toFixed(2),
        comparator.value.toFixed(2),
      ]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        row.append(cell);
      }
      return row;
    });
    find("prices").replaceChildren(...rows);
    preview.hidden = false;
    announce(
      "Preview ready. Continue to publish saves a draft and opens Boardwalk’s own review screen.",
    );
    find("preview-title").focus();
    actions();
  } catch (error) {
    invalidate();
    announce(
      error instanceof Error
        ? error.message
        : "Check the prices and source dates.",
      true,
    );
  }
});
async function open() {
  if (!allowed.has("ui.openDraft")) return;
  await bridge.call("ui.openDraft", { key: DATASET });
}
form.addEventListener("submit", (event) => event.preventDefault());
save.addEventListener("click", () => {
  if (!editable() || !prepared || !current) return;
  const data = prepared;
  const baseVersion = current.version;
  busy = true;
  actions();
  void (async () => {
    try {
      await bridge.call("datasets.saveDraft", {
        key: DATASET,
        baseVersion,
        data,
      });
      saved = true;
      announce(
        "Draft saved in Boardwalk. The public figure has not changed. Complete review and publishing in Boardwalk.",
        true,
      );
      await open();
    } catch (error) {
      // Never silently retry an unconfirmed write or adopt a newer version over these entries.
      if (saved)
        announce(
          "Draft saved, but Boardwalk’s review screen did not open. Use Open saved draft in Boardwalk to continue.",
          true,
        );
      else {
        if (
          !(error instanceof BridgeError) ||
          !["invalid", "rate-limited"].includes(error.code)
        )
          stale = true;
        announce(
          error instanceof Error
            ? error.message
            : "Boardwalk did not confirm the save. Check the saved draft before trying again.",
          true,
        );
      }
    } finally {
      busy = false;
      if (!disposed) actions();
    }
  })();
});
openDraft.addEventListener("click", () => {
  if (busy) return;
  busy = true;
  actions();
  void open()
    .catch((error: unknown) =>
      announce(
        error instanceof Error
          ? error.message
          : "Open the dataset from Boardwalk’s menu.",
        true,
      ),
    )
    .finally(() => {
      busy = false;
      if (!disposed) actions();
    });
});
reload.addEventListener("click", () => {
  if (!busy) void load();
});

async function start() {
  try {
    bridge = await connectScreen();
    if (disposed) {
      bridge.close();
      return;
    }
    const context = (await bridge.call("context.get")) as Record<
      string,
      unknown
    >;
    if (
      !context ||
      context.pluginId !== "data-hub" ||
      context.hostApi !== "2026-12" ||
      context.version !== "0.2.0" ||
      !Array.isArray(context.allowed) ||
      !context.allowed.every((call) => typeof call === "string")
    )
      throw new Error(
        "This editor needs its matching Boardwalk plugin version. Ask an administrator to review the installation.",
      );
    allowed = new Set(context.allowed as Call[]);
    bridge.subscribe((event) => {
      if (event.event === "dataset-changed" && event.key === DATASET) {
        generation++;
        stale = true;
        announce(
          "The dataset changed. Your entries are still here. Open the saved draft in Boardwalk, or discard entries and reload approved data.",
          true,
        );
        actions();
      }
    });
    if (!allowed.has("datasets.get")) {
      announce("Ask an administrator for permission to read this dataset.");
      actions();
      return;
    }
    await load();
  } catch (error) {
    bridge?.close();
    announce(
      error instanceof Error
        ? error.message
        : "Open Data Hub from Boardwalk to connect the editor.",
      true,
    );
  }
}
window.addEventListener(
  "pagehide",
  () => {
    disposed = true;
    generation++;
    bridge?.close();
  },
  { once: true },
);
window.addEventListener("resize", resize);
find("source").closest("details")!.addEventListener("toggle", resize);
void start();
