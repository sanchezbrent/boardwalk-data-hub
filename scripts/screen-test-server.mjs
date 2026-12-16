/** Local fixtures only. No CMS session, production writes or persistent data. */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { ROOT, loadContract, createFeed } from "./plugin-data.mjs";
const contract = await loadContract();
const host = "http://localhost:4174";
const screen = "http://localhost:4175";
const types = {
  html: "text/html",
  js: "text/javascript",
  css: "text/css",
  json: "application/json",
};
const policy = `default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; script-src 'self'; worker-src 'self'; frame-ancestors ${host}`;
const files = {
  "/": "tests/fixtures/screen-host.html",
  "/host.js": "tests/fixtures/screen-host.js",
  "/fixture.json": "samples/electricity-price.json",
};
const servers = [];
function start(port, isScreen) {
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      isScreen
        ? policy
        : `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src ${screen}; object-src 'none'; base-uri 'none'`,
    );
    const url = new URL(req.url, isScreen ? screen : host);
    try {
      if (!isScreen && req.method === "POST" && url.pathname === "/validate") {
        let body = "";
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 200 * 1024) throw new Error("Update too large.");
        }
        createFeed(JSON.parse(body), "2026-12-14T15:00:00Z", contract);
        res.setHeader("Content-Type", "application/json");
        res.end('{"valid":true}');
        return;
      }
      if (req.method !== "GET") {
        res.writeHead(405);
        res.end();
        return;
      }
      const name = isScreen
        ? {
            "/editor.html": "dist/plugin/screens/editor.html",
            "/editor.css": "dist/plugin/screens/editor.css",
            "/editor.js": "dist/plugin/screens/editor.js",
          }[url.pathname]
        : files[url.pathname];
      if (!name) {
        res.writeHead(404);
        res.end();
        return;
      }
      let body = await readFile(new URL(name, ROOT), "utf8");
      if (isScreen && url.pathname === "/editor.html") {
        const nonce = url.searchParams.get("nonce");
        if (!/^[a-zA-Z0-9-]{20,100}$/.test(nonce ?? "")) {
          res.writeHead(400);
          res.end();
          return;
        }
        body = body.replace(
          "<head>",
          `<head><meta name="boardwalk-nonce" content="${nonce}">`,
        );
      }
      res.setHeader(
        "Content-Type",
        `${types[name.split(".").at(-1)]}; charset=utf-8`,
      );
      res.end(body);
    } catch {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end('{"error":"Fixture or update validation failed."}');
    }
  });
  server.listen(port, "localhost");
  servers.push(server);
}
start(4174, false);
start(4175, true);
process.stdout.write(`Synthetic CMS screen fixture: ${host}\n`);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    servers.forEach((server) => server.close());
  });
