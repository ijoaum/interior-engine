# Testing

## GitHub Actions

[Interior Engine tests](../.github/workflows/tests.yml) runs on pushes except `gh-pages`, pull requests and manual dispatches. The single Ubuntu job uses Node 24, `npm ci` and Playwright Chromium. It checks source and model contracts before starting a loopback server for the serial random, browser and lighting-model suites. The model smoke test renders three fixtures, not the entire catalog.

The workflow requires no secrets, retains no Git checkout credentials, grants only read access to repository contents and does not deploy. A newer run in the same workflow and ref or pull request cancels its predecessor. A push to a branch with an open pull request can still start separate push and pull-request runs; each run contains one job. For a public fork, GitHub may require maintainer approval for workflow runs.

The job runs checks in order and stops after the first failed step. Failures appear in the failed step log and job summary; a browser-step failure also prints the local HTTP server log. The server is stopped when that step exits. Cancellation or runner termination can prevent the summary or cleanup from completing, although the hosted runner is disposable.

The CI commands, in order, are:

```sh
npm ci
npm run lint
npm run typecheck
npm run format:check
npm run test:contracts
npm run assets
npm run models:optimize -- --check
git diff --exit-code -- site/models/catalog.json site/optimized-models/index.json
npx playwright install --with-deps chromium
python3 -m http.server 8123 --bind 127.0.0.1 -d site
# With the server running, in another terminal:
npm run test:random
npm run test:screens
npm run test:models -- il-abajur-de-linho,il-interruptor,il-quadro-de-luz
```

Stop the local server after those commands. CI covers Chromium on Ubuntu, not other browser engines, operating systems, physical mobile devices or every model. `npm run assets` can modify the catalog; the subsequent diff checks the two named tracked files against the checkout, not untracked files or every generated artifact. Screenshots and other visual output still require human inspection.

## Local checks

Run commands from the repository root. Browser suites use Playwright and Chromium; install dependencies with `npm install` and `npx playwright install chromium`. Start `npm start` in a separate terminal when the selected test needs the site at port 8123. Tests that start their own server should not require a second one.

| Area | Smallest relevant check |
|---|---|
| Source and compatibility contracts | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run test:contracts` |
| Model registration and visuals | `npm run assets`, then `npm run test:models`; pass IDs after `--` to restrict the visual run |
| Procedural layouts and placement | `npm run test:random` and the affected generator test |
| UI, game, walls, app, cache and GLB | `npm run test:screens` or the corresponding individual test |
| Compatibility changes | Saved-project compatibility, path and ID resolution, offline update, Workers, and deployment under `/interior-engine/` |

Individual browser and generation tests are flat files in `tests/`; contract tests are in `tests/contracts/`. Choose the matching area (rooms, openings, houses, floors, buildings, generator, city block, game, neighborhood, walls, app, cache or GLB validation). Keep browser runs serial on shared hardware, use one page at a time and close pages, contexts, browsers and servers in `finally`, including on failure. Do not assume a full suite ran when only an individual check did.

Generated outputs and screenshots belong in `output/`; inspect visual evidence, not just exit codes. Compare deterministic outputs with fixed parameters and unchanged catalog, and check placement, clearances and openings. Report environment, commands, failures and skipped checks.
