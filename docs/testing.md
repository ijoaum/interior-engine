# Testing

## GitHub Actions

[Interior Engine tests](../.github/workflows/tests.yml) runs on feature-branch pushes, pull requests and manual dispatches; the Pages workflow calls it for `main`, and the release workflow calls it for published releases. The single Ubuntu job uses Node 24, `npm ci` and Playwright Chromium. It checks source and model contracts before starting a loopback server for the serial random, browser and lighting-model suites. The model smoke test renders four fixtures, not the entire catalog.

The test job retains no Git checkout credentials and grants only read access to repository contents; separate Pages and release jobs publish the tested artifact with their respective scoped permissions. A newer run in the same workflow and ref or pull request cancels its predecessor. A push to a branch with an open pull request can still start separate push and pull-request runs; each run contains one job. For a public fork, GitHub may require maintainer approval for workflow runs.

The job runs checks in order and stops after the first failed step. Failures appear in the failed step log and job summary; a browser-step failure also prints the local HTTP server log. The server is stopped when that step exits. Cancellation or runner termination can prevent the summary or cleanup from completing, although the hosted runner is disposable.

The workflow installs the locked dependencies and Chromium, validates the source and model contracts, builds the staged site and runs browser checks against it with `SITE_DIR=dist`. Consult the workflow for its current command order. The build runs model optimization and its check; generated optimized models and `dist/` are ignored artifacts, not files to commit. The catalog is authored in `assets/models/catalog.json`.

CI covers Chromium on Ubuntu, not other browser engines, operating systems, physical mobile devices or every model. Screenshots and other visual output still require human inspection.

## Local checks

Run commands from the repository root with Node 24. `npm start` serves the source site with the model mapping; it does not need dependency installation. For publication checks run `npm run build:site`, then `npm run preview` to serve `dist/`. Browser suites use Playwright and Chromium; install dependencies with `npm install` and `npx playwright install chromium`. Start `npm start` in a separate terminal when the selected test needs the site at port 8123. Tests that start their own server should not require a second one.

| Area                                | Smallest relevant check                                                                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source and compatibility contracts  | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run test:contracts`                                                                                                          |
| Model registration and visuals      | `npm run assets`, then `npm run test:models`; pass IDs after `--` to restrict the visual run. For optimized output also run `npm run models:optimize` and `npm run models:optimize -- --check` |
| Procedural layouts and placement    | `npm run test:random` and the affected generator test                                                                                                                                          |
| Standalone mobile route             | `npm run test:mobile`; also inspect touch controls, tutorial, map, floor transitions and recovery on physical devices when available                                                           |
| Interior sunlight and windows       | `npm run test:window-lighting`; also included once in `npm run test:screens`                                                                                                                   |
| UI, game, walls, app, cache and GLB | `npm run test:screens` or the corresponding individual test                                                                                                                                    |
| Compatibility changes               | Saved-project compatibility, path and ID resolution, offline update, Workers, and deployment under `/interior-engine/`                                                                         |

Individual browser and generation tests are flat files in `tests/`; contract tests are in `tests/contracts/`. Choose the matching area (rooms, openings, houses, floors, buildings, generator, city block, game, neighborhood, walls, app, cache or GLB validation). Keep browser runs serial on shared hardware, use one page at a time and close pages, contexts, browsers and servers in `finally`, including on failure. Do not assume a full suite ran when only an individual check did.

For window-lighting changes, compare sun-facing and shaded exterior windows at different sun angles with walls full height and lowered by the camera. Check window height, glass doors, the sun-independent dim readability floor, optional additional shadows, and that environment effects and shafts are not uniform indoors. The directional calculation is an approximation, not global illumination.

For renderer changes, run `node tests/app.cjs` for installation and offline startup, and `npm run test:visuals` for advanced effects and shader errors. The app test starts its own server. The visuals test uses the site on port 8123. Run them serially.

For a renderer lifecycle smoke check, let the editor settle, trigger a redraw by interacting with the scene or resizing, then enter and leave the neighborhood and repeat. Verify that the city keeps animating while active, stops when closed, and the editor redraws on return. Compare the same scene and settings with post-processing enabled and disabled, including after a drawing-buffer resize. To check an installed update, load the staged release over an existing installation, wait for the updated service worker to take control, then reload offline.

Generated outputs and screenshots belong in `output/`; inspect visual evidence, not just exit codes. Compare deterministic outputs with fixed parameters and unchanged catalog, and check placement, clearances and openings. Report environment, commands, failures and skipped checks.

In both game entry points, verify that `#jlightmode`, `controls.lightMode()` and `controls.estado().lightMode` report the same mode on the street and indoors. With no saved preference, expect `manual`. Set a room to 50%, choose `auto`, and walk between rooms to check that only the occupied room is lit. Choose `always` from the street, enter a building and change floors to check that every room on the active floor lights up. Return to `manual` and check that the prior 50% level comes back. Verify that using a switch, fixture or dimmer returns to `manual`, and that the selected mode survives reload. Repeat room transitions on `celular.html` with **Visual** left at **Desligada** to cover the fallback renderer.

For shadow culling, compare a fixed upper-floor scene before and after a camera turn. Include an off-camera caster whose shadow crosses a visible surface and another whose shadow stays off-camera. Confirm that the first shadow stays visible and use shadow diagnostics to check that unnecessary off-camera work is skipped. Repeat with reflections enabled and inspect shadows visible only in a reflection. Include a moving character and a door opening across the edge of the view.

Mobile automation does not establish physical-device performance, touch behavior across browsers, or loading times. Record browser, device and viewport for manual checks. When regenerating mobile layouts with `npm run generate:mobile-floors`, serve the source site on port 8123 and inspect the resulting `site/data/mobile-floors/` changes. Verify the standalone route separately from the editor and check the staged site when release coverage is needed.

For standalone visuals, check that a fresh unsaved session starts at **Desligada** without loading the visual registry, then open **Visual** from the menu and exercise every preset and individual effect, including opt-in heavy modes. Check that the menu closes, settings survive reload under `bairro-visual-v1` without changing editor preferences, and valid URL overrides restore after startup without opening the panel. Exercise **Otimizar para celular** and automatic resolution independently, recording the effective resolution and DPR rather than assuming a renderer cap.

On representative physical devices, compare startup, building entry and sustained play after warm-up; record device, browser, viewport, preset, FPS and frame intervals, session duration and thermal conditions or throttling. Automated and emulated runs do not establish real-device benchmarks.
