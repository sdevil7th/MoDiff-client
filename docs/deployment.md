# Build And Deployment

This guide covers production client builds and integration with the MoDiff backend. It does not turn MoDiff into a hardened public service. The supported default is a trusted, local, single-user deployment on `127.0.0.1`.

## Build Requirements

Use the locked toolchain from the repository:

- Node.js `24.12.0` from `.nvmrc`
- npm `11.6.2`
- dependencies installed with `npm ci`

Build from the client root:

```bash
npm ci
npm run check
npm run release:assets:gate
```

The checked-in `src/studio/templateAssetSource.json` must be in `huggingface` mode
with a public Dataset repository, an immutable 40-character commit SHA, and a
verified asset-set identity before producing a release. Run
`npm run release:assets:gate` to preflight the checked source, build, compare
the build's emitted source identity with that checked source, and reject any
bundled Gallery payload. `npm run test:asset-storage` remains the lightweight
unit/contract gate and deliberately permits local mode during migration and
offline development.

The build command runs TypeScript project compilation and Vite. Its output is written to `dist/` and includes:

- `index.html` and `favicon.ico`
- bundled JavaScript, styles, fonts, and brand assets under `assets/`

The source release build must not contain `dist/template-gallery`. The MoDiff
installer subsequently downloads the exact pinned Dataset, verifies every
SHA-256 digest, and performs a local-mode client build into the backend's
`web/template-gallery`. Normal installed-app reads are therefore same-origin
disk reads rather than Hub requests. See
[Template Gallery asset storage](template-gallery-assets.md).

`dist/` is generated and ignored by Git. Do not commit it to the client repository.

Release qualification fingerprints the backend's actual installer inputs:
`pyproject.toml`, `modiff/compatibility/accelerators.v1.json`, and every profile
requirements file named by that manifest. Native CPU, CUDA and XPU setup uses
the committed `uv.lock` with the selected accelerator extra; Apple Silicon uses
the native default. Specialized AMD setup retains its reviewed direct-wheel
profile. The release fingerprint currently covers the declared installer inputs;
record the selected lock resolution and installed versions with live evidence
rather than treating an installer fingerprint as proof of a runtime installation.

Before starting the long-running template qualification campaign on a clean
host, refresh its plan and verify every selected template's exact immutable
model and LoRA receipt against the running app's cache. Also verify every
byte-pinned default image, video, and audio input from the installed Template
Gallery payload:

Restart the backend worker after the final backend-source edit and before the
first qualification run. Confirm that `/health` includes a non-null
`backend_source` process-start claim. Do not edit `main.py`, `pyproject.toml`,
or files below `modiff/`, `modules/`, or `utils/` while a qualification run is
active. The capture runner compares the worker's startup claim with complete
before/after inventories and will reject a missing or stale worker claim;
restarting only the frontend is insufficient. Historical V2 receipts without
this worker attestation require a fresh run and cannot be upgraded from the
current checkout.

The release candidate report splits verified standalone executions into
`alreadyReleaseEligible` and `awaitingReleaseEligibility`. The first group
is already included in the eligible workflow total. The second group still
needs the release evidence listed against each workflow.

```bash
npm run release:qualification:run -- \
  --dry-run \
  --check-app-readiness \
  --check-download-idle \
  --check-input-readiness \
  --batch-by-model-family \
  --server http://127.0.0.1:8088
```

