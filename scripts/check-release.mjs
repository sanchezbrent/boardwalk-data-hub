import { fileURLToPath } from "node:url";
import {
  ROOT,
  loadContract,
  createFeed,
  readRelease,
  releaseKey,
} from "./plugin-data.mjs";

try {
  const input = process.argv[2];
  const release = await readRelease(fileURLToPath(ROOT), input);
  const contract = await loadContract(ROOT, releaseKey(input));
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
