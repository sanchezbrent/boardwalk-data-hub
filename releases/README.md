# Public release inputs

Place a reviewed, real `DatasetRelease` in `releases/<dataset>.json`, with a
dataset key from `boardwalk-plugin.json` as the name. This is the `data` object
inside the sample feed, without its envelope. [Data Hub figures](../docs/data-hub-figures.md)
lists the 18 datasets and the steps. This page uses electricity as the example.

Read all four prices from the source for each new month. Do not copy them from
`samples/`, which holds an earlier month, or from `tests/fixtures/`, which holds
synthetic numbers. The source, reporting month, four matched NJ/U.S. prices, release
and verification dates, and reuse evidence need editorial verification.
Include the optional `reuse.license` with the verified public reuse terms when the
source publishes them. The license is at most 300 characters. Leaving it out does not
stop the CSV and JSON downloads: Boardwalk offers them unless export rights are denied.

Run `npm run check:release -- releases/electricity-price.json` before proposing
the input in a PR. The command validates locally and makes no network request.
Only public data belongs here; every committed file is publicly readable.
See [the electricity workflow](../docs/electricity-plugin.md) for the host rollout
and publication process.