The app readiness check is read-only, accepts only an uncredentialed loopback
origin, and fails if a required repository or revision is absent, incomplete,
not installed, or marked for repair. The download-idle check uses the app's
bounded status receipt and blocks while any model transfer or Template Gallery
installation is active or reserved. The three readiness flags opt a dry run
into their respective checks. A real campaign requires all three checks even
when the flags are omitted, repeats exact model-cache, download-idle, and input
readiness for every model-family group before submitting its first graph, and
the Gallery runner repeats download-idle immediately before every selected
template. The input readiness check reads only the selected templates' local
defaults and rejects absent files, links, size or SHA-256 mismatches, unpinned
bindings, and inconsistent asset-manifest records.
A real campaign also acquires one process-owned lock before refreshing or
writing evidence. A concurrent campaign fails before it can replace the first
campaign's state, stale locks are recovered after their owning process exits,
and every state update is atomically replaced on disk. Dry runs do not claim
the lock or write campaign state.
A source-release checkout without the installer-managed Gallery payload is
expected to fail the input check. On an already running source-release app,
open **Setup → Template Gallery assets** and use its app-owned plan/install
action rather than bypassing the app or substituting unverified media. The app
rechecks exact space immediately before downloading, accounts for active model
reservations, and does not delete cached models. Restart after active downloads
finish so the local static route is registered, then rerun the input check. A
successful result proves cache and source-input readiness only; it does not run
a graph, qualify output, approve rights, or publish Gallery media. Remove
`--dry-run` only on the approved qualification host when the campaign's
long-running model execution is intentional.

When resolving a template's byte-pinned default inputs, the Gallery runner
prefers the selected backend's `web/template-gallery` installation. A restored
`public/template-gallery` copy in the client checkout is only an offline
fallback; it must not shadow the backend under qualification. The existing
byte/hash and download-readiness checks still apply.

The all-94 catalog inventory uses discovery schema version 2. Its
`relatedEvidencePaths` and `workflowsWithRelatedEvidenceCount` fields locate
JSON files containing exact workflow/admission identities, including failed or
historical files. They do **not** establish current execution, model, resource,
output-quality or publication qualification. Supply `--hierarchy-audit` to use
the compiled hierarchy depth instead of the shallower catalog source paths.

## Inspect The Build

For a static client-only inspection:

```bash
npm run preview -- --host 127.0.0.1 --port 4173
```

This confirms that built assets load, but it is not a full MoDiff runtime test. Registry, file, queue, websocket, model, and generation behavior still require a compatible backend.

The accepted Redux recipe, generic encoding presets and recovered Moonflower
inputs measure 505922/684410/346546 gzip bytes for the largest startup chunk,
startup total and deferred total, versus 505304/683793/346215 previously. The
ceilings add only the measured 618/617/331 bytes and retain 248/246/122 bytes of
headroom. All 95 JavaScript assets and four startup/91 deferred memberships are
unchanged; only `studio-templates.js` and `operation-authoring-tools.js` differ
after import-URL normalization. Dependencies, loading/minifier rules and the
independent 64 KiB deferred chunk cap remain fixed.

Strict optional media-evidence persistence adds 1026/1026/66 gzip bytes to the
largest startup chunk, startup total and deferred total, respectively:
506948/685436/346612 versus 505922/684410/346546. The measured ceilings preserve
248/246/122 bytes of headroom. Only `studio-templates.js` differs after versioned
import URL normalization; all 95 JavaScript assets and four startup/91 deferred
memberships remain unchanged. Dependencies, build/loading rules and the separate
64 KiB deferred chunk cap are unchanged.

Run the bundle budget after changes that affect dependencies or code splitting:

```bash
npm run bundle:check
```

Node-local audio dispatch history and the approved retained Schnell asset measure
498243/676733/336133 gzip bytes for the largest startup chunk, startup total and
deferred total, versus 498146/676633/336052 in the closed 38-template build. The
ceilings add only the measured 97/100/81 bytes, retaining 12/15/63 bytes of
headroom. All 119 assets and four startup/90 deferred memberships are unchanged.
Only `studio-templates.js` and the immutable asset descriptor differ after import
URL normalization. Dependencies, loading/minifier rules and the independent
64 KiB deferred chunk cap remain fixed.

Required media loaders in fresh video drafts measure 673303 gzip bytes of startup
JavaScript, with a 494816-byte largest chunk and 329249 deferred bytes. Startup
growth is 13/10 bytes; ceilings become 673314/494824 with the same 11/8 bytes
of headroom. Deferred caps, dependencies and build rules remain unchanged. Only
`DeveloperWorkflowLauncher.js` changes after URL-version normalization; the same
94 JavaScript asset names retain their loading membership.

