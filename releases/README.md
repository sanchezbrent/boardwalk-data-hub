# Public release inputs

Place a reviewed, real electricity `DatasetRelease` in
`releases/electricity-price.json`. This is the `data` object inside the sample
feed, without its envelope.

Read all four prices from the source for each new month. Do not copy them from
`samples/`, which holds an earlier month, or from `tests/fixtures/`, which holds
synthetic numbers. The source, reporting month, four matched NJ/U.S. prices, release
and verification dates, and reuse evidence need editorial verification.
Include the optional `reuse.license` with the verified public reuse terms when
CSV and JSON downloads should be available; Boardwalk requires both export
permission and a license to offer them. The license is at most 300 characters.

Run `npm run check:release -- releases/electricity-price.json` before proposing
the input in a PR. The command validates locally and makes no network request.
Only public data belongs here; every committed file is publicly readable.
See [the electricity workflow](../docs/electricity-plugin.md) for the host rollout
and publication process.
