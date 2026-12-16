# Electricity updates inside Boardwalk

Staff should update data inside the CMS without making a GitHub commit or waiting
for a PR merge. GitHub reviews changes to the plugin's software. Boardwalk reviews
and publishes the data that staff enter.

This increment adds a manual electricity editor for host API `2026-12`, as a
candidate for plugin version `0.2.0`. It is ready for host integration work, not a
claim that a working screen exists in production. The canonical source inspected
on December 14, 2026 was
`CenterCoopMedia/njpbs@5a239f3d23283f100c923495b14e75c1c0cd77b5`.
Its author guide specifies the message calls below; its Admin and Functions
source does not implement a screen bridge. The host contract's build-order step 7
also requires the Worker, frame host, runtime menu and navigation-race proof before
staff screens ship.

## Staff workflow

1. Open **Data Hub** in Boardwalk. The screen loads the existing approved
   electricity figure and source/reuse information. An absent connection or
   approved dataset blocks editing; no synthetic sample is imported.
2. Choose a later reporting month. Enter the NJ and U.S. residential prices for
   that month and the same month last year, plus release and verification dates.
   Changing the reporting month clears all four values and dates to prevent
   stale comparisons. Confirm the source and reuse terms still apply.
3. Select **Preview update**. The preview shows all four prices with their
   reporting months and regenerates the accessible description. It is a data
   preview, not a public-renderer parity receipt.
4. Select **Continue to publish**. The screen saves a CMS draft using the dataset
   version it loaded, then opens Boardwalk's own draft view. Staff finish review
   and publication there with their existing permissions. Saving changes no
   public output. A staff member without the open-draft call sees **Save update**.
5. Boardwalk publishes through its existing dataset approval/refresh path. Confirm
   its successful refresh receipt and the ordinary public Hub's new value. A
   plugin success message or opened dialog does not establish publication.

There is no GitHub data write, feed workflow, tag, merge or site release in these
steps. Adding or updating the software version is a separate operation.

The first editor handles **new monthly releases** for the existing electricity
figure. Corrections, saved drafts, history and review resume in Boardwalk's own
dataset view. The screen reads approved data only; a draft or review in progress
blocks new edits instead of overwriting it. It keeps unsaved values in memory,
locks writes on conflicts or unconfirmed responses, and never retries a write
automatically. Closing the screen loses unsaved entries.

## Local preview

Use Node 22.23.5:

```sh
npm ci --ignore-scripts
npm run demo:cms
```

Open `http://localhost:4174`. The parent fixture frames the built screen from
port 4175 using exactly `sandbox="allow-scripts"`. The screen receives the
author-guide CSP, with no `connect-src`, form, navigation or storage permission
added. A single classic script avoids the extra CORS headers that an ES module
would require in an opaque-origin frame.

The fixture uses invented prices and tab-local state. Its save handler validates
submitted data with the pinned host/schema validators, then saves it in memory.
The host's simulated publication button is a test control, not a production
approval implementation. It proves that a saved draft is distinct from the
published figure. It supplies no staff credentials and writes to no CMS, database
or GitHub repository. The test fixture is excluded from `dist/plugin/`.

The fake host's nonce/load checks are a test harness for this client. They do not
solve or prove the production host's queued-ready/navigation race. Do not deploy
the fixture as Boardwalk's screen bridge.

## Host integration handoff

The screen uses only these documented calls:

| Call                 | What the screen needs                                                                                                                                                               |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `context.get`        | `{ pluginId, version, hostApi, allowed }`; the matching version is `0.2.0`. Controls for unlisted calls stay hidden.                                                                |
| `datasets.get`       | `{ data, state, version }` for `electricity-price`; `data` is the approved release or `null`, never draft content. The version must cover the current draft/approved dataset state. |
| `datasets.saveDraft` | `{ key, baseVersion, data }`; an acknowledged result is enough. This client assumes no mutation-result fields.                                                                      |
| `ui.openDraft`       | `{ key }`; open the host-owned view of the saved draft, with its normal review/publish actions.                                                                                     |
| `ui.resize`          | Optional `{ height }`, bounded by the client to 240–6000 pixels.                                                                                                                    |

The host must bind the plugin key to the existing Boardwalk dataset, check the
active manifest and each staff member's current rights, validate the schema and
electricity profile server-side, and preserve the dataset API's version checks,
transactional history and audit. It must return only approved public data and
the documented reply fields, never forward the full `cmsDatasets.get` response
with working drafts or staff identity. Saving a draft must not publish.

The client sends one nonce-bearing ready message and accepts a port only from
`window.parent`. Every later call uses that port. Replies are matched to unique
request IDs; timeouts never replay writes. Host errors produce bounded local
messages rather than displaying private diagnostics. A `dataset-changed` event
invalidates the loaded version, keeps the entries and requires explicit recovery.
The host still owns the frame's lifetime, revocation, nonce binding and the
navigation-race proof required by its contract.

This is the same reusable host boundary future plugins need; there is no Data
Hub-specific privileged endpoint, browser credential, direct database connection
or direct publication authority in the screen.

Before live acceptance, the host needs a trusted build/review for this exact
software commit, admin approval for the added permissions, a connected approved
electricity dataset, and a published Hub figure bound to its latest approved
release. Then demonstrate a real CMS save, CMS publication, successful refresh
receipt and public readback without any data commit or site release. These steps
remain unverified, and this change enables no production feature or workflow.

## Source links and later figures

This increment supports manual input. Source-link import is tracked in
[#19](https://github.com/sanchezbrent/boardwalk-data-hub/issues/19).
It does not fetch a pasted EIA link. A
sealed screen cannot fetch external sources, and the dated API exposes no source
import call. A later link importer needs a separately reviewed, allowlisted
server-side reader that returns a candidate and its source evidence for preview.
Do not simulate an import, fetch arbitrary user URLs or route manual updates back
through GitHub to fill that gap. The other 17 figures need their own typed profiles.

## Checks and changed tests

New unit tests check host-valid release construction, matched NJ/U.S. observations,
date ordering, metadata preservation, input rejection and RPC lifetime/error
handling. New browser tests exercise the actual built classic script in the sealed
cross-origin frame: save and CMS handoff, no public change on save, capabilities,
empty/existing drafts, conflicts, dataset events, failed dialog recovery, nonce
failure, frame reload, keyboard focus, narrow layout, reduced motion and axe.

Existing feed tests change their expected manifest permissions and exact artifact
file list because this version intentionally adds one editor. Their assertions
still enforce the complete permission set, deterministic bytes, no experimental
adapter/server or test fixture in the artifact, and refusal of unexpected access.
No source-validation, approval, audit or workflow assertion is removed or relaxed.
The schema and vendored validators are unchanged. The host pin advances only for
the guide's corrected optional-feed address, with an added destination assertion;
the former address and development address are explicitly refused. Live host security proof,
public rendering/export parity and production publication are not claimed.
