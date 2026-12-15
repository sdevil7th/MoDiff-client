# Troubleshooting

Use this guide for local development and integrated client/backend failures. Start with concrete process, port, endpoint, and preflight evidence; a browser tab being open does not prove that either server is healthy.

## Collect A Minimal Diagnostic Snapshot

Record the following without including tokens, prompts, private media, or full local paths in a public issue:

- Operating system and architecture
- Node and npm versions
- Python version and backend revision
- Client revision
- Frontend and backend ports
- The failing command and its exit code
- The smallest relevant browser-console or backend-log excerpt
- Whether the issue reproduces with the mocked UI suite or only with a real model

Run:

```bash
node --version
npm --version
git rev-parse --short HEAD
npm run typecheck
```

From the backend environment:

```bash
python -m modiff.preflight --json --check-port 8088 --fail-on-error
```

The launcher also saves its latest report at `artifacts/dev-server-current/backend-preflight.json`. Redact usernames, cache paths, device identifiers, and environment details before sharing it.

## Client Install Problems

The supported client toolchain is defined in `.nvmrc`, `package.json`, and `package-lock.json`.

1. Confirm Node `24.12.x` and npm `11.6.x`.
2. For paired development, run `uv sync --locked` with your accelerator extra in the
   backend, then `npm ci --include=dev` here. The combined development installers remain
   available for specialized profiles. Do not regenerate the npm lockfile just
   to work around an install failure.
3. If the lockfile and manifest intentionally changed together, run `npm install` once as part of that dependency change, review the diff, and return to `npm ci --include=dev` for validation.
4. If native browser installation fails, retry `npx playwright install chromium` and follow Playwright's platform dependency message.

## Backend Path Not Found

The combined launcher looks for the backend in this order:

1. `MODIFF_BACKEND_DIR`
2. sibling `../MoDiff`
3. sibling `../modiff`

Pass the path explicitly when the repositories are elsewhere:

```powershell
.\run-dev.ps1 -BackendPath "C:\path\to\MoDiff"
```

```bash
./run-dev.sh --backend-path /path/to/MoDiff
```

The selected directory must contain the compatible backend checkout and environment, not only a copied `web/` build.

## Different performance between the app and the Gallery runner on Ryzen Linux

The development scripts delegate preflight and startup to the backend's
`scripts/with-runtime-env.sh`. The Gallery runner starts the same Python
supervisor. Both use the installed backend profile to prepare the worker.
If you reuse a Ryzen environment without `modiff-profile.json`, set
`MODIFF_RUNTIME_PROFILE=amd-rocm-linux` and point `ROCM_PATH` at the SDK
matching its Torch wheel. Check `LD_LIBRARY_PATH` for paths to older SDKs.
Restart the backend before comparing runs. An already running worker keeps
its original environment. Check the actual provider in the run details.

## Port Already In Use

The default backend port is `8088`. Vite starts at `5173` and chooses a later free frontend port. On Windows the launcher treats any listener on the requested backend port as an existing backend, so identify it before relying on it.

