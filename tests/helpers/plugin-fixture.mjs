import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "../../scripts/plugin-data.mjs";

export async function fixture(t) {
  const path = await mkdtemp(join(tmpdir(), "boardwalk feed "));
  const root = pathToFileURL(`${path}/`);
  for (const entry of [
    "boardwalk-plugin.json",
    "schemas",
    "samples",
    "vendor",
    "LICENSE",
    "NOTICE",
    "releases",
    "src",
    "screens",
    "tsconfig.json",
    "tsconfig.screen.json",
  ])
    await cp(new URL(entry, ROOT), new URL(entry, root), { recursive: true });
  t.after(() => rm(path, { recursive: true, force: true }));
  return { path, root };
}
