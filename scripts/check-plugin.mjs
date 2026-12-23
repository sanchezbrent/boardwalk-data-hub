import { readFile } from "node:fs/promises";
import { loadContracts, validateFeed, ROOT } from "./plugin-data.mjs";

const contracts = await loadContracts();
for (const contract of contracts)
  validateFeed(
    await readFile(new URL(`samples/${contract.dataset.key}.json`, ROOT)),
    contract,
  );
process.stdout.write(
  `Plugin manifest, schemas, samples and Boardwalk Data Hub checks passed for ${contracts.length} dataset(s).\n`,
);