PowerShell:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 8088,5173 | Select-Object LocalPort,OwningProcess
Get-CimInstance Win32_Process -Filter "ProcessId = <pid>" | Select-Object ProcessId,Name,CommandLine
```

Linux/macOS:

```bash
lsof -nP -iTCP:8088 -sTCP:LISTEN
lsof -nP -iTCP:5173 -sTCP:LISTEN
```

Use `stop-dev.ps1` or `stop-dev.sh` for repository-owned processes. They verify command lines before stopping listeners unless the explicit force option is supplied.

## Frontend Opens But Backend Is Disconnected

Check the backend directly:

```bash
curl -fsS http://127.0.0.1:8088/health
curl -fsS http://127.0.0.1:8088/nodes
curl -fsS http://127.0.0.1:8088/runtime/status
```

Then check the same routes through Vite, using the actual port printed by the launcher:

```bash
curl -fsS http://127.0.0.1:5173/health
curl -fsS http://127.0.0.1:5173/nodes
```

If direct requests work but proxied requests do not:

- Verify `VITE_BACKEND_PROXY_TARGET` was set in the Vite process.
- Remove an old `VITE_SERVER_ADDRESS` from the shell when using the proxy.
- Restart Vite after environment changes.
- Check browser-console websocket errors and mixed-content errors.

If using direct server mode, `VITE_SERVER_ADDRESS` must include the protocol and must point to the backend, not the Vite port.

Browser refresh closes the previous WebSocket and requests. MoDiff cancels the
old health probe and ignores callbacks from that connection; reconnect requires
a successful backend `/health` response. Vite filters only teardown errors tied
to the closed browser socket. Connection refusal, backend resets while the
browser is still connected, and other errors remain visible. If errors repeat,
record the terminal and stack excerpt and check `/health` directly and through
the proxy; a locally served favicon does not prove the backend is ready.

For `Error: write ECONNABORTED`, retain the line immediately before the error and
the bounded stack. Archived Windows examples came from Vite's `ws proxy error`
and `ws proxy socket error` loggers. That identifies a development-proxy path;
the same error text without those prefixes does not establish the same cause.
Integrated production serving does not use the Vite proxy.

If it recurs, record:

- Which terminal emitted it: Vite/Node, backend/Python, supervisor or a tunnel;
  include the process/port identity and exact client/backend revisions.
- The timestamp, startup/refresh/close gesture and whether a task was active.
- The error prefix and bounded stack, with secrets and private paths redacted.
- Direct and proxied `/health` status/body, using the actual configured ports.
  Keep connection refusal and malformed/unready responses visible.

Do not stop or repeat a generation merely to collect this record, attach an
extra socket to its session, or suppress all abort/reset errors. Existing focused
checks can run without models or downloads:

```text
node --test scripts/backend-proxy-lifecycle.test.mjs scripts/websocket-connection.test.mjs
```

MoDiff uses the backend's verified `workerControl` metadata for the supervisor
address. A standalone worker advertises no supervisor, so background queue reads
are skipped. Startup waits up to one second for node/runtime discovery already
in progress, then retains the existing five-second queue restoration bound.
A busy worker or older backend without metadata keeps the trusted loopback
fallback: the adjacent backend port (for example, `8096` → `8097`), or the
explicit build-time `VITE_SUPERVISOR_CONTROL_ADDRESS`. That endpoint must stay
available while the supervised model worker restarts. Temporary health failure
retains the last verified supervisor address; genuine connection failures remain
visible and retries use bounded backoff. Explicit Stop remains immediate.

When using an SSH tunnel, forward both the backend and supervisor ports. For
example, if backend `8088` and supervisor `8089` are forwarded to local `18088`
and `18089`, open `http://127.0.0.1:18088`. The client resolves that verified
adjacent pair through the local tunnel instead of contacting local `8089`.
Development uses the actual backend proxy target, or an explicit
`VITE_SERVER_ADDRESS`, rather than the frontend port. A custom nonadjacent
supervisor mapping requires an explicit loopback
`VITE_SUPERVISOR_CONTROL_ADDRESS` when building or serving the client. An
unresolved mapping makes no supervisor request; Stop can still use the ordinary
backend endpoint. Direct backends retain their advertised custom supervisor
port, and remote or malformed supervisor destinations remain rejected.

## Registry Or Studio Nodes Are Missing

Studio builds from the live `/nodes` registry. A client profile does not create backend support by itself.

1. Restart the backend after installing or changing modules.
2. Confirm `/nodes` contains the module/action named by the readiness issue.
3. Open **Setup** and refresh runtime/capability metadata.
4. Ensure the client and backend revisions are intended to work together.
5. Treat a blocked recipe as a capability mismatch; do not bypass the gate by editing browser storage.

## Model Shows Missing, Repair, Or Access Required

Use **Setup** or **Models** to view the authoritative state:

- **Missing** means the selected runnable artifact is not available in the configured model indexes.
- **Repair** or incomplete state means a cache directory exists but required files are absent or still materializing.
- **Access required** means the upstream repository is gated/private or the current Hugging Face credentials cannot read it.
- A discovered external model folder may remain non-runnable if no backend loader imports that layout.

For gated repositories, accept the model terms on Hugging Face and configure credentials through supported Hugging Face tooling. Never paste a token into an issue, screenshot, workflow export, or tracked `.env` file.

MoDiff handles the backend `huggingface_access_required` code by linking to the
exact repository and offering token setup plus retry. It does not infer access
from an organization name and cannot accept repository terms for the user.

Avoid moving individual Hugging Face blob/snapshot files by hand. Cache structure and immutable revisions are part of artifact validation.

## Download Progress Appears Stuck

Large model downloads can spend time resolving metadata or materializing files without a stable total. Check:

- The active download entry in **Models** or **Setup**
- Available disk space in the configured Hugging Face cache
- Backend log activity
- The reported cache file/byte counts
- Network and Hugging Face access outside the app

Do not start duplicate downloads for the same repository. The client joins matching active installs, and the backend limits concurrent work.