Versioned video task observations measure 673290 gzip bytes of startup
JavaScript, with a 494806-byte largest startup chunk and 329066 deferred bytes.
The measured startup growth is 52/57 bytes over the preceding video build;
ceilings become 673301/494814, retaining 11/8 bytes of headroom. Both deferred
caps remain unchanged. The same 94 JavaScript asset names retain membership;
only `studio-templates.js` changes after URL-version normalization. Dependencies,
chunk rules, minifier and identity checks remain unchanged.

The versioned FLUX3 prompts, scoped image receipts and protected-PNG template
authoring measure 672742 gzip bytes of startup JavaScript, with a 494259-byte
largest startup chunk and 328069 deferred bytes. Compared with the accepted
hydration build, aggregate growth is 1047/1051/1043 bytes respectively. The
ceilings are 672753/494267/328312, retaining 11/8/243 bytes of headroom. Four
startup assets retain their loading membership; deferred assets grow from 89 to
90 with a template-authoring facade. Dependencies, minifier, eager loading
boundaries, graph/media/identity validators and the independent 65536-byte
deferred chunk cap stay fixed. These are aggregate measurements, not per-module
attribution. The following measurements remain historical.

The save/read hydration ownership fix measures 671695 gzip bytes of startup
JavaScript, with a 493208-byte largest startup chunk and 327026 deferred bytes.
Compared with the accepted authored-device import, immutable Model Install and
workspace checkpoint build, the measured aggregate startup growth is 36 bytes,
including 38 bytes in the largest startup chunk. The startup ceilings are 671706
and 493216, preserving 11 and 8 bytes of headroom. Both deferred ceilings remain
unchanged at 327269 aggregate and 65536 per chunk. The same four startup and 89
deferred assets keep their loading membership; all deferred bodies match after
versioned URL normalization. The 107-byte deferred decrease reflects versioned
import compression. These are aggregate build measurements, not per-module
attribution. Dependencies, chunk rules, minifier and identity validators stay
fixed. The following measurements remain historical.

The reviewed authored-device import, immutable Model Install and page-owned
workspace checkpoint changes measure 671659 gzip bytes of startup JavaScript,
with a 493170-byte largest startup chunk and 327133 deferred bytes. Compared with
the accepted 9ff client, the measured growth is 1651 startup bytes, 1649 largest-
chunk bytes and 156 deferred bytes. The startup ceilings are 671670 and 493178,
retaining 11 and 8 bytes of headroom. Both deferred ceilings remain unchanged at
327269 aggregate and 65536 per chunk. The same four startup and 89 deferred
assets keep their loading membership; dependencies, chunk rules, minifier and
identity validators stay fixed. The following measurements remain historical.

The Windows saved-form and service-cache follow-up measures 669945 gzip bytes
of startup JavaScript, with a 491457-byte largest startup chunk and 327044
deferred bytes. Relative to the earlier 28 October candidate, the measured
aggregate increases are 650 startup bytes, 643 largest-chunk bytes and 334
deferred bytes. All 89 deferred bodies are identical after normalizing versioned
URLs; their compressed-size difference comes from the changed version strings.
Current ceilings are 669956, 491465 and 327269 bytes respectively, preserving
11, 8 and 225 bytes of headroom. The same four startup and 89 deferred assets
keep their loading membership; dependencies, chunk rules, minifier settings,
validators and the 65536-byte per-deferred-chunk ceiling stay fixed.

The earlier 28 October Windows candidate measures 669295 gzip bytes of startup
JavaScript, with a 490814-byte largest startup chunk and 326710 deferred bytes.
The Block/checkbox/default/readiness correctness fixes and reviewed Vite
8.1.4 → 8.1.6 security update add 498 aggregate startup bytes and 322 bytes to
the largest startup chunk versus the last accepted build. Allow only those
measured increases: its ceilings are 669306 and 490822 bytes, retaining
11 and 8 bytes of headroom. The same four startup and 89 deferred assets keep
their loading membership; chunk rules, minifier settings and validators stay
fixed. Its deferred limits are 326935 bytes aggregate and 65536 bytes per chunk.
The earlier measurements below describe their historical checkpoints. The
original failed measurement remains evidence for its original source and limits.

