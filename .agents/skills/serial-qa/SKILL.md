---
name: serial-qa
description: Run local project checks on the shared machine.
---

# Serial Qa

Use this procedure when the task matches the description. Inputs are the user request, applicable repository instructions and the relevant source and documentation. Respect narrower user scope and existing contracts.

1. Select the smallest relevant checks from `README.md` and `docs/testing.md`; inspect scripts for internal `newPage()` concurrency before execution.
2. Use at most one active test page across processes. A single Playwright worker alone does not guarantee this; adapt the execution if a script opens pages concurrently.
3. Start only the temporary server needed for the check. Close every page, browser and server in `finally`, including on errors; do not stop unrelated processes.
4. Record commands, concise logs, reproducible failures and skipped coverage.
