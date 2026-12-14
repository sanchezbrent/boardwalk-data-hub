import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { ROOT, loadContract, validateFeed } from "./plugin-data.mjs";

/** The dated screen protocol only; the experimental editor/server never enter this build. */
export async function buildPlugin(
  root = ROOT,
  destination = new URL("dist/plugin/", root),
) {
  const contract = await loadContract(root);
  if (
    contract.manifest.datasets.length !== 1 ||
    contract.manifest.permissions.join() !==
      "datasets:read,datasets:draft,datasets:connect,screens" ||
    JSON.stringify(contract.manifest.screens) !==
      JSON.stringify([
        {
          id: "editor",
          title: "Data Hub",
          entry: "screens/editor.html",
          icon: "file",
        },
      ]) ||
    contract.manifest.embeds.length ||
    contract.manifest.secrets.length
  )
    throw new Error(
      "This build supports only the electricity editor and public data connection.",
    );
  const sample = `samples/${contract.dataset.key}.json`;
  validateFeed(await readFile(new URL(sample, root)), contract);
  const files = [
    "boardwalk-plugin.json",
    contract.dataset.schema,
    sample,
    "LICENSE",
    "NOTICE",
    "screens/editor.html",
    "screens/editor.css",
  ];
  // Read and validate everything before replacing a previous successful build.
  for (const file of files) await readFile(new URL(file, root));
  const compiled = await mkdtemp(join(tmpdir(), "boardwalk-screen-"));
  try {
    await promisify(execFile)(process.execPath, [
      fileURLToPath(new URL("node_modules/typescript/bin/tsc", ROOT)),
      "-p",
      fileURLToPath(new URL("tsconfig.screen.json", root)),
      "--outDir",
      compiled,
      "--module",
      "CommonJS",
      "--moduleResolution",
      "Node",
    ]);
    const modules = ["bridge.js", "electricity.js", "editor.js"];
    const code = await Promise.all(
      modules.map((name) => readFile(join(compiled, name), "utf8")),
    );
    // A fixed three-module wrapper makes a classic script. ES module scripts need CORS
    // in an opaque-origin frame; Boardwalk's screen headers intentionally provide none.
    // No runtime compilation, dependency loader or network resolution is included.
    const bundle = `(() => {\n"use strict";\nconst modules = Object.create(null);\nconst require = (name) => { if (!Object.hasOwn(modules, name)) throw new Error("Unknown editor module"); return modules[name]; };\n${modules.map((name, i) => `modules[${JSON.stringify(`./${name}`)}] = (() => { const exports = {};\n${code[i]}\nreturn exports; })();`).join("\n")}\n})();\n`;
    await rm(destination, { recursive: true, force: true });
    for (const directory of ["schemas/", "samples/", "screens/", "embeds/"])
      await mkdir(new URL(directory, destination), { recursive: true });
    for (const file of files) {
      const target = new URL(file, destination);
      await mkdir(dirname(fileURLToPath(target)), { recursive: true });
      await copyFile(new URL(file, root), target);
    }
    await writeFile(new URL("screens/editor.js", destination), bundle);
    files.push("screens/editor.js");
  } finally {
    await rm(compiled, { recursive: true, force: true });
  }
  return files;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = await buildPlugin();
  process.stdout.write(
    `Built electricity editor plugin: ${files.length} files in dist/plugin/.\n`,
  );
}
