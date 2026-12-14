import test from "node:test";
import assert from "node:assert/strict";
import { MessageChannel } from "node:worker_threads";
import { connectScreen, ScreenBridge } from "../dist/screen/bridge.js";
function channel(t, timeout = 100) {
  const { port1, port2 } = new MessageChannel();
  const bridge = new ScreenBridge(port1, timeout);
  t.after(() => {
    bridge.close();
    port2.close();
  });
  return { bridge, port: port2 };
}
test("correlates out-of-order replies and sends no authority outside the message port", async (t) => {
  const { bridge, port } = channel(t);
  const requests = [];
  port.on("message", (request) => {
    requests.push(request);
    if (requests.length === 2)
      for (const r of requests.toReversed())
        port.postMessage({ id: r.id, ok: true, result: r.method });
  });
  assert.deepEqual(
    await Promise.all([
      bridge.call("context.get"),
      bridge.call("datasets.get", { key: "electricity-price" }),
    ]),
    ["context.get", "datasets.get"],
  );
  assert.deepEqual(Object.keys(requests[0]).sort(), ["id", "method", "params"]);
  assert.notEqual(requests[0].id, requests[1].id);
});
test("refused writes show a useful message without leaking host diagnostics", async (t) => {
  const { bridge, port } = channel(t);
  port.on("message", (request) =>
    port.postMessage({
      id: request.id,
      ok: false,
      error: { code: "conflict", message: "Private token or stack trace" },
    }),
  );
  await assert.rejects(
    bridge.call("datasets.saveDraft"),
    (e) =>
      e.code === "conflict" &&
      /Your entries are still here/.test(e.message) &&
      !/Private/.test(e.message),
  );
});
test("unconfirmed calls time out without an automatic mutation retry", async (t) => {
  const { bridge, port } = channel(t, 15);
  let sent = 0;
  port.on("message", () => sent++);
  await assert.rejects(bridge.call("datasets.saveDraft"), /did not confirm/);
  assert.equal(sent, 1);
});
test("closing rejects pending calls and prevents further calls", async (t) => {
  const { bridge } = channel(t);
  const pending = bridge.call("datasets.get");
  bridge.close();
  await assert.rejects(pending);
  await assert.rejects(bridge.call("datasets.saveDraft"));
});
function surface(nonce = "synthetic-nonce") {
  const listeners = new Set();
  const sent = [];
  return {
    sent,
    listeners,
    document: { querySelector: () => (nonce ? { content: nonce } : null) },
    parent: { postMessage: (...args) => sent.push(args) },
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
    receive: (event) => [...listeners].forEach((l) => l(event)),
  };
}
test("handshake accepts one parent port, ignoring other windows and unrelated messages", async (t) => {
  const win = surface();
  const connected = connectScreen(win, 100);
  const { port1, port2 } = new MessageChannel();
  t.after(() => port2.close());
  win.receive({ source: {}, data: { type: "boardwalk:port" }, ports: [port1] });
  assert.equal(win.listeners.size, 1);
  win.receive({
    source: win.parent,
    data: { type: "unrelated" },
    ports: [port1],
  });
  assert.equal(win.listeners.size, 1);
  win.receive({
    source: win.parent,
    data: { type: "boardwalk:port" },
    ports: [port1],
  });
  const bridge = await connected;
  t.after(() => bridge.close());
  assert.equal(win.listeners.size, 0);
  assert.deepEqual(win.sent, [
    [
      { type: "boardwalk:ready", hostApi: "2026-12", nonce: "synthetic-nonce" },
      "*",
    ],
  ]);
});
test("no nonce or unanswered handshake fails closed and removes its listener", async () => {
  await assert.rejects(connectScreen(surface(null)), /Open Data Hub/);
  const win = surface();
  await assert.rejects(connectScreen(win, 15), /could not connect/);
  assert.equal(win.listeners.size, 0);
});
