# Contributing

Use Node 22.23.5 and `npm ci --ignore-scripts`. Work on a feature branch, then
run `npm run check`, `npm run test:browser` and `npm run pack:check`. Install the
browser once with `npx --no-install playwright install chromium`.

PRs need passing `ci` and `codeql` checks and CodeQL results without high/critical
security findings or error-level alerts. Reviews are welcome and CODEOWNERS
requests maintainer attention, but formal approval, renewed approval on push,
resolved conversations and an up-to-date branch are not required. A maintainer
with write access must manually squash-merge; auto-merge is disabled. Public PRs
and reviews grant no merge permission. Grant write access only to trusted
maintainers. Main's deletion and force-push protections have no bypass actors.
The rulesets must be applied in GitHub; checked-in JSON alone does not enforce them.

Changes to a public schema, protocol, trust boundary or public renderer need a
compatibility note and focused failure cases. During 0.x, minor releases may break
consumers; pin an exact version and update host and plugin together after review.
Preserve the NJ PBS MIT notice for adapted source. Editorial data and branding are
not covered by the code license. Production deployment and activation are separate.