That gate also checks emitted module identity: static imports, dynamic imports
(including minified backtick strings), and preloads must use one versioned URL
per module. Duplicate URLs create independent workflow stores and can break
portable export. Shared Lucide dependencies initialize in `graph-vendor` so
lazy panels cannot capture undefined icons through an entry-chunk cycle. The
earlier startup graph ceiling was 642816 gzip bytes, with a 464512-byte largest startup
chunk. The reviewed media-migration build measures 642098 startup bytes and
463792 bytes for its largest startup chunk. Model-change planning and
right-panel forms remain lazy. Preserving one declared media source across
new required inputs adds 746 deferred gzip bytes, from 267236 to 267982;
the source-label follow-up adds another 588 bytes and the reviewed deferred
aggregate ceiling at that stage was 268800 bytes. The existing
65536-byte deferred-chunk ceiling and dependencies stay fixed. Test cold
panel startup, native portable import/Save/export, and browser resource URLs
on the built app.

The combined Windows and Linux recovery, checkpoint, preview and complete-scope
Auto fixes measure 642639 startup bytes, a 464333-byte largest startup chunk and
268989 deferred bytes after sharing normalized attention/progress, preview
identities and unique media drivers. These reviewed changes add bounded ceilings
of 512 startup bytes and 256 deferred bytes, making the deferred ceiling at that stage
269056 bytes. Earlier failed measurements remain failures for their original
source and limits. No dependencies, lazy boundaries or deferred-chunk limit change.

Bounded optional-runtime status polling then adds visible last-progress errors,
eight-failure transient recovery and explicit status-only retry in the existing
lazy workspace. Its reviewed upstream build adds 457 deferred bytes and allows
512 bytes. Preserve that allowance alongside the Windows allowance:
268800 + 256 + 512 = 269568 deferred bytes. The combined build measures 642643
startup bytes, a 464336-byte largest startup chunk and 269414 deferred bytes.
The startup ceilings remain 642816 and 464512 bytes, and the individual deferred
chunk ceiling remains 65536 bytes. Dependencies and loading boundaries stay fixed.

Declared text/JSON Gallery previews, original-file downloads and Session JSON
classification reuse the existing text viewer, Previous formatter and export path.
Together with captured-null and declared-family preservation, their measured build
adds 915 deferred gzip bytes, from 269414 to 270329. A bounded
1024-byte aggregate allowance makes the ceiling 269568 + 1024 = 270592 bytes.
Startup measures 642694 bytes and the largest startup chunk 464387 bytes; their
ceilings remain 642816 and 464512, and the deferred chunk ceiling remains 65536.
No dependency or loading-boundary change is included in this allowance.

The subsequent Linux update adds exact experimental full-image recipe metadata
and reviewed terms, backend-bound Custom prerequisites, and non-JSON transient
HTTP status recovery. Preserve its bounded allowances alongside the Windows
fixes: startup 642816 + 1536 = 644352 bytes; largest startup chunk
464512 + 1536 = 466048 bytes; deferred aggregate
268800 + 512 + 256 + 1024 + 128 + 2048 = 272768 bytes. The shared 512-byte
optional-runtime polling allowance is counted once. The combined build measures
644101 startup bytes, a 465794-byte largest startup chunk, and 272590 deferred
bytes. The largest deferred chunk is 36508 bytes against the unchanged 65536-byte
ceiling. Dependencies and loading boundaries remain unchanged; the new recipe
cards are editorial illustrations with unverified examples, not generated-output,
Auto, hardware-fit or Gallery qualification.

When updating selected loader field metadata, regenerate the paired
`BlockDefinitionV2` catalog and frontend identity pins together. This metadata
must not rewrite saved instance values, prompts, wiring, or layout. Deploy only
after active runs finish, restart the worker, and compare the served bundle's
hash with the tested build.

