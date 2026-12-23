import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { ROOT, loadContracts, validateFeed } from "./plugin-data.mjs";

/** Data-only artifact: the earlier editor and host adapter never enter this build. */
export async function buildPlugin(
  root = ROOT,
  destination = new URL("dist/plugin/", root),
) {
  const contracts = await loadContracts(root);
  const [{ manifest }] = contracts;
  if (
    manifest.permissions.join() !== "datasets:connect" ||
    manifest.screens.length ||
    manifest.embeds.length ||
    manifest.secrets.length
  )
    throw new Error(
      "This build supports only the public electricity data connection.",
    );
  const files = ["boardwalk-plugin.json", "LICENSE", "NOTICE"];
  for (const contract of contracts) {
    const sample = `samples/${contract.dataset.key}.json`;
    validateFeed(await readFile(new URL(sample, root)), contract);
    files.push(contract.dataset.schema, sample);
  }
  // Read and validate everything before replacing a previous successful build.
  for (const file of files) await readFile(new URL(file, root));
  await rm(destination, { recursive: true, force: true });
  for (const directory of ["schemas/", "samples/", "screens/", "embeds/"])
    await mkdir(new URL(directory, destination), { recursive: true });
  for (const file of files) {
    const target = new URL(file, destination);
    await mkdir(dirname(fileURLToPath(target)), { recursive: true });
    await copyFile(new URL(file, root), target);
  }
  return files;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const files = await buildPlugin();
  process.stdout.write(
    `Built data-only plugin: ${files.length} files in dist/plugin/.\n`,
  );
}
