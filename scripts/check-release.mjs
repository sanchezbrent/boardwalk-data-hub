import { fileURLToPath } from "node:url";
import { ROOT, loadContract, createFeed, readRelease } from "./plugin-data.mjs";

try {
  const contract = await loadContract();
  const release = await readRelease(fileURLToPath(ROOT), process.argv[2]);
  createFeed(release, new Date().toISOString(), contract);
  process.stdout.write(
    "Release passes the plugin schema and Boardwalk checks. No data was published.\n",
  );
} catch (error) {
  const message =
    error.code === "ENOENT"
      ? "Release file not found. Add a reviewed JSON file inside releases/."
      : error.message;
  process.stderr.write(`Release check failed: ${message}\n`);
  process.exitCode = 1;
}
