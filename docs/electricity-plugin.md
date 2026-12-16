# Electricity plugin compatibility

The plugin supplies one public electricity dataset to Boardwalk. The `0.2.0`
candidate also includes the [CMS editor](cms-editor.md), adding `datasets:read`,
`datasets:draft` and `screens` to the original `datasets:connect` permission.
Boardwalk owns storage, review, publication, audit and public drawing. No embed or
host secret is requested. The earlier experimental editor stays excluded.

**This guide covers the optional GitHub-backed feed.** Manual staff updates use
the screen's CMS draft path and never need a data commit, PR, merge or this
workflow. The new screen still awaits Boardwalk's sealed frame and message bridge.

This adapter binds permanently to plugin `data-hub` and dataset
`electricity-price`. Its notification sends those fixed identifiers and the
GitHub commit hash; it sends no release content to the notification endpoint.

The governing contract is the current
[Boardwalk author guide](https://github.com/CenterCoopMedia/njpbs/blob/main/docs/plugins/author-guide.md),
with the first production milestone in
[issue 879](https://github.com/CenterCoopMedia/njpbs/issues/879).
The prototype's `hostApiVersion: 1`, same-origin mount function and private review
API are separate experimental interfaces. They are not implementations of the
dated host API and must not be used to install this plugin.

## Validate and build

Use Node 22.23.5:

```sh
npm ci --ignore-scripts
npm run check
npm run build:plugin
```

`dist/plugin/` contains the root manifest, schema, synthetic sample, license and
notice, the screen HTML/CSS/classic JavaScript, and an empty `embeds/` directory. The build makes no network
request, uses no secret or dependency install script, and produces the same file
bytes on repeated runs. It does not copy the editor, server adapter, source
inputs, workflow scripts or host validators into the artifact. CI also packages
this directory as `plugin.tgz` for inspection. That candidate archive is advisory;
Boardwalk builds the version it trusts itself.

The sample passes JSON Schema draft 2020-12 with strict Ajv validation and date
formats, Boardwalk's manifest/feed and complete dataset validators, and its Hub
electricity rules. Invalid data, HTML, unknown fields, unmatched observations,
uncleared reuse and automatic corrections fail. Tests exercise failure cases and
the publishing protocol without sending requests to GitHub or Boardwalk.

`vendor/boardwalk/snapshot.json` identifies the exact upstream commit and SHA-256
digest of each unmodified validation source and its runtime dependencies. The
reviewed snapshot is `CenterCoopMedia/njpbs@e95ae555c48274ab71fa62728c4ab70ec822b646`.
The refresh from `4f03d783` changes only the author guide's production nudge
address to `cms-api.njpbs.org`; every vendored validator, dependency and license
is byte-identical. The optional feed publisher follows that exact corrected
destination. It still refuses all other destinations and remains disabled.
Its electricity validator now imports `dataset-downloads.ts` and `public-pages.ts`,
so both are pinned with the three validators, author guide and license. These are test/build dependencies,
not a shared plugin SDK. To update them, review a newer host commit, replace the
listed files byte for byte, update the commit and every expected digest in
`scripts/host-snapshot.mjs`, and run the complete checks.
The metadata and local files must match those code pins before any offline build
or network check. Editing a vendored file and its metadata digest together fails.
The exact author guide is vendored and checked alongside the code. The
`Host contract drift` workflow runs daily, on PRs and manually; it verifies every
file at the pinned upstream commit and compares it with one resolved main commit.
Any difference fails that check and requires deliberate review. It never changes
the pin automatically, and the build itself stays offline. Run
`npm run check:host` for the separate network check.
The schema is adapted from that guide. Synthetic values retain EIA identifiers
because those exact identifiers are required by the host's electricity check;
they are not a claim that the sample numbers were reported by EIA.

The schema accepts the host's optional `reuse.license` field, a non-empty string
of up to 300 characters when supplied. Include the verified public reuse terms
in real release inputs. Existing feeds without it remain valid, but Boardwalk
offers CSV and JSON downloads only when export rights are allowed and a license
is present. The checked-in synthetic sample remains unchanged.

## Prepare a public release

Add the real, editorially verified release as described in
[releases/README.md](../releases/README.md), then run:

```sh
npm run check:release -- releases/electricity-price.json
```

Merge the reviewed input through the repository's ordinary PR gates. Schema
validation checks its structure and internal consistency; it cannot establish
that a well-formed number matches the original source. Source verification stays
part of editorial review.

## Complete the host rollout

Confirm that the target Boardwalk environment has its Plugins page and data path
deployed before enabling this workflow. After this PR merges, a release owner
can publish a GitHub release for the manifest version at a reviewed main commit.
That release is a separate authorized step; the PR itself creates no release.
Record the authoring model in the release notes for Boardwalk's independent code
review. The host checks the committed manifest and schema before its trusted
build checks the same paths under `dist/plugin/`.

An admin opens **Plugins**, selects **Install a plugin**, pastes the release link,
reviews the selected commit and permissions, installs it, and turns it on. A
publisher connects `electricity-price` to an existing approved Boardwalk dataset.
The Hub Page must have a published Data figure block bound to that dataset using
Latest approved release. The first valid feed after connection waits for staff
approval. A changed schema requires reconnecting and approving the next feed.
Approval needs a waiting feed checked after connection within the last 30 days;
send a fresh feed if that check is too old.

Set `NUDGE_URL` to `https://cms-api.njpbs.org/cmsPluginNudge` and
`NUDGE_AUDIENCE` to `boardwalk-plugin-nudge`, the exact values in the host guide.
The publisher refuses any other destination or audience before requesting a
token or making a network request. This pilot targets the production endpoint;
it does not accept the starter template's separate development endpoint. Set
`DATA_HUB_PUBLISH_ENABLED` to `true` only as part of that coordinated rollout.
This source change neither sets those variables nor installs or enables the
plugin. No Boardwalk credential is stored in this repository.

## Send an update

Run **Publish electricity feed** from the default branch, choosing the release
path. This initial workflow is manual; source fetching and scheduling can follow
after the first real source adapter is reviewed. It runs only while the enable
variable is true and refuses an outdated source-commit rerun.

The workflow validates the release before making any network request. It wraps
the data with the plugin key, dataset key and a UTC generation time, then creates
or advances `boardwalk-data` with only manifest feed files. The first commit has
no parent, so the source repository is not copied onto that branch. Later writes
are non-forced and fail on a concurrent update. An unchanged release reuses its
original commit, allowing a failed notification to be retried without another
data revision. An earlier reporting period or any changed data for an existing
month requires the staff correction path. Previously published data are read
only for identity, time ordering and comparison, so a tighter new schema does
not block a valid later month. New releases always pass the current full checks.

After the commit succeeds, the workflow obtains a short-lived GitHub OIDC token
and sends the exact feed commit to Boardwalk. It follows no redirect, accepts
only HTTP 202, and retries transient failures with the same commit. Tokens are
never printed. A 429 rate limit fails immediately and reports the host's
`Retry-After` delay rather than retrying within that window. A refused
notification fails the run and retains the feed for a
retry or the host's recovery sweep.

An accepted notification means Boardwalk accepted a request to check the feed.
It does not establish publication. Confirm the connection state, successful
refresh receipt and value read back from the public Hub. Invalid input, a paused
connection, an open staff draft, a correction or a schema change can hold data.

## First production proof

Record two successive updates after the once-only approval, without an njpbs
release. For each, record the feed commit, generation and nudge times, successful
refresh receipt, public value and public read-back time. Measure nudge to public
against the 60-second target. These observations remain rollout work; local and
hosted checks are not live proof.

Live staff screens wait for the host's frame-navigation race test and CMS bridge.
The screen in this candidate is tested against a local fake host only. Embeds, automatic
code-version activation, the other 17 figures and the private politics-guide
channel have their own later acceptance boundaries.

The checked-in feed ruleset protects `boardwalk-data` against deletion and forced
updates while allowing the workflow's normal fast-forward writes. Version tags
also reject every update after creation. Both protections have no bypass actors.
The privileged publishing job restores no shared dependency cache. Workflow
policy checks parse YAML fields, so commented-out guards cannot pass them.
