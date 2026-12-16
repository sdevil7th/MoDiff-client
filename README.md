<!-- Derived from cubiq/Mellon-client@af0c5801f843453a1700733596e99fe6589b2e86; modified by MoDiff. -->

# MoDiff Client

MoDiff Client is the graph-first web interface for the MoDiff generative-media backend. It combines a visual node editor with a guided Studio for image, video, and audio workflows. Users can start from a task or curated recipe, inspect the graph that will run, install required Hugging Face artifacts, follow queue progress, and restore generated outputs as editable workflows.

The client is built with React 19, TypeScript, Vite, Tailwind CSS, Headless UI, Zustand, Lucide React, and [`@xyflow/react`](https://reactflow.dev/).

For Qwen-Image 2.1, use the generic image nodes in Workflows. The backend's
[integration guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/qwen-image-21.md)
explains attention-context reuse, runtime requirements and current qualification limits.

The [image demo guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/image-demo.md) lists the tested workflows, settings,
measured reuse behavior and remaining qualification work.

> [!IMPORTANT]
> MoDiff is under active development. It is designed for a trusted, local, single-user environment and has not been hardened as an internet-facing multi-user service. Model support depends on the backend version, installed packages, model access terms, hardware, and available disk space. The UI keeps unsupported or unproven paths visibly blocked instead of treating every listed model as runnable.

## Developer setup with uv and npm

Install Git, [uv](https://docs.astral.sh/uv/getting-started/installation/),
Node.js `24.12.0`, and npm `11.6.2`. uv can provision Python 3.12.
Use two terminals for the backend and the editable frontend.

Use the current `fix-ui-ux-issues` branch in both repositories for the
interim Windows candidate and the paired Linux and macOS builds. These updates are not released on `main`. If you already
cloned the branch, update both checkouts before using these commands. Record
`git rev-parse HEAD` in each checkout when reporting a setup or runtime issue.

**Terminal 1 â€” backend:** clone both repositories into the same parent directory,
then start the backend. These commands work in Linux shells and Windows PowerShell.

```text
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff.git MoDiff
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff-client.git MoDiff-client
cd MoDiff
uv sync --locked --extra cpu
uv run --locked --extra cpu python -m modiff.preflight --json --check-port 8088 --fail-on-error
uv run --locked --extra cpu python main.py
```

The CPU profile is for API/UI development. For NVIDIA inference, use `--extra cuda`
in each command; for Intel, use `--extra xpu`. On Apple Silicon, omit the extra.
The backend installs Transformers, PEFT and the PyAV codec used by LTX image
conditioning. Setup installs Python packages without downloading model weights.
`uv sync --locked` reconciles `.venv`
with the selected profile: use a separate checkout when testing a different
accelerator. See the [full setup guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/developer-setup.md) for specialized AMD profiles,
explicit `uv pip` commands, repair, and upgrades.

**Terminal 2 â€” frontend:** from the same parent directory, run:

```text
cd MoDiff-client
npm ci --include=dev
npm run dev
```

With an installed sibling MoDiff checkout, `npm install` and `npm ci` also verify motion tracking and supply the backend’s locked OpenCV package if missing. The paired installer also upgrades the older Gallery headless wheel and preserves the existing accelerator and NumPy. When serving a remote backend, set `MODIFF_CLIENT_ONLY=1` to skip local Python setup. A fresh backend gets OpenCV from the uv command above.

The npm command installs the locked client and build dependencies, including
when the shell sets `NODE_ENV=production`. Keep the backend running at
<http://127.0.0.1:8088> and open the URL printed by
Vite for the editable frontend. Press `Ctrl+C` in each terminal to stop it.
See the [full developer setup guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/developer-setup.md) for accelerator prerequisites,
optional runtimes, repair, and bundled-app setup.

In the app, Setup → Workflow setup checklist groups the selected Run scope's
base environment, model artifacts, extra feature packages and system steps.
Transformers and PEFT are included in ordinary installation. A staged optional
install is shown separately from activation and verified worker readiness;
reloading Setup follows the existing job without starting another install.

When Run is blocked, use **Edit setting**, **Choose supported task/model**,
**Review runtime** or **Review Auto options** to reach the relevant existing
control. Navigation preserves saved choices and starts no installation or run.
An edited or switched workflow requires a fresh readiness check. See
[Run recovery](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/troubleshooting.md#run-is-blocked).

### Optional Ideogram 4.6 workflows

In **Setup → Workflow setup checklist → Extra feature packages**, choose
**Show other runtimes**. Install **Official Diffusers Ideogram 4.6 source runtime**,
then activate it and restart the worker. Search **Templates** for **Ideogram**.
The two 4K recipes use Custom memory. Preview media stays local. The gated
checkpoint requires separate access and a model download.
[Setup, model requirements and five examples](https://github.com/sdevil7th/MoDiff/blob/c79616f6aaf447a3e139ef1da92f5c7a7c79a659/examples/image/ideogram-4.6/README.md)

## Historical application source and CI

The Windows review on 1 November 2026 predates the current setup commands. Its
application source pair is:

| Repository    | Application source before final packaging  |
| ------------- | ------------------------------------------ |
| MoDiff        | `1239d1cecd12a7318eb263ca17c34d4fc0445d14` |
| MoDiff-client | `c561a01395044fd71c1918e95fb9e9709d8e7601` |

CI backend contract: `04a71f1c7046a3464cc4fa7a467a0e0a4f930f2d`.

Both CI jobs use this immutable backend revision. It includes the weight-loading
controls for saved recipes, starter model selection and the model readiness and
storage fields used by the client. It also supplies the source review, activation,
sample and recovery APIs for custom nodes. The template browser reads this
worker's recent median for the selected configuration. Cached images and
attention probes are excluded. Hardware coverage is recorded separately.

The 3 November Linux video testing deployment used backend
`496f3aed56ce1c6a868549df310c68e765712ce3` and client
`75080b73fb22bc0ef197f17a119cf507b3352695`. The 6 November Linux manual-testing
baseline used backend `57811fc2ee6aff5b9de7a6b67ca10914d1136fcc` and client
`f84e7cdb82025aab85f0fcf71b99478bd21ce3b4`. It includes the bounded input previews
and native boardwalk/car Auto checks. See the backend's
[release closeout](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/plans/video-stages-20261101/RELEASE-CLOSEOUT-20261103.md).

## Install and run MoDiff

Clone both repositories into the same parent directory. The backend installer
automatically finds this sibling client, installs its locked Node.js toolchain
and packages, downloads the verified Gallery assets, and bundles the frontend.
The backend [installation guide](https://github.com/sdevil7th/MoDiff/tree/fix-ui-ux-issues#install-and-run)
is the canonical source for installer profiles, prerequisites, repair, and
platform support.

Linux or macOS:

```bash
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff.git MoDiff
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff-client.git MoDiff-client
cd MoDiff
./install.sh --accelerator auto
./run.sh
```

Windows PowerShell:

```powershell
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff.git MoDiff
git clone --branch fix-ui-ux-issues https://github.com/sdevil7th/MoDiff-client.git MoDiff-client
cd MoDiff
.\install.ps1 -Accelerator auto
.\run.ps1
```

Open <http://127.0.0.1:8088>. No separate frontend install or frontend process
is needed for normal use.

### Which launcher should I use?

| Purpose                              | Start                                 | Stop             | What runs                                                                |
| ------------------------------------ | ------------------------------------- | ---------------- | ------------------------------------------------------------------------ |
| Use the installed app on Linux/macOS | From `MoDiff`: `./run.sh`             | Press `Ctrl+C`   | The backend and its installed frontend bundle at `http://127.0.0.1:8088` |
| Use the installed app on Windows     | From `MoDiff`: `.\run.ps1`            | Press `Ctrl+C`   | The backend and its installed frontend bundle at `http://127.0.0.1:8088` |
| Develop the frontend on Linux/macOS  | From `MoDiff-client`: `./run-dev.sh`  | `./stop-dev.sh`  | The backend plus a separate Vite frontend with hot reload                |
| Develop the frontend on Windows      | From `MoDiff-client`: `.\run-dev.ps1` | `.\stop-dev.ps1` | The backend plus a separate Vite frontend with hot reload                |

Use `run.sh` or `run.ps1` unless you are editing frontend source code.

## What You Can Do

- Build and inspect backend-native graphs on a visual canvas.
- Start guided text-to-image, editing, inpainting, outpainting, control, layered-image, video, and advanced workflows.
- Browse curated templates and proof-backed Gallery examples.
- Use one developer-first editor: start from Workflows or Templates; select **Memory: Automatic / Custom** independently.
- Discover local and Hugging Face model artifacts and start supported downloads from the UI.
- Follow queue state, step progress, failures, and accelerator cleanup actions.
- Keep multiple local workflow tabs and restore a generated output with its form and graph context.
- Export a workflow package, an output package, or raw graph JSON where available.
- Add backend-defined nodes and custom React fields without creating a separate execution system.

In the editor, **Export → Service package** exposes named scalar inputs and
persisted preview outputs for the same lowered API graph. See the backend's
[service guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/service-prototyping.md)
for the CLI, environment manifest and model-free example.

## Repository Pairing

MoDiff is split into two repositories:

```text
parent-directory/
|-- MoDiff/          # Python backend, node registry, model runtime, static web host
`-- MoDiff-client/   # This React/Vite client
```

The development launchers detect this sibling layout automatically. The client can run by itself for mocked UI tests, but real registry, model, queue, file, and generation behavior requires the MoDiff backend.

## Requirements

Client development requires:

- Git
- Node.js `24.12.0` (the version in [`.nvmrc`](.nvmrc))
- npm `11.6.2`
- A Chromium-based browser for the default Playwright suite

Integrated development also requires:

- A sibling MoDiff backend checkout, or its path passed to the launcher
- The backend's Python 3.12 environment, installed through the uv commands
  in the [quick start](#developer-setup-with-uv-and-npm) or its reviewed `install.ps1` / `install.sh` profile
- Sufficient RAM, accelerator memory, and disk space for the model being used
- Hugging Face authorization for gated model repositories, when applicable

Node and npm versions are intentionally constrained in [`package.json`](package.json). Check them before installing:

```bash
node --version
npm --version
```

For backend and accelerator prerequisites, follow the backend README first. Platform-specific client notes are available for [Windows](docs/windows-support.md), [Ubuntu Linux](docs/linux-support.md), and [Apple Silicon macOS](docs/macos-support.md).

## Optional development launchers

Use the [uv/npm quick start](#developer-setup-with-uv-and-npm) for direct commands.
For contributor test dependencies and checks, follow [CONTRIBUTING](CONTRIBUTING.md).

For an editable two-process development session, run the client repository's
development installer. It installs the backend in backend-only mode, adds the
backend test requirements, installs the locked client dependencies, and writes
a preflight report without building the production frontend bundle.

Windows PowerShell, from `MoDiff-client`:

```powershell
.\install-dev.ps1 -BackendPath ..\MoDiff -Accelerator auto
```

Linux or macOS, from `MoDiff-client`:

```bash
chmod +x install-dev.sh run-dev.sh stop-dev.sh
./install-dev.sh --accelerator auto
```

For a non-sibling POSIX checkout, set `MODIFF_BACKEND_DIR` for both commands:

```bash
MODIFF_BACKEND_DIR=/path/to/MoDiff ./install-dev.sh --accelerator auto
MODIFF_BACKEND_DIR=/path/to/MoDiff ./run-dev.sh
```

Start both applications on Windows:

```powershell
.\run-dev.ps1
```

Start both applications on Ubuntu Linux or Apple Silicon macOS:

```bash
chmod +x run-dev.sh stop-dev.sh
./run-dev.sh
```

The launcher:

1. Finds the backend through `MODIFF_BACKEND_DIR`, `../MoDiff`, or `../modiff`.
2. Runs the backend preflight before starting a new backend process.
3. Starts or reuses the backend at `http://127.0.0.1:8088`.
4. Starts Vite on the first free port at or after `5173`.
5. Proxies HTTP and websocket traffic from Vite to the backend.
6. Opens the client URL unless browser launch is disabled.

The latest launcher preflight report is written to `artifacts/dev-server-current/backend-preflight.json`.

Use a non-sibling backend path or different ports when needed:

```powershell
.\run-dev.ps1 -BackendPath "C:\path\to\MoDiff" -BackendPort 8088 -FrontendPort 5173 -NoBrowser
```

```bash
./run-dev.sh --backend-path /path/to/MoDiff --backend-port 8088 --frontend-port 5173 --no-browser
```

Stop only recognized MoDiff development processes and request accelerator cleanup first:

```powershell
.\stop-dev.ps1
```

```bash
./stop-dev.sh
```

The stop scripts deliberately leave unrelated listeners alone. Their `StopAnyListener`/`--stop-any-listener` options are escape hatches and should be used only after verifying the target process.

## Your First Workflow

1. Wait for the top-bar connection indicator, then open **Setup**. Confirm the
   runtime profile is usable and resolve any environment or model-cache repair
   blocker before starting a model download.
2. On the empty canvas, choose **Text to image** or click **Browse recipes**.
   Prefer a lightweight image recipe that Automatic memory marks ready for the detected
   device; a large video or audio model is not a useful first smoke test.
3. Open the right-side **Studio** panel and keep the memory setting **Automatic**
   switch enabled for the first run.
4. Enter a prompt or select a template. Studio creates or reconciles the visible
   graph; the canvas remains the workflow that will execute.
   Templates whose reviewed dependencies require a usage notice show one
   warning icon. Their first **Review terms** action lists only those restricted
   model dependencies and links to the original terms. Acknowledging the notice
   creates the local graph; it does not change or grant any model rights.
5. Review readiness. If an artifact is missing or incomplete, use its
   **Install** or **Repair** action. For a gated repository, accept its upstream
   terms and configure a least-privilege Hugging Face read token.
6. Wait for **Setup** or **Models** to report the artifact as runnable, then use
   one-shot **Run**. Blocking inputs, model requirements, or graph errors are
   shown before submission.
7. Follow the active phase, node, step counter, elapsed time, and ETA when
   available in the session shelf or **Queue**. Model preparation may take much
   longer on the first run than on later cached runs.
8. Use **Stop** only when you intend to interrupt the work. Some native model
   calls cannot acknowledge cancellation until they return control.
9. Open **Gallery** after completion. Inspect metadata, download media, restore
   or rerun the workflow, favorite the output, or send it into an edit flow.
10. Use the top-bar **Export** menu to save a portable workflow or output
    package before clearing browser data.

See the [Studio user guide](docs/studio-user-flow.md) for tasks, interface areas, workflow tabs, Gallery behavior, setup, failure recovery, and a manual verification checklist.

The [image template workflow guide](docs/image-template-workflows.md) describes
the current developer nodes, explicit whole-pipeline exceptions, preserved
creator settings and historical Gallery examples.
The [developer authoring guide](docs/developer-first-node-ux.md) covers optional
Model Setup, Prepare Mask and Image Output groups, reversible component bundle
wiring, and the existing inspection/reuse controls. These explicit actions keep
saved graphs and template defaults intact.
The [audio workflow guide](docs/audio-workflows.md) covers audio Model Setup,
MiniMax's real stages, Audio Output and selected adapter ownership.

## Workspace And Memory

**Memory → Automatic** asks the backend planner for a known local recipe. The planner evaluates the selected model and task, installed artifacts, backend package versions, accelerator resources, system memory, and offload headroom. Auto enables Run only when the selected candidate reports sufficient compatibility evidence.

The backend planner is the compatibility authority. Template cards, Setup,
Models, and Run readiness render the same structured assessment and do not
apply their own GPU-memory thresholds. While that assessment is pending they
show **Checking compatibility** instead of guessing from a device label or a
dedicated-VRAM number. This is important for Apple unified memory, AMD shared
memory, and Intel integrated/XPU devices.

There is one developer-first workspace. Technical inspection and exports are
always available. Each workflow saves its own **Memory: Automatic / Custom**
policy; choose Custom explicitly to use your configured settings.
The Run menu's **Auto** item separately repeats execution after parameter changes;
keep it off when you want a single generation.

**Memory → Custom** exposes artifact, dtype, quantization, offload, device, and lower-level graph controls. Custom memory is useful for development and explicitly experimental paths; it is not a promise that an arbitrary combination will fit the machine or execute successfully.

Important model-support rules:

- A model shown in the catalog is discoverable, not necessarily runnable.
- A cached directory is not considered complete merely because it exists.
- Gated Hugging Face models require the user to accept the model terms and authenticate outside MoDiff as required by Hugging Face.
- A model-access error opens recovery for the exact repository: review its
  Hugging Face access page, configure a read token, and retry. MoDiff cannot
  accept Hugging Face terms on the user's behalf.
- Some Qwen and FLUX variants remain Expert-only until their execution contract and resource recipe are validated.
- Video and audio jobs may be much slower and more storage-intensive than image jobs.
- CPU, Apple MPS, or Intel XPU availability does not imply that every model family has been validated on that device.

Runnable does not mean fast. Auto chooses an eligible recipe and exposes its
qualification state; it is not a performance guarantee. An integrated/shared-memory GPU can report a large
addressable pool while performing far below a discrete GPU with the same local
VRAM figure. Downloading, validation, pipeline loading, and weight placement
can also dominate the first execution before denoising begins.

Without changing the prompt, resolution, steps, or other generation inputs, a
later run can sometimes improve through a qualified pre-quantized artifact,
supported attention backend, compile/cache path, or better device placement.
These runtime-recipe changes require the pipeline to reload and cannot safely
speed up a run already in progress. Expert visibility is not evidence that a
quantizer or optional kernel is supported on the active platform.

On Apple Silicon, Studio selects `mps:0`; on supported Intel Arc or integrated
graphics with the preview runtime it selects `xpu:0`. Both use direct device
residency and intentionally disable CUDA-only CPU-offload hooks. Integrated
Intel graphics and Apple unified memory share system capacity, so Auto uses the
reported planning budget and keeps exact model/recipe combinations visibly
unqualified until a retained real-run receipt proves them.

The durable planner contract and model-onboarding checklist are documented in [Auto mode design](docs/auto-mode-design.md).

## Working in the editor

Start with **Workflows** for connected task stages or choose **Templates** for a
prepared example. The same canvas exposes node parameters, implementation, docs,
and developer exports. Advanced controls can be expanded without changing modes.
Creating a workflow does not download weights.

Select **Add image / audio input** on the model loader, or drag a media output
onto an operation. Choose a supported role from the dropdown. The existing graph
adapts atomically, retaining prompts and custom branches and adding required
encoding stages. Saved Blocks use durable crossing sockets. Unsupported changes
report why; they do not silently switch models. Undo restores the whole edit.
Video attachment simplification is deferred.

The workflow sidebar separates **Example workflows** and **My workflows**, each
with its own bounded list. Existing saved documents are retained. Raw implementation
loaders are named **Load Image Pipeline**, **Load Modular Components** and **Load
Model Component** to distinguish their contracts. Generic authored workflows retain
**Load Models**. New operation prompts include task examples, with a creator-source
link where the example was adapted from official guidance. Whole-pipeline routes
remain explicit; they do not imply independently replaceable denoising nodes.

The shared **Nodes** library includes generic nodes, enabled custom nodes and
**Saved Blocks**. Select a pipeline and task to browse its bound operations. Use
**Show implementation nodes** for underlying adapters and upstream Diffusers
blocks, and **Show experimental nodes** when needed. Double-click empty canvas
space to search, or drag from a socket to see compatible nodes and Blocks.
Distinct saved revisions stay separate. Catalog entries show their readiness;
browsing them does not install or enable anything.

A **Block** is an editable graph composition. Expand it to work on its nodes;
**Saved Blocks** are reusable definitions. An upstream Python block can be an
ordinary implementation node or a container represented by a graph Block.
Use **Inspect node / Inspect Block → Implementation** to see its source.
Use **Configure Block interface** to expose inputs, outputs and editable controls.
A nested Block's interface editor also selects its collapsed previews. These edits
belong to the workflow instance; **Save block changes** is the explicit action for
reusing them in Saved Blocks. Expand or collapse a Block without changing its
connections, and use Undo/Redo for graph edits in either workspace.

Changing workspace preserves the graph, nested expansion, public connections and
preview configuration. Loaded-model and active-run qualification must meet the
[workbench acceptance criteria](docs/workbench-acceptance.md).

For the current task browser, picker behavior and qualification limits, see
[Workflow authoring and model selection](docs/workflow-authoring-ux.md).

## Custom nodes

Open **Nodes → + Custom**. **Create** a draft or **Import** a Python file,
a backend package, a Git repository or a compatible Hugging Face block. Dropping
a Python file opens review. Check the destination, source, requirements and
actions. Enabling runs trusted code with the backend user's permissions.
**Test** runs an individual data node with sample values. **Manage** compares
edits, shows affected workflows and lets you reload or disable a package.
Workflow files carry references. Approval stays on the machine that runs them.
Automatic memory supports declared data nodes and supported connected components.
Unmanaged custom models require Custom memory.

Approved Modular blocks that omit model ports receive a **Models** input when
their Python contract requires components. Connect **Load Models → Pipeline
Components** to reuse compatible loaded weights. This does not download missing
block-specific models. See the backendâ€™s [custom-node guide](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/custom-nodes.md)
for the VAE reconstruction example and component requirements.
Blocks with official component types also expose **Load Models â€” [block name]**
after approval. Select pinned, downloaded sources for its components, use **Custom**
memory policy, and connect its Pipeline Components output to the custom block.

## Interface Map

| Area       | Purpose                                                                                |
| ---------- | -------------------------------------------------------------------------------------- |
| Top bar    | Connection state, New, Memory, Run mode, Run/Stop, Export, model manager, and settings |
| Left rail  | Nodes, templates, generated/imported Gallery media, models, and backend workflow files |
| Canvas     | Visual graph editing, connections, node actions, and workflow tabs                     |
| Studio     | Guided task, model, prompt, input, generation, and graph controls                      |
| Queue      | Current and recent task state, progress, cancellation, and failures                    |
| Setup      | Backend runtime, capability metadata, model/cache diagnostics, and installation status |
| Run as app | Expert-only simplified controls for graphs with a usable output surface                |

Workflow tabs are stored locally in the browser. Each tab preserves its visual graph, viewport, Studio form, graph binding, and template/Gallery provenance where available.

## Frontend-Only Development

If the backend already runs elsewhere, start only Vite with the development proxy:

```powershell
$env:VITE_BACKEND_PROXY_TARGET = 'http://127.0.0.1:8088'
npm run dev -- --host 127.0.0.1 --port 5173
```

```bash
VITE_BACKEND_PROXY_TARGET=http://127.0.0.1:8088 npm run dev -- --host 127.0.0.1 --port 5173
```

The proxy is the recommended development setup because browser requests stay on the Vite origin. To make the client call a server origin directly, create an ignored `.env.development` file:

```dotenv
VITE_SERVER_ADDRESS=http://127.0.0.1:8088
```

`VITE_SERVER_ADDRESS` must be the backend origin, including `http://` or `https://`. A direct cross-origin deployment also needs compatible backend CORS and websocket configuration.

For workstation-specific Vite overrides, create the ignored `vite.config.local.ts`. Keep those changes local; do not place machine addresses or credentials in committed configuration.

## Updating

For the installed application, stop the foreground backend, update both sibling
repositories, and rerun the backend installer so it validates the managed
runtime and rebuilds the bundled client. Use the complete cross-platform
procedure in the backend [updating guide](https://github.com/sdevil7th/MoDiff#updating-and-recovery).

For an editable development checkout, pull both repositories and rerun the
development installer before launching again:

```bash
git -C ../MoDiff pull --ff-only
git pull --ff-only
./install-dev.sh --accelerator auto
./run-dev.sh
```

```powershell
git -C ..\MoDiff pull --ff-only
git pull --ff-only
.\install-dev.ps1 -BackendPath ..\MoDiff -Accelerator auto
.\run-dev.ps1
```

Do not update or repair either environment while a model run is active.

## Build And Serve

Create a production client build:

```bash
npm run build
```

Vite writes the static output to `dist/`. `npm run preview` can inspect that build locally, but an integrated MoDiff installation should serve the files from the backend so API and websocket requests share the same origin.

Remote-mode builds contain no Gallery media. When copying a new build into the
backend, replace generated shell files under `web/` while preserving
backend-owned files such as `web/user` custom fields. The full procedure is in
[Build and deployment](docs/deployment.md), and the public Dataset lifecycle is
in [Template Gallery asset storage](docs/template-gallery-assets.md).

## Validation

Run the same complete static/unit/build gate used by CI:

```bash
npx playwright install chromium
npm run check
```

The request/proxy regression tests in this gate also use Chromium. On a fresh
Linux host, install its system dependencies with `npx playwright install-deps chromium`.

Run the mocked Studio browser suite:

```bash
npm run check:ui
```

Useful narrower commands include:

```bash
npm run format:check
npm run lint
npm run typecheck
npm run style:audit
npm run test:unit
npm run build
npm run bundle:check
npm run gallery:verify
npm run gallery:coverage
```

The mocked browser suite does not download models or require a live backend. Real model validation is intentionally separate because it depends on hardware, model access, and large local artifacts.

## Data, Privacy, And Security

MoDiff is local-first, but it is not data-free:

- The browser persists graph, settings, workflow-tab, Studio, and recent-output metadata in local storage.
- Imported files and generated outputs can be persisted by the backend under its configured data directories.
- Model installation contacts Hugging Face and writes to the configured model cache.
- Exported workflow/output packages can contain prompts, parameters, model repository names, graph structure, input/output references, and provenance metadata.
- The client and backend do not provide authentication suitable for direct public exposure.

Keep both servers bound to `127.0.0.1` unless you have deliberately added authentication, TLS, request limits, origin controls, and filesystem isolation. Inspect exports before publishing them. See [Privacy and security](docs/privacy-and-security.md) and [SECURITY.md](SECURITY.md) for data locations, cleanup guidance, deployment boundaries, and vulnerability reporting.

To remove local history or files, export anything important first and follow
[Clearing Local Data](docs/privacy-and-security.md#clearing-local-data). Stop
MoDiff before deleting backend data, and inspect individual paths rather than
removing `data/`, `config.ini`, or a shared Hugging Face cache wholesale.

## Troubleshooting

Start with the preflight report and browser connection state. Common fixes include:

- Verify Node/npm against `package.json`, then rerun `npm ci --include=dev`.
- Verify the backend path and run `python -m modiff.preflight --json --check-port 8088 --fail-on-error` from the backend environment.
- If port `8088` is occupied, identify the listener before reusing or stopping it; the Windows launcher treats an occupied backend port as an existing server.
- Confirm the client origin can request `/health`, `/nodes`, and `/runtime/status` through the Vite proxy.
- For a missing or partial model, use **Setup** or **Models** and follow the reported repair/access action instead of moving cache files manually.
- For an out-of-memory failure, stop the run, use accelerator cleanup, reduce the workflow, or return to a known Auto recipe.
- If a run is slow, check whether its active phase or step counter is advancing
  before treating it as stalled. The troubleshooting guide explains download,
  placement, denoising, decode/export, and shared-memory performance.

The [troubleshooting guide](docs/troubleshooting.md) contains platform-specific commands and recovery steps.

## Documentation

Start with the [documentation index](docs/README.md):

- [Studio user guide](docs/studio-user-flow.md)
- [Auto mode design](docs/auto-mode-design.md)
- [Build and deployment](docs/deployment.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Privacy and security](docs/privacy-and-security.md)
- [Client architecture](docs/modiff-client-architecture.md)
- [Frontend style guide](docs/frontend-style-guide.md)
- [Windows support](docs/windows-support.md)
- [Ubuntu Linux support](docs/linux-support.md)
- [Apple Silicon macOS support](docs/macos-support.md)

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing code, UI behavior, dependencies, or documentation. AI-assisted changes must also follow [AGENTS.md](AGENTS.md) and [the Copilot instructions](.github/copilot-instructions.md).

Please use the repository's issue tracker for reproducible bugs and feature proposals. Do not post credentials, private prompts/media, access tokens, local filesystem listings, or unredacted diagnostics in public issues.

## License

MoDiff Client source code is available under the [Apache License 2.0](LICENSE) and retains the copyright notice from
[Mellon Client](https://github.com/cubiq/Mellon-client), from which this client
was derived. Model weights, adapters, and Gallery media are not relicensed by MoDiff and remain subject to their
respective upstream terms. Datasets, generated-media inputs, and third-party dependencies may also have separate
licenses or acceptable-use terms; users are responsible for reviewing them. Notices for
font software redistributed with the client are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The production web
distribution also ships a generated, lock-derived
[dependency license inventory](public/THIRD_PARTY_LICENSES.txt); regenerate it
with `npm run licenses:generate` after dependency changes.

### Authoring with generic nodes

In **Nodes**, select a pipeline and task. Use **Preview connected starter** to
inspect its ordinary nodes, required inputs and upstream implementation, then add
it to the canvas. You can also insert nodes individually by click, drag or canvas
search and connect their ports. Connect the final result to a Preview, Save or Export node before running.

From an image Preview, choose **Continue editing**. Pick the current result or
an earlier image in **Version history**. **Use as source** updates the first
image on the connected reader. Undo takes you back. When there is no single
editable source, or when you want a different model, choose an editor under
**Edit in** and select **Open new edit**. Check the prompt and any masks or
guides, then click **Run**. The original tab stays open. This history uses
retained output files on the same server. To resume from the Gallery, use
**Restore workflow** and then **Continue editing** on the restored Preview.
Export images you want to keep before clearing local history.

To change a graph of generic nodes, select its loader and open **Inspect node →
Parameters → Change model / task**. Choose the replacement pipeline/task, then
**Preview model / task change**. The same controls are available in the Studio
inspector. Review retained settings and connections before applying. The Nodes
library also retains its existing **Graph to change** entry point. Compatible prompt and parameter overrides survive;
new defaults come from the selected backend contract. Undo restores the whole
change. When nodes share a seed, editing either control updates both; random mode
uses one draw per run for that group. Select a node and choose **Inspect node**
(**Inspect Block** for a composition), or use its controls in the Studio side panel.
Both workspaces provide Parameters, Interface, Implementation, Docs and Run details.
Implementation includes defaults, connected fallbacks, overrides and unsupported
settings retained outside execution. Metadata inspection does not load models or
execute custom source.

A Block containing generic nodes exposes **Change model / task** directly on its
controls. Select a loader when it contains several independent graphs. Expanded
loaders offer the same action in their inspector. Preview and Apply update only
that workflow instance, preserving its saved definition, compatible public
controls, nested ownership and outside connections. Undo restores the entire edit.
Outside input wires keep their source and identity during compatible task changes.
If the new task declares another consumer of a shared input, the preview proposes
an additional wire from the same outside source. Existing image connections take
precedence over starter defaults. Incompatible public bindings, conflicting bound
values, competing sources and sealed controls stop the preview with an explanation;
edit the interface or connection before retrying. Existing upstream Modular
compositions retain their composition editing path.

Generic nodes keep their operation metadata inside Blocks and after reuse. Shared
seed controls update together, including hidden members; random seeds are drawn
once per connected group and independently for separate Block instances. Sealed
controls still reject edits, and conflicting shared values must be resolved before Run.

Existing Blocks with a model-route selector keep separate workflow drafts when
switching. You can cancel while the destination loads. A newer graph edit or
workflow change cancels the pending switch; connected outputs are checked against
the actual restored interface before applying.

These controls use the same saved canvas graph. Existing Blocks
keep their current structure and composition inspector. A graph of generic nodes can
still require runtime installation, model files, conditioning or resource setup;
authoring support alone does not qualify model execution.

To repeat computation, open a node's context menu or **More node actions** and
choose **Recompute on next Run**. This retains loaded models and current previews;
the next Run recomputes the selected results and affected descendants. **Release
node cache** releases that node and cached consumers holding its pipelines or
state. Other model owners keep their shared components and hooks. Neither action deletes downloaded model files. For a Block,
recomputation includes its cached descendants while retaining model owners.
Node status explains whether inputs changed, results were invalidated, or cached
results were reused. Automatic resource management retains independent model
owners when their combined memory estimate fits; otherwise it uses the existing
release schedule where safe.

The required-file readiness followup pairs backend `328d06f8` with client product
`ba8f7d52`. Raw node/Block identities and model computation remain unchanged;
the video plan handoff records deployment and local template acceptance.
