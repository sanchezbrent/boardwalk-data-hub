import { readFile } from "node:fs/promises";
import { loadContract, validateFeed, ROOT } from "./plugin-data.mjs";

const contract = await loadContract();
validateFeed(
  await readFile(new URL("samples/electricity-price.json", ROOT)),
  contract,
);
process.stdout.write(
  "Plugin manifest, schema, feed and Boardwalk electricity checks passed.\n",
);
