import { fileURLToPath } from "node:url";
import { ROOT, loadContract, createFeed, readRelease } from "./plugin-data.mjs";

const contract = await loadContract();
const release = await readRelease(fileURLToPath(ROOT), process.argv[2]);
createFeed(release, new Date().toISOString(), contract);
process.stdout.write(
  "Release passes the plugin schema and Boardwalk checks. No data was published.\n",
);
