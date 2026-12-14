const mode = new URLSearchParams(location.search).get("mode");
const nonce = crypto.randomUUID();
const frame = document.querySelector("iframe");
const status = document.querySelector("#host-status");
const original = (await (await fetch("/fixture.json")).json()).data;
let approved = mode === "empty" ? null : structuredClone(original);
let draft = null;
let version = 7;
let state = mode === "draft" ? "draft" : "approved";
let port;
let used = false;
let loads = 0;
window.calls = [];
window.saved = null;
window.publishedData = approved;
const describe = () =>
  (document.querySelector("#published").textContent = approved
    ? `Public fixture: ${approved.period.label}, NJ ${approved.value}`
    : "No approved data");
describe();
frame.addEventListener("load", () => {
  if (++loads > 1) {
    port?.close();
    frame.remove();
    status.textContent = "This screen closed. Open it again.";
  }
});
window.addEventListener("message", (event) => {
  if (
    event.source !== frame.contentWindow ||
    event.data?.type !== "boardwalk:ready" ||
    event.data?.hostApi !== "2026-12" ||
    event.data?.nonce !== nonce ||
    mode === "wrong-nonce" ||
    used ||
    loads > 1
  )
    return;
  used = true;
  const channel = new MessageChannel();
  port = channel.port1;
  port.onmessage = async ({ data: request }) => {
    window.calls.push(request);
    const reply = (result) =>
      port.postMessage({ id: request.id, ok: true, result });
    const refuse = (code) =>
      port.postMessage({
        id: request.id,
        ok: false,
        error: { code, message: "Private diagnostic must not be displayed" },
      });
    switch (request.method) {
      case "context.get":
        reply({
          pluginId: "data-hub",
          version: "0.2.0",
          hostApi: "2026-12",
          theme: "light",
          allowed: [
            "datasets.get",
            "ui.resize",
            ...(mode === "viewer"
              ? []
              : ["datasets.saveDraft", "ui.openDraft"]),
          ],
        });
        break;
      case "datasets.get":
        reply({ data: approved, state, version });
        break;
      case "datasets.saveDraft": {
        if (mode === "conflict") {
          refuse("conflict");
          break;
        }
        if (mode === "invalid") {
          refuse("invalid");
          break;
        }
        if (mode === "timeout") break;
        if (mode === "viewer") {
          refuse("forbidden");
          break;
        }
        if (
          request.params.key !== "electricity-price" ||
          request.params.baseVersion !== version ||
          state !== "approved"
        ) {
          refuse("conflict");
          break;
        }
        const check = await fetch("/validate", {
          method: "POST",
          body: JSON.stringify(request.params.data),
        });
        if (!check.ok) {
          refuse("invalid");
          break;
        }
        draft = structuredClone(request.params.data);
        window.saved = draft;
        state = "draft";
        version++;
        status.textContent = "Draft saved; public fixture unchanged";
        reply({}); // The documented API promises no mutation result shape.
        break;
      }
      case "ui.openDraft":
        if (mode === "open-fails") {
          refuse("unavailable");
          break;
        }
        status.textContent =
          "Boardwalk draft dialog opened; public fixture unchanged";
        reply({});
        break;
      case "ui.resize":
        frame.style.height = `${request.params.height}px`;
        reply({});
        break;
      default:
        refuse("forbidden");
    }
  };
  port.start();
  frame.contentWindow.postMessage({ type: "boardwalk:port" }, "*", [
    channel.port2,
  ]);
});
document.querySelector("#change").onclick = () => {
  version++;
  port?.postMessage({ event: "dataset-changed", key: "electricity-price" });
};
document.querySelector("#approve").onclick = () => {
  if (!draft) return;
  approved = structuredClone(draft);
  window.publishedData = approved;
  draft = null;
  version++;
  state = "approved";
  describe();
  port?.postMessage({ event: "dataset-changed", key: "electricity-price" });
  status.textContent = "Synthetic CMS publication complete";
};
frame.src = `http://localhost:4175/editor.html?nonce=${nonce}`;