## Copy The Build Into The Backend

The selected LTX/Wan video stages and retained finishing branches measure
494749/673238/329380 gzip bytes for largest startup/startup total/deferred total,
against the preceding 494455/672941/328233. The measured allowance is 294/297/1147
bytes, retaining 8/11/79 bytes of headroom. The four startup and 90 deferred asset
members, dependencies, loading boundaries, minifier and independent 65536-byte
deferred chunk ceiling remain fixed.

The MoDiff backend serves the integrated application from its `web/` directory. Replace generated client content, but preserve backend/user-owned content that is not produced by this client checkout.

PowerShell example from `MoDiff-client`. `robocopy` exit codes below 8 are
success:

```powershell
npm run build
$backend = Resolve-Path '..\MoDiff'
robocopy .\dist "$backend\web" /MIR /XD user
if ($LASTEXITCODE -ge 8) { throw "Client mirror failed with exit code $LASTEXITCODE" }
if (Test-Path "$backend\web\template-gallery") { throw 'Remote build unexpectedly contains Gallery assets.' }
```

Bash example from `MoDiff-client`:

```bash
npm run build
backend="$(cd ../MoDiff && pwd)"
rsync -a --delete --exclude '/user/' dist/ "$backend/web/"
test ! -e "$backend/web/template-gallery"
```

Before running either example, verify that the resolved backend path is the intended checkout. Do not delete the entire backend `web/` directory: a deployment may contain backend-owned or user-provided content such as `web/user/` custom fields.

These manual commands create the lightweight source-release build. The normal
backend `install.sh` / `install.ps1` flow instead verifies or downloads the
complete Gallery before building, bundles it into `web/template-gallery`, and
fails installation if that exact snapshot cannot be prepared.

## Run The Integrated Build

Start the managed backend from its repository:

```bash
./run.sh
```

On Windows use `.\run.ps1`.

Then open `http://127.0.0.1:8088/`. The backend should serve the client and API/websocket routes from one origin.

Verify at least:

```bash
curl -fsS http://127.0.0.1:8088/ > /dev/null
curl -fsS http://127.0.0.1:8088/health > /dev/null
curl -fsS http://127.0.0.1:8088/nodes > /dev/null
curl -fsS http://127.0.0.1:8088/runtime/status > /dev/null
```

Also load the UI in a browser, confirm the websocket connects, create a
lightweight graph, and open Gallery. In browser network tools, verify its
manifest, an image, audio, video, and a default input resolve from the expected
public Dataset commit without authentication; no request may use `main`.

## Separate-Origin Hosting

Development normally uses the Vite proxy. A production build normally uses backend same-origin hosting. If you intentionally host the client and backend on different origins:

1. Build with `VITE_SERVER_ADDRESS` set to the complete backend origin.
2. Configure backend HTTP CORS for only the intended client origin.
3. Configure websocket origin checks and the correct `ws://` or `wss://` path.
4. Terminate TLS before sending prompts, media, or workflow metadata over a network.
5. Add authentication and authorization outside the current application.
6. Restrict filesystem endpoints, upload size, request rate, and model/custom-module administration.

MoDiff does not currently provide the authentication boundary required for an internet-facing multi-user service. Binding the backend to `0.0.0.0` without compensating controls can expose local files, uploaded media, generated outputs, model operations, and graph execution.

## Release Checklist

Before publishing a client/backend pair:

1. Run `npm ci`, `npm run check`, and `npm run check:ui` in the client.
2. Run `npm run test:asset-storage`, `npm run gallery:verify`, and
   `npm run gallery:coverage` if Gallery metadata or content changed, then run
   `npm run release:assets:gate` for every release build.
3. Build and copy the client into the exact backend revision being released.
4. Run the backend test and preflight commands documented by that backend revision.
5. Start the integrated backend from a clean process and verify the endpoints above.
6. Confirm the built bundle contains no personal paths, credentials, private repository URLs, or stale product names.
7. Confirm the pinned public Dataset manifest is anonymously readable, every
   referenced file matches its SHA-256, and published provenance is redacted.
