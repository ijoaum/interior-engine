---
name: pages-release
description: Prepare or verify an authorized static Pages release.
---

# Pages Release

Use this procedure when the task matches the description. Inputs are the user request, applicable repository instructions and the relevant source and documentation. Respect narrower user scope and existing contracts.

1. Confirm authorization, target, version and rollback procedure; review the staged `dist/` publication contents and the release workflow in `docs/guides/optimizing-models.md`.
2. Verify paths and references under the deployment subpath, including imports, workers, assets, manifest and service worker scope; check clean install and old-cache update where applicable.
3. Compare published bytes or hashes against the intended artifact, and verify the deployed version and offline behavior.
4. Report the release URL, version, evidence, rollback and any gaps. Close temporary pages and servers; do not publish without authorization.