## Run Is Blocked

Read the blocking issues dialog from top to bottom. Common blockers are:

- Backend websocket disconnected
- Empty or invalid graph
- Missing required input image, mask, video, or audio
- Missing/incomplete model artifact
- Auto planner has no proven recipe for the machine
- Backend package or node capability missing
- Graph finalization still applying dynamic field changes

Use Auto for the first known recipe. Switch to Expert only when you intend to diagnose or author an experimental graph.

## Out Of Memory Or Accelerator Failure

1. Stop the active run.
2. Use **Release accelerator cache** when the failure dialog offers it, or call `POST /runtime/gpu_cleanup` on a trusted local backend.
3. Close other accelerator-heavy applications.
4. Retry with a known Auto recipe, smaller spatial/temporal inputs, fewer frames, or a lighter model.
5. Restart the backend if the runtime remains unhealthy.

Cleanup warnings appear with the server's exact reasons. For example, live
offload hooks can retain their disk files even after other caches are released.
A zero released-file count alone does not mean cleanup failed: files may already
have been reclaimed when their owners were released.

An Auto recipe can reduce risk but cannot guarantee success under changing memory pressure. Include the selected model, task, dimensions/frames, and the redacted exception type in a bug report.

## A Run Is Taking Much Longer Than Expected

Check whether the run is progressing before treating it as stalled:

- A changing active phase or node, advancing step counter, websocket task
  updates, backend log activity, or sustained accelerator activity indicates a
  live run.
- A static phase with no heartbeat, log output, resource activity, or task
  update for an extended period may indicate a stalled worker.
- During denoising, multiply the recent time per completed step by the remaining
  steps for a rough estimate. Decode and export still add time afterward.

Interpret the phase shown in Queue:

- **Download/validation** can wait on metadata, network transfer, hashing, and
  Hugging Face cache materialization.
- **Loading/placement** can move many gigabytes before the first step. An
  integrated GPU's shared system-memory capacity is not equivalent to discrete
  local VRAM and can be dramatically slower.
- **Denoising** repeats model inference for the requested steps, frames, or
  temporal windows.
- **Decode/export** converts latents and writes image, video, or audio media;
  high resolution, duration, and local FFmpeg performance matter.

Auto qualifies a runnable resource recipe but does not guarantee a performance
tier. With identical prompts and generation parameters, a later run may be
faster using a qualified pre-quantized artifact, supported attention backend,
compile/cache option, or improved device placement. Applying those changes
requires a pipeline reload and cannot speed up the active run. Do not switch on
an unqualified quantizer or kernel simply because Expert exposes it.

For the initial smoke test, use a lightweight Auto-ready image recipe. If
generation settings may be changed, reduce resolution, steps, frames, or
duration while diagnosing performance. If progress continues, interruption is
a user choice rather than required crash recovery.

## Queue Or UI State Looks Stale

- Refresh **Queue** and **Setup** after confirming the backend is healthy.
- Reconnect the websocket by restarting the client if the connection indicator does not recover.
- Keep separate workflow tabs in mind: attributed run updates do not intentionally overwrite a different active tab.
- Do not clear browser storage until after exporting any workflow you need to keep.

To isolate browser persistence, use a temporary browser profile or clear only this origin's site data. The relevant local-storage keys are `modiff.flow`, `modiff.settings`, and `modiff.studio`. Clearing them does not remove backend-persisted uploads, outputs, models, or workflow files.

## Browser Or HMR Problems

When a development websocket repeatedly disconnects:

- Confirm the Vite port printed by the launcher.
- Disable extensions that intercept local requests.
- Try a clean browser profile.
- Retry in Firefox to separate a Chromium-specific development issue.
- Restart Vite after changing proxy or host configuration.

The mocked Playwright suite uses its own frontend port (`5191` by default) and mocked routes. A passing mocked suite proves UI behavior, not live backend/model health.

## Tests Fail

Run the narrow failing command first, then the full gate:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run test:unit
npm run build
npm run bundle:check
npm run check
```

For Playwright failures, inspect `playwright-report/` and `test-results/`. These directories are generated and ignored by Git. Redact screenshots or traces before sharing when they contain local paths, prompts, or media.

## Asking For Help

Use the public issue tracker for reproducible, non-sensitive problems. Use the process in [SECURITY.md](../SECURITY.md) for vulnerabilities. Include what you expected, what happened, exact reproduction steps, and the smallest sanitized evidence needed to distinguish client, backend, model, and environment failures.
