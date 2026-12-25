# Boardwalk Data Hub

The first Boardwalk CMS plugin project. Its initial host-compatible increment
supplies public feeds for the 18 Data Hub figures under API `2026-12`. Boardwalk validates,
approves and draws that data. Public home:
[sanchezbrent/boardwalk-data-hub](https://github.com/sanchezbrent/boardwalk-data-hub).

The manifest requests only `datasets:connect`, with no staff screens, embeds or
host secrets. Build and publication details are in the
[electricity plugin guide](docs/electricity-plugin.md). To update a figure, read
[Data Hub figures](docs/data-hub-figures.md). The source change does not
enable publication, install a plugin or change a public figure. Production proof
depends on the host data path and approval page being deployed.

## Build the data plugin

Use Node 22.23.5:

```sh
npm ci --ignore-scripts
npm run check
npm run build:plugin
```

The deterministic host artifact is `dist/plugin/`. Its samples hold
real numbers from public sources. The manually dispatched data workflow
requires an explicitly enabled repository variable and a separate reviewed input
in `releases/`; it never publishes the sample automatically. Validation runs against a digest-pinned copy
of Boardwalk's own manifest, dataset and Data Hub checks plus the strict
plugin JSON Schema.

The first electricity milestone is two measured updates reaching the public Hub
through this feed without a site release. Staff editor screens, embeds
and private data channels follow later.

## Earlier editor prototype

The local demonstration and [merged PR #1](https://github.com/sanchezbrent/boardwalk-data-hub/pull/1)
use the earlier experimental API. They remain useful for testing domain rules
and editorial interactions. Their same-origin mount and private review API are
excluded from `dist/plugin/` and must not be used as the `2026-12` host integration.

Use Node 22.23.5 and npm:

```sh
npm ci --ignore-scripts
npm run demo
```

Open http://127.0.0.1:4173. The demo has synthetic values, simulated staff roles,
a fixed November 20, 2026 test clock and tab-local state. Save a private draft,
request validation, switch to the independent validator and record evidence,
then switch to the editorial approver and approve the exact revision. Reloading
clears state. It cannot affect Boardwalk or public data.

Refused actions preserve unsaved fields and independent-review evidence.
Multiline notes accept LF and normalize CRLF; control and bidi override
characters are refused. Source review deadlines use the America/New_York date,
while audit timestamps remain UTC. The package is private; `pack:check` builds
fresh output for inspection without registry publication.

Only the demo supplies synthetic starting values. An actual host must supply a
reviewed import before a first draft can be created. The production UI never
silently seeds a draft with the synthetic fixture.

## Prototype code

| Surface                              | Responsibility                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `src/contract.ts`                    | Framework-neutral manifest, API compatibility, exact host allowlist, mount/unmount lifecycle   |
| `src/electricity.ts`                 | Strict input schema, source and reuse metadata, matched NJ/US monthly comparisons              |
| `src/server.ts`                      | Trusted review transitions, SHA-256 input binding, capability checks and stale-version refusal |
| `src/host-adapter.ts`                | Authentication/transaction port for a small Boardwalk server adapter                           |
| `src/ui.ts`                          | Framework-neutral editor, value preview and review actions using only a supplied bridge        |
| `scripts/inventory.mjs`              | Explicit-path, read-only inventory of all 18 existing figures and snapshot parity              |
| `examples/boardwalk/PluginRoute.tsx` | Type-checked React route wrapper for Boardwalk's lazy routes                                   |
| `.github/`                           | CI, CodeQL, Dependabot, PR/issues, ownership and applyable merge rules                         |

In this earlier prototype, Boardwalk supplies identity, grants, storage and
rendering through a trusted bridge. Its DOM mounting contract provides no
sandbox. The current host contract instead uses Boardwalk-owned data rendering
and, in a later phase, sealed frames for plugin code.

## Verify

```sh
npm run check
npx --no-install playwright install chromium
npm run test:browser
npm run pack:check
python3 -m unittest discover -s tests -p '*_test.py'
```

CI also runs a high-severity dependency audit, dependency review, scheduled
CodeQL, browser accessibility checks and package/SBOM artifact generation.
All action references are immutable SHAs. PR and merge-group checks run without
path filters; `ci` fails if a required job fails or is unexpectedly skipped.
PR checks deploy nothing, publish no data and approve no PR. The separate manual
data workflow writes public feeds only after the host rollout is configured and
explicitly enabled.

Main requires a pull request, passing `ci` and `codeql` checks from GitHub Actions,
and CodeQL results without high/critical security findings or error-level alerts.
Reviews are requested through CODEOWNERS for visibility, but formal approval,
renewed approval on push, resolved conversations and an up-to-date branch are not
merge requirements. A maintainer with write access can manually squash-merge a
passing PR, including their own. Auto-merge is disabled. Public contributions and
approvals grant no write or merge permission; access remains with the repository
owner and explicitly invited collaborators.

Main cannot be force-pushed or deleted, linear history is required, and no bypass
actors are configured. Release tags cannot be deleted or moved. These settings
take effect only after application and independent readback through GitHub.

## Boardwalk integration

Start with the [electricity plugin guide](docs/electricity-plugin.md) and
[current host author guide](https://github.com/CenterCoopMedia/njpbs/blob/main/docs/plugins/author-guide.md).
The earlier [integration investigation](docs/boardwalk-integration.md),
[plugin decision](docs/plugin-architecture.md) and [delivery roadmap](docs/roadmap.md)
describe the November prototype; their installation recommendations are superseded.
The complete editor requirements remain tracked in
[Boardwalk issue 213](https://github.com/CenterCoopMedia/njpbs/issues/213).

Use `npm run inventory -- --reader /absolute/reader.html --snapshot /absolute/snapshot.json`
for local migration inspection. This validates registry/snapshot identity and
retains heterogeneous payloads internally. It emits metadata only. It neither
converts legacy values to approved data nor proves source accuracy or reuse rights.

## GitHub bootstrap

The local Git history separates a minimal governance/CodeQL baseline on `main`
from `feature/data-hub-plugin-pilot`. With the official GitHub CLI authenticated:

```sh
python3 scripts/bootstrap-github.py --owner sanchezbrent --name boardwalk-data-hub
python3 scripts/bootstrap-github.py --owner sanchezbrent --name boardwalk-data-hub --apply
```

The first command is a plan. Apply creates a new public repository, verifies admin
and existing code-owner access, scans the baseline, applies and reads back settings,
then opens the implementation as a draft PR. It grants no collaborator access,
merges nothing and deploys nothing. Read [the bootstrap runbook](docs/github-bootstrap.md)
before applying or resuming a partial setup.

Code is MIT licensed, retaining the NJ PBS notice. No editorial-data, trademark
or logo rights are implied. See [NOTICE](NOTICE).