8. Confirm user/custom files in `web/` were not deleted by the sync.
9. Document which model paths were mocked, schema-validated, or live-run; do not collapse those proof levels into one support claim.
10. Keep the server on localhost unless the deployment has the controls listed under separate-origin hosting.

### Fresh example stage layout cost

The fresh Example opener, shared whole-pipeline Model Setup/Generate boundaries,
measured layout, bounded media previews and utility history labels measure
507459 bytes for the largest startup chunk, 685944 total startup bytes and
349238 deferred bytes (gzip level 9). The packaged baseline measured
506948/685436/346612. The budgets add exactly the measured 511/508/2626-byte
cost, retaining 248/246/122 bytes of headroom. There are four startup and 92
deferred JavaScript assets: two lazy presentation modules were added and the
former operationScope chunk was folded into the authoring graph. No dependency,
minifier or build rule changed; the individual deferred chunk cap remains
65536 bytes. Native graph identity and browser layout checks remain separate
from model execution and release qualification.

The subsequent whole-task import recovery and historical creator compatibility
checks measure 507641/686124/349257 bytes. They fit the same ceilings, leaving
66/66/103 bytes of headroom; this follow-up does not raise a budget.

Native legacy field preservation, the pure Block movement boundary, scoped
preview history and approved MiniMax showcase curation measure
507642/686129/349717 bytes. The startup ceilings and 65536-byte individual
deferred ceiling remain unchanged. The aggregate deferred allowance adds exactly
the measured 460-byte increase, retaining 103 bytes of headroom. All 96 JavaScript
assets, four startup paths, dependencies and build/minifier rules are unchanged.

Scoped native signal refresh and first-frame measurement readiness measure
510482/688967/349744 bytes (largest/startup/deferred gzip), versus the v16
510207/688694/349905 baseline. Add only the measured 275/273 startup bytes,
retaining the existing 64/60 bytes of headroom. Deferred ceilings, all 96
JavaScript assets, four startup/92 deferred memberships, dependencies and build
rules stay fixed. Incompatible attention backends remain rejected; no model,
resource, consent or qualification guard is relaxed by these UI changes.

The December Studio interaction update measures 594493 gzip bytes for the
largest startup asset, 776525 across the four startup assets, and 401464
across the 99 deferred assets. The paired prior package measured 594149,
776181 and 400523 bytes. The budgets account for those measured increases
of 344, 344 and 941 bytes. They retain 136, 147 and 5 bytes of headroom,
respectively. The largest deferred asset is 42527 bytes against the existing
65536-byte limit.

## Custom authoring workspace

The editor, examples, sample report and management views load on demand.
On the paired production build, total startup JavaScript goes from 778627
to 779485 gzip bytes, including source readiness, wired fallbacks and
recovery entry points. The largest startup chunk goes from 596447 to 597254
bytes. Deferred JavaScript goes from 438562 to 448468 bytes. The startup
budgets retain their earlier headroom. Deferred code fits the initial
workspace budget with 502 bytes remaining. The 64 KiB individual deferred cap,
startup membership checks and cache-version rules remain in force.

## Release acceptance and private previews

Use `npm run check:acceptance` with the paired backend, the frozen receipts and
the verified Gallery materialized locally. GitHub's source-only check cannot
replace this gate. Keep the evidence outside Git.

- `npm run gallery:verify` validates reviewed historical entries against their
  own frozen recipes. It still validates all current media. Use
  `npm run gallery:verify:current` to diagnose drift against today's catalogue.
- `npm run gallery:coverage:check` verifies the current release contract first.
  It reports public files, private reviews, withheld previews and uncovered
  recipes separately. A queued job, a stale receipt, or a missing public file
  cannot fill a gap. Never publish a private receipt or its media to repair it.
- For a retained 3D turntable, both validators require its native dimensions,
  frame count, cadence and decoded hash. Ordinary video thresholds still apply
  to all regular motion examples.
