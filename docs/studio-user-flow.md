# Studio User Guide

Studio is MoDiff's guided layer over the visible backend graph. It helps choose a task, model, inputs, prompt, and resource recipe without hiding the nodes that will execute. Studio and the canvas are two views of the same workflow; there is no separate Studio-only execution engine.

## Start The App

Follow the [project installation guide](../README.md#install-and-run-modiff) to
run the client and backend together. When the page opens, confirm the top-right
connection button reports **Connected**, then open **Setup** and resolve any
environment repair blocker before trying to install models or run a graph.

The normal local addresses are:

- Installed app: `http://127.0.0.1:8088` (backend and bundled client)
- Development client: first available port starting at `http://127.0.0.1:5173`

The launcher prints the actual client URL. A different Vite port is normal when `5173` is occupied.

## Get Help Inside MoDiff

Choose **Open guide** in **Workflows**, select **Guide** on the left rail, or press
`Ctrl+K` (`Command+K` on Mac) and search for **help**. Open **Your first workflow**
to resize a picture and preview it without downloading a model. The other guides
cover setup, memory, media editing, generation, reusable Blocks, saving, recovery
and troubleshooting. Use **Contents** on narrow screens to choose another topic.

Search matches guide text, action names and familiar aliases. **Magic Select**
explains how to select a region. **Magic Prompt** explains a separate optional
prompt rewrite. The written guides and their illustrations work without a
connected catalog. The drawings illustrate the steps. Choose **Show public
Gallery example** on supported pages to load a reviewed result. This can
contact the configured public Gallery. Media stays paused until you press Play.

### Find your way around a node

Open **Your first workflow → How to read a node**, or look up **Nodes, wires
and Blocks**. Pick a part of the example card to see what it does. Use the
arrows beside the explanation to move through all 14 parts. In **Try a
connection**, drag **Processed Image** to **Image or latents**. With a keyboard,
activate the output and then the input. The line becomes solid when connected.
**Reset** clears only this practice wire.

To find a control in your own workflow, bring the card into view. Select it
first if several cards use the same action. Open **Guide → Node reference**,
choose that action, then select a setting, input or output. **Show on canvas**
highlights the matching control. **Back to guide** or Escape returns to the
same page. **Return to canvas** closes the guide so you can edit. If the
control is hidden, check the node's **Help**, expand the card or fit the
workflow in view. The guide leaves your wiring, values and zoom alone.

Try **Compare settings** in **Your first workflow**. Watch what happens to
the sun and the edges of the picture as you switch between **Stretch**,
**Contain** and **Cover**. Choose **Gaussian Blur** to compare three amounts.
The illustrations explain the controls without running a model. If a mask
edits the wrong area, open **Troubleshooting** and choose the symptom that
matches your result. Search for terms such as **CFG**, **latents** or
**scheduler** to see what they change and when they matter.

### Explore a node or try a workflow

1. Open **Node reference** or search for **Load Image** and press Enter.
2. **Media Input** has several actions. Switch **Action** to **Load Audio**
   or **Load Video** to see the controls and sockets change. The reference
   uses the connected catalog and shows an example with default settings.
3. Choose **Load Image** and select its **Image** output. Under **Connect to**,
   choose **Process Image** with **Resize** to inspect the other end of the
   wire. Use **Back to Media Input** to return. These examples match socket
   types. Check the model, input dimensions and active connections in **Help**
   on the actual canvas node before running.
4. When available, **Open example** creates a separate workflow tab. For the
   resize exercise, supply a local picture and set the size before choosing
   **Run**. The original tab stays open. Model-based exercises use the normal
   task picker defaults and may still need a compatible model and input files.
   Opening the example does not download models, run the graph or authorize code.
5. Try **Trim clip**, **Reverse clip** or **Export Video** with a short,
   constant-rate clip. The examples send **FPS** from **Media Input** to
   **Process Video** and, when present, **Export**. Leave these wires in place
   to keep the original speed. These exercises process pictures only. They
   do not carry a soundtrack or variable frame timestamps through the graph.

### Guide language

Choose **English** or **Español** at the top of the guide (**EN** or **ES** on
small screens). The guide starts in Spanish when your browser language is
Spanish and in English otherwise. Selecting a language keeps the current topic,
clears any search and saves your choice in this browser's site settings.
Workflows and exports do not carry this preference.

This setting covers the guide and its node reference. Menu names, node names
and action names match the English editor so you can find them on the canvas.
When a stage or action has no translation, the guide shows the available
English or backend description.

### Guía en español

En **Workflows**, pulsa **Open guide** y selecciona **Español** (**ES** en
pantallas pequeñas). También puedes pulsar `Ctrl+K` (`Command+K` en Mac),
buscar **help** y pulsar Intro. Empieza por **Tu primer flujo de trabajo**
para cambiar el tamaño de una foto sin descargar modelos.

En **Referencia de nodos**, elige **Media Input** y cambia **Acción** para
comparar las entradas de imagen, audio y vídeo. Selecciona un conector para
ver su función y seguir un ejemplo de conexión. **Abrir ejemplo** crea un
flujo en otra pestaña. Añade los archivos necesarios antes de pulsar **Run**.
Las ilustraciones son locales. **Ver ejemplo de la galería pública** puede
conectarse a la galería para cargar un resultado revisado.

Escribe **máscara** o **mascara** en el buscador. Pulsa Intro para abrir el
primer resultado o elige otro tema de la lista. En **Referencia de nodos**,
busca **redimensionar** o **Resize** para leer los pasos de **Process Image**
cuando esté disponible. Los nombres de los botones y las acciones se conservan
en inglés para que puedas localizarlos en la aplicación. Puedes cambiar de
idioma sin perder el tema abierto. El navegador recuerda tu elección.

## Check Attention In A Workflow

Open **Model Setup → Runtime settings → Attention** on a supported Diffusers workflow. **Automatic** lets the runtime select a provider. **Use pipeline setting** preserves a saved loader's inherited behavior. **Require PyTorch FlashAttention** selects that exact backend when the route declares it. **Choose exact provider** shows the alternatives declared for this field, including NVIDIA cuDNN where available. A connected recipe owns its settings. Use **Edit connected recipe** to change them.

For the pinned SD 1.5 text-to-image workflow, use **Expert** with 512 × 512, FP16, the original UNet, no offload, and no other denoiser optimizations. On the execution recipe, choose **Metal · 4-head slicing** for Apple Silicon with no extra packages. For **Metal Flash (Hugging Face)** or **AMD AITER Flash (Hugging Face)**, first install and activate the corresponding profile under **Setup → Extra feature packages → Optional runtimes → Show other runtimes** and restart the worker. These choices stay manual. Switch to **Automatic** before changing the model or using another device.

Check the first sampled forward in **Run details** with a fresh seed. **Check this device** tests a subset of PyTorch operations. A cached result cannot verify a new provider. On Windows, see [the optional Triton setup](windows-support.md) for compilation, which has a separate check.

**Check this device** runs small masked and unmasked operations in the execution worker. Results show which providers it observed and whether the output matched a math reference. **Verify on next run** instead traces the first denoiser forward in an actual workflow. An output-cache hit keeps verification armed for fresh sampling. Open **Run details** to see the requested provider, the operators observed per denoiser, the source of a cached result and available timings. Older records can show **Exact kernel unverified**. **Compare with previous run** looks for a traced run with matching submitted inputs in the same workflow's session history.

On Apple Silicon, **Check this device** measures automatic Metal attention against CPU math. A device check can pass even when the selected model uses another provider. **Compare with previous run** shows the difference in measured peak allocation and elapsed time only for completed, traced runs. The timing includes other work, so a decrease cannot be attributed to one setting alone.

For a matched pair, compare the two recorded images, sampling phases, elapsed time and available memory readings. File-backed inputs need matching content hashes. The comparison requires the same recorded worker and submitted settings except for attention. The process read counter measures operating-system I/O and can include cached reads. Earlier runs can omit these measurements.

## Choose How To Start

When the canvas is empty, the task launcher offers common guided entry points:

| Task                       | Required input                               | Typical model family                                | Notes                                                                                      |
| -------------------------- | -------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Text to image              | Prompt                                       | Z-Image, Qwen Image, or an eligible FLUX profile    | Best first smoke test is a lightweight Auto-ready image recipe                             |
| Edit image                 | Source image and prompt                      | Qwen Image Edit or an eligible edit profile         | Preserves the source as workflow context                                                   |
| Multi-image reference edit | Multiple reference images                    | Qwen Image Edit Plus or an eligible reference model | Some profiles remain Expert-only                                                           |
| Inpaint                    | Source image, mask, and prompt               | Qwen Image Edit or eligible Fill profile            | Run remains blocked until both media inputs and a supported execution contract are present |
| Outpaint                   | Source image, expansion settings, and prompt | Qwen Image Edit or eligible Fill profile            | Studio prepares an expanded canvas/boundary mask for supported paths                       |
| Control image              | Prepared control image and prompt            | Qwen ControlNet or eligible control profile         | Additional model artifacts may be required                                                 |
| Layer decomposition        | Source image and layer settings              | Qwen Image Layered                                  | Expert-only until its Auto resource contract is validated                                  |
| Text/video transformation  | Prompt and mode-specific video/image input   | Wan VACE                                            | Large, slow, and hardware-dependent                                                        |
| Advanced workflow          | None                                         | Any backend node family                             | Leaves a blank canvas for direct graph authoring                                           |

**Browse templates** opens the template browser. Use it to discover image, video, audio and advanced workflows beyond the first-screen shortcuts.

In **All templates**, search for a card title, recipe ID, model name or words from its prompt. The **Recommended** sort puts matching names ahead of recipes that only mention the words in their prompts. Choose **Task**, **Model** or **Runtime** to order the same matches by that field.

The model list is filtered by task. A model profile being visible means the client understands its intended fields and requirements; it does not guarantee that the current backend, artifact, or machine can run it.

## Understand The Interface

### Top Bar

- **New** opens a clean local workflow tab.
- **Open workspace / Collapse workspace** toggles the right panel. New workflows, including Advanced workflows,
  open Studio. Adding or selecting nodes reopens a collapsed workspace; selecting on the canvas preserves an
  already-open Queue, Setup, or Block tool. Refresh preserves your explicit open/collapsed choice.
- **Save** writes the active snapshot to the backend **My workflows** library. Its menu provides Save as and a JSON
  file copy; `Ctrl+S` saves the current name and `Ctrl+Shift+S` opens Save as.
  Opening a saved workflow from the library keeps its saved revision and timestamp.
  Subsequent edits still autosave; opening an unchanged document does not save it again.
- **Export** provides a workflow package, latest-output package, and Gallery shortcut. **Graph files and services** includes Workflow JSON, API graph JSON and Service package.
- The **Auto / Custom** memory button switches between automatic planning and the workflow's own node settings. Hover or focus the button to check the current policy.
- **Fix** opens a review dialog only when the client has deterministic graph repairs. Inspect the proposed changes
  before applying them; the tool does not guess at model or creative intent.
- **Run** validates and submits the current graph. While any work is active or waiting, the same one-shot action is labeled **Queue** and appends an immutable graph snapshot without interrupting the current run. Its menu also contains continuous **Auto** and **Loop** behaviors; use those only when repeated execution is intentional.
- **Stop** asks the backend to interrupt execution and resets repeated-run state.
- The progress badge opens queue context.
- The compact resource monitor reports the backend's current CPU, memory, disk active time, and accelerator snapshot; disk capacity remains in the expanded storage details. It is monitoring
  evidence, not proof that the selected model will fit.
- **Models**, **Templates**, **Settings**, **Gallery**, and the connection button open their respective tools.

The **Auto** item in the Run menu starts repeated runs after parameter edits. It works independently of automatic memory planning. Start with one-shot **Run**.

### Left Rail

- **Nodes** browses the live backend registry and adds nodes to the canvas.
- **Templates** browses curated workflow recipes.
- **Gallery** shows retained outputs and imported media. Use **Restore workflow** on a saved result to reopen its graph.
- **Models** summarizes supported, installed, missing, and downloading artifacts.
- **Guide** opens the searchable walkthroughs and live node reference.
  Choose **Local files → Check storage** for the Hub cache and the drive holding app data. Two repositories can contain the same text encoder or decoder. Matching file IDs and sizes indicate possible duplicates. Already shared files count once. The list orders repositories by size. Its sizes can include shared data, so they are not a prediction of reclaimed space.
  **No recorded use** looks only at model names in loaded results. Saved workflows and secondary components can still require a model. Use **Review files** to check revisions and dependencies before confirming any removal. **Review partial files** checks unfinished downloads separately. Check storage again after changing the cache.
- **Workflows** browses backend workflow files.

The editor has one **Nodes** library. It starts with generic nodes,
common task/media operations, graph-qualified task Blocks, enabled custom nodes
and Saved Blocks. Generic nodes remain available before selecting a pipeline.
**Image upscale** in the Workflows chooser creates an ordinary
**Upscale** model node and a connected Preview. Connect a source image to run it;
tile size, overlap and output scaling remain editable. Loading and upscaling
stay inside the same existing action. The selected reviewed model is an initial
choice, and the graph can be edited and saved as a reusable Block.

Select a pipeline and task in **Diffusers operations**, then click **Load models**,
**Encode prompt**, **Denoise**, **Decode latents**, or another declared operation
to add one ordinary node with that pipeline's inputs. Whole-pipeline routes show
a **Pipeline** label. Specialized audio, video and conditioning operations retain
their declared entries.

The picker reports execution adapters and runtime requirements separately. A
node can be authored without an executable adapter; visibility does not mean Run
is available. Model artifacts and resource checks still belong to the backend.
Install required packages explicitly through Setup. Browsing a pipeline changes
neither existing nodes nor execution settings. Leaving the destination workflow
or changing the pipeline/task selection cancels pending insertion.

Sidebar and canvas search share the same transient discovery filters and pipeline
selection. The selection resets when the destination document is replaced. In
common discovery, a bound operation replaces only its exact registry contract
and aliases; distinct schemas remain separate. Older backend registries remain
usable without an operation catalog. Saved identities and graphs do not change.

Select a node or Block on the canvas to see its controls in the Studio side panel.
The selection toolbar's **Inspect node** or **Inspect Block** opens the same inspector
in a dialog, even when the Nodes library is closed. The editor offers:

- **Parameters**: the canvas's existing controls, with the same edits and Undo.
- **Interface**: declared input/output types, required sockets and current connections.
  A composition shows its public sockets without expanding its internal graph.
- **Implementation**: the underlying action, operation defaults and overrides,
  retained settings excluded from execution, and available source/revision metadata.
  Approved custom Python nodes expose their installed source path and inspected code
  hash; opening the inspector grants no code permission.
- **Docs**: descriptions and field help supplied by the node or Block.
- **Run details**: current execution status, reported cache state and diagnostics.
  Cached outputs do not guarantee a cache hit on the next run; earlier runs remain
  in history.

Browsing these details does not edit the graph, resolve fields or load models.
Parameter edits update the original workflow. Escape closes the dialog and restores
focus; selection or workflow changes close it. Run-blocked and Fix inspection actions
focus the affected node without changing workspace or memory policy. Expand a Block
on the canvas for structural editing; this does not edit its Python implementation.

Double-click empty canvas space, or drag a connection to empty space, to search
nodes and Saved Blocks without opening the library. Select a pipeline in this
picker to find its bound nodes too. Searches retain old registry
keys and labels, plus the historical **User Nodes** name. Saved Blocks show their
saved revision; equal names do not merge separate definitions. Connection searches
show compatible public inputs or outputs according to the originating handle.
Selecting a result creates a fresh instance and validates the wire through the
canvas's existing rules. For a bound node, a compatible declared value input can
expose its editable control as a socket, just as dragging a wire onto that control
would. Hidden, disabled, signal and binding-constant fields are not exposed. Undo removes that insertion and wire together; a rejected
connection leaves no disconnected insertion. Search does not grant code consent.

**Blocks** is the public name for both registered compositions and saved reusable
compositions. **Saved Blocks** retains each saved name and revision. Existing
workflow types, action names and library identities are unchanged. Historical
Cluster/User Node terminology can still occur in older files and migration
receipts. Use the explicit migration preview for supported historical documents;
opening a file or changing its memory policy does not convert it.

New ordinary Diffusers image nodes and connected workflows use the selected
model’s reviewed dtype, size, steps and guidance when those controls apply.
Models sharing a pipeline class retain their own starting values. These are
editable starting values; resolving another model does not rewrite an existing
workflow or change its memory policy.

Ordinary image utilities—including Resize, Apply Mask, Merge Images, Image Grid,
Canny Edge Detection, color inversion, Outpaint Canvas, comparison and saving—are available in the normal Nodes library in both workspaces,
alongside text and value utilities. They do not require a pipeline selection or
an implementation filter.

**Show implementation nodes** adds underlying adapters, upstream Modular blocks,
catalog-only tasks and component references. Check each entry's readiness.
**Show experimental nodes** independently adds experimental entries. These options
are available in both workspaces, apply to sidebar and canvas discovery, and stay
selected when switching workspace. They do not change the workflow or memory
policy. Saved Blocks remain available with either option.

### Canvas And Workflow Tabs

The canvas is the executable workflow. You can move and resize nodes, connect compatible ports, select multiple nodes, import graphs, and use node context actions.

Workflow tabs sit above the canvas and are local-first:

- `+`/New opens another workflow.
- Switching tabs saves and restores graph, viewport, Studio form, and graph binding.
- Closing a tab selects a nearby tab; closing the last tab creates a fresh workflow.
- Imported graphs, templates, Gallery restores, and output packages can open new tabs.
- A dirty marker means the local snapshot changed; tabs are not automatically backend workflow files.

Browser local storage is not a backup. Save important workflows to **My workflows** or export a JSON/package before
clearing site data or switching browser profiles.

### Connect And Move Across Blocks

Drag an input or output onto empty canvas to add a compatible node. Dragging an
output suggests nodes with matching inputs; dragging an input suggests matching
outputs. Installed custom nodes participate through their declared port types,
including controls already exposed as inputs. Search narrows those compatible
results, and selecting a node inserts and connects it. These suggestions use the
full executable node registry, independently of the left library's catalog tab.
They do not install custom code or establish model-family compatibility.

A compatible outside node can connect directly to an internal input, and an internal
output can connect outside. Expanded Blocks show curved links to the visible internal
node. Collapsed Blocks show an additional **Connected internal ports** section at the
bottom. Removing the last crossing connection removes that temporary socket. Explicitly
configured inputs and outputs stay available. Existing Step link preferences are retained.

Ordinary dragging only repositions nodes; an internal move grows its container when
needed. Hold **Ctrl** (Windows/Linux) or **Cmd** (macOS) while dragging to move a node or
Block into, out of, or between Blocks. Overlap alone never changes ownership. Select an
internal node or Block and use **Move out of Block** to move up one level. Toolbar tooltips
show the available shortcuts or gestures, including **Delete / Backspace**.

**Run Block** includes connected upstream sources even when they are outside the
Block. Check those sources before running. A connected value takes precedence
over its saved fallback. Use the whole-workflow **Run** to include unrelated
branches as well.

### Save A Block Or An Internal Modular Block

Use the Block header's Save button, or select an internal Modular Block and
use Save in its selection toolbar. Both open **Save block changes** in the right workspace, with an editable name
prefilled from the selected Block:

- **Keep only in this workflow** retains the current local workflow snapshot;
  it does not create or update a saved Block. Use the top-bar Save as well when
  you want a named backend workflow file.
- **Save as new Block** copies the selected Block with its current prompts
  and settings. For an internal Block it copies only that subtree and its
  explicitly configured interface. Outside nodes and wires are omitted;
  temporary connected-only sockets are not saved as reusable ports. Its parent and
  other workflow instances are unchanged.
- **Update existing Block** appears on a user-owned reusable Block root.
  Internal projections do not have independent library definitions to overwrite.
  Insert a saved subtree from Saved Blocks to edit/update that definition independently.

Collapsed internal Blocks show their declared descendant controls. Editing the
same prompt or parameter at the root, an intermediate Block, or its internal
node changes one workflow value; it does not rebuild the graph or reset defaults.

Use the settings icon on a Block header to configure exposed inputs, outputs and
controls. On an internal Block, the right panel edits that subtree's exposure through
the owning Block interface and preserves other branches. Consumers shared across
branches must be edited from the root. Internal connection sockets are derived
from the actual links, not independently stored nested interfaces. Disconnect a
public port before removing it. If the Block changes while the panel is open,
cancel and reopen it to avoid overwriting newer edits. Apply is undoable; Cancel
does not change the workflow.

Cancel makes no library write. A workflow or canvas switch invalidates an open
save operation rather than allowing it to save a different instance.

### Right Workspace

- **Studio** contains guided task/model/form controls and graph-aware readiness.
- **Queue** shows current and recent task progress, cancellation, and errors.
- **Setup** reports backend runtime, capability metadata, model/cache state, and install diagnostics.
- **Setup → Extra feature packages → Optional runtimes → Optimizations** shows available
  accelerators and their requirements. Use **Regional torch.compile → Probe** to test the compiler
  before selecting **Regional Compile** in a compatible execution recipe. **Attention Backend**
  distinguishes built-in PyTorch flash SDPA, the separate FlashAttention package, and Hub kernels.
  The available choices depend on the runtime and the selected model. Auto uses an optimization
  after you enable it and review a measured improvement for the same workload.
- **Setup → Template Gallery assets** verifies the installed byte-pinned
  payload and offers an explicit app-owned install or repair. It plans the
  complete download and staging reservation alongside active model downloads,
  preserves a 64 GiB safety margin, and never removes cached models. Restart
  MoDiff after the action completes and active downloads have finished.
- **Run as app** creates a simplified interface for a workflow with at least one output node.

## Build And Edit A Guided Workflow

1. Choose a task or template.
2. In Studio, select a compatible model.
3. Leave the memory button on **Auto** while you try the suggested configuration.
4. Enter the prompt and mode-specific media inputs.
5. Adjust generation settings that the selected recipe permits.
6. Use **Sync** when you want to explicitly reconcile Studio values into the managed graph. Most guided changes also synchronize automatically.
7. Inspect the canvas before running. Studio-owned nodes should form one coherent execution path; unrelated manual nodes should remain untouched.
8. Review the readiness row. Clicking a warning opens the complete issue list.
9. Press one-shot **Run**.

Studio adopts a compatible existing graph when possible. If you manually change a managed graph until it no longer matches its binding, Studio treats it as a custom graph rather than silently replacing it. You can still select nodes and edit their exposed parameters from the Studio panel.

For a custom graph, **Node controls** shows the selected ordinary node or Block's declared
controls with the same values and connections as the canvas. Expand a Block and select an internal node to edit
its controls. Edits use the normal workflow undo/redo and save behavior. **Pin inputs** keeps chosen controls in
that workflow's panel after deselection. Pins inside collapsed Blocks remain readable; **Reveal in Block to edit**
opens their containing Blocks. Custom graph model install/repair actions come from the graph's own requirements,
including multiple models; guided task/model selectors and prompt tools appear only for a managed workflow.

For a Block's explicitly required image/audio/video file input, an empty picker
with no enabled incoming source blocks Run in both Auto and Custom. **Fix → Open
required input** selects the affected controls; it does not invent a mask or
change the graph. Upload a file or connect a compatible source, then save normally.
Optional inputs and disabled branches are not treated as missing required media.
Selected-node Run and branch preview check media in that node's actual execution
path, including upstream dependencies. An unrelated unfinished Block does not
block the selected media path; whole-workflow Run still checks all enabled paths.

## Auto And Custom Memory Policies

### Automatic resources

Choose **Auto** on the memory button to request a backend plan for the current workflow. A ready plan can select:

- A specific installed model artifact or repository revision
- Safe spatial/temporal defaults
- Dtype and supported quantization
- CPU, group, or disk-backed offload strategy
- A direct or modular execution path
- A bounded lower-memory retry after a user-started run

Auto does not load a model or generate media merely to decide readiness. A plan must identify a compatible local artifact and carry the backend's current evidence. If no known recipe matches, Run remains blocked and the UI explains the install, package, resource, or support gap.

A ready plan means the backend considers the recipe runnable; it is not a speed
rating. Shared system memory exposed to an integrated GPU is not equivalent to
the same capacity of discrete VRAM. A first run may spend substantial time in
download, validation, pipeline loading, or weight placement before it reports a
denoising step.

Keeping the same prompt and generation parameters does not require keeping the
same runtime recipe. A later run can sometimes use a qualified pre-quantized
artifact, attention backend, compile/cache path, or different device placement.
Those choices require pipeline reload and cannot safely optimize work already
in progress. Auto uses only qualified choices. A setting available under Custom
may still need validation for your device.

### Using Auto with SDXL ControlNet

For a modular SDXL workflow, start with **SDXL Base 1.0** in FP16 and the
reviewed Canny model or Union in Canny mode. Connect the same ControlNet
model output to both the SDXL model loader and the ControlNet stage.
The control image tells the model which edges to follow. For an edit, also
provide the original image. For inpainting, add the mask that selects the
area to change. An IP-Adapter reference is a separate input for appearance.

Use one local still image per input, up to 1024 pixels per side and 32 MiB
each. You can supply a prepared edge image or use the CPU Canny filter with
RGB output. Try one image at 512 × 512 first. Auto also checks 768 × 768,
1024 × 768 and 1024 × 1024 with 1–30 steps. The installed files, device and
available memory must all match a reviewed placement. See the
[SDXL memory estimates](https://github.com/sdevil7th/MoDiff/blob/f48876dd4578172feca73c828f19bfc79118720b/docs/workflow-auto-memory.md#sdxl-controlnet-in-workflow-auto).

On Windows, SDXL IP-Adapter can fail while reloading weights from SSD.
Auto skips that placement. If **Workflow resources** reports low Windows
commit, close other memory-intensive apps and check again. Windows commit
measures how much more memory the system can promise to applications.
It can run low even with free physical RAM. For a failed Custom run, try
RAM/CPU model offload in **Model Setup** before running again.

### Custom

Choose **Custom** on the memory button to use your configured execution settings.
Review the model files, precision, quantization, offload and device settings.
Graph and required-input validation still apply. Check that the combination
fits the machine and the model supports it. Each workflow saves its own policy.

See [Auto mode design](auto-mode-design.md) for the contributor-level contract.

## Model Discovery And Installation

Use the left **Models** library for a task-focused view, the top-bar **Models** dialog for a larger inventory, and **Setup** for diagnostics.

The client combines several backend sources:

- `/model_capabilities` for Studio-supported profiles and task metadata
- `/hf_cache?compact=1` for configured Hugging Face cache entries
- `/local_models` for local model files
- `/model_cache/diagnostics` for scanned cache locations, incomplete artifacts, and discovered external packages
- `/runtime/status` for Python, Torch, CUDA/MPS, package, path, and device state

Possible states include:

- **Ready**: the selected artifact is present and passes the current planner/index checks.
- **Missing**: an expected artifact is absent.
- **Repair**: a repository exists but is incomplete or otherwise not runnable.
- **Installing**: a backend download task is active.
- **Access required**: upstream authorization or repository terms block the download.
- **Expert only**: the client exposes the profile, but Auto has no validated recipe.
- **Discovered, not runnable**: an external package/cache was found but no backend loader accepts its layout.

Use the install/repair action attached to the selected plan. The client sends the backend `/hf_download` request, joins duplicate requests for the same repository, limits new active installs, and refreshes model indexes when the task completes.

Progress can show exact bytes when Hugging Face exposes a total. During metadata resolution or cache materialization, the total may be unknown and progress is intentionally indeterminate. Do not infer a failure solely from an unchanged percentage; check backend activity, disk space, file counts, and the terminal task state.

For gated models, accept the provider's terms and authenticate through supported Hugging Face tooling. Never put a token in a prompt, issue, screenshot, export, or tracked configuration file.

## Run Readiness

Template cards show **Auto check at Run** when their model prerequisites and required inputs pass the template check. This is not a current memory-fit assessment of the complete workflow. Run checks the actual graph and current memory before submitting an Auto task. Explicit Custom recipes retain their experimental prerequisite status; built-in processing that needs no model download can show **Ready now**.

The current graph is checked before submission. Blocking issues can include:

- Backend or websocket unavailable
- Empty graph or no reachable output
- Missing required source image, mask, video, audio, or control input
- Missing, partial, or gated model artifact
- Required backend node or Python package unavailable
- Auto plan absent, stale, or incompatible
- Dynamic graph fields still finalizing
- Invalid graph connection or unsupported task/model combination

Warnings describe risk but do not necessarily block Expert. A red node border or issue message is attached to the relevant node when possible.

The submitted Studio run captures the exact API graph, form, graph binding, and run identity used for output attribution. This prevents a later tab or form edit from rewriting the record for an earlier run.

## Queue, Progress, And Stop

When Session activity opens or grows, MoDiff keeps the visible part of your workflow in view. It moves the canvas up first and zooms out only when needed. Fold the list to return to your previous view. If you pan or zoom yourself, MoDiff keeps your choice. Your node positions and connections stay in place.

When several runs finish together, select **Generation completed** in the Session activity heading to open the latest result. On narrow screens, look for the checkmark and arrow. Select **×** to dismiss the shortcut and keep the list. Expand **Session activity** to open any earlier run. **Clear** hides finished entries and the shortcut.

The Queue panel and session shelf use HTTP snapshots plus websocket updates. Depending on backend support, a task can report:

- Queued/running/completed/failed/cancelled state
- Active node and phase
- Step number, total steps, percentage, elapsed time, and ETA
- Resource retry or cleanup state
- Task, client-run, and attempt identifiers
- Terminal exception and traceback details

Not every library exposes incremental model-loading or generation callbacks. An indeterminate phase with liveness evidence is more honest than a fabricated percentage.

When a run is already active, choose **Queue** in the Run menu and submit the current graph. MoDiff keeps the active task running and appends the new graph snapshot to the serial FIFO queue. The active run retains canvas ownership until the queued task starts, and the button returns to **Run** when no active or queued work remains.

When a run seems slow, check its active phase, last update, step counter, logs,
and resource monitor. Continued step progress or accelerator activity normally
means slow-but-live execution. A static phase with no websocket heartbeat, log
activity, or resource activity for an extended period is more likely to need
recovery. During denoising, completed-step duration gives a useful rough
estimate for the remaining steps. See [Troubleshooting](troubleshooting.md#a-run-is-taking-much-longer-than-expected)
for phase-specific checks.

**Stop** requests interruption; some native library calls may not stop until control returns to the backend. Do not terminate the process during a model write unless recovery requires it.

## Gallery And Imported Media

Gallery contains generated outputs synchronized from the backend and media imported through the client.

Generated views:

- **Grid**: cards and common actions
- **Inspect**: one output with metadata
- **Compare**: two compatible image outputs and settings differences
- **Lineage**: root/branch/rerun relationships

Common output actions:

- Open or inspect media
- Select/compare compatible images
- Favorite
- Download media
- Download a metadata workflow package
- Download an image with embedded MoDiff PNG metadata where supported
- Restore or rerun the saved workflow
- Send the output to an edit/reference flow
- Copy metadata
- Delete the record

Backend Studio history persists output metadata and managed media so Gallery can recover after browser state is cleared. The client keeps a bounded recent view rather than an unlimited in-memory history. Deleting a record is not a secure-erasure guarantee for logs, caches, backups, or previously downloaded exports.

The main node preview remains the most recently completed output for that workflow and field across workflow-tab changes, browser-tab changes, and refresh. It moves into Previous only after the backend accepts another run that can produce that same preview field. Queueing work never cancels the active run. If the accepted run fails, is cancelled, or completes without an output, the prior record remains in history and is not silently promoted back to current.

Imported media is uploaded through the backend when connected. If backend persistence fails, the browser can use a temporary object-URL fallback for that session. Importing a workflow package accepts MoDiff JSON or a PNG with compatible embedded workflow metadata.

### Continue editing a saved image

1. In **Gallery**, choose **Restore workflow** on the result you want to edit. Opening the same template independently starts a separate history.
2. On the restored image Preview, choose **Continue editing**. In **Version history**, select the current result, an earlier version or a batch item. The image files must still be available on that server.
3. Choose **Use as source** to replace the first image on the connected reader. Other references, masks and settings stay in place. Undo reverses the replacement.
4. To try a different model, or when there is no single source reader, choose a compatible editor under **Edit in** and select **Open new edit**. The original tab stays open.
5. Check the prompt and any required guides before choosing **Run**. Selecting a version or opening an edit does not start generation.

After a server restart, **Restore workflow** shows the selected Gallery result
from its retained file, even if the same workflow ran again later. Once the
restored tab starts a new run for that field, its own run takes precedence.
If the new run fails or is cancelled, open the earlier result in Gallery to
view it again. Keep the retained files on the server for as long as you need
the previews.

## Export And Restore

The top-bar **Export** menu provides:

- **Workflow package**: Studio metadata, visual graph, API graph when available, and active workflow output context.
- **Latest output package**: selected output metadata plus a restorable workflow snapshot.
- **Open Gallery**: direct access to output/import actions.
- **Workflow JSON** and **API graph JSON** are available under **Export → Graph files and services**.

Exports can contain prompts, file references, model repositories, graph structure, seeds, settings, and provenance. Inspect files before publishing them. See [Privacy and security](privacy-and-security.md).

## Node And Selection Actions

Right-click a node for actions such as:

- Run from node or branch preview
- Duplicate
- Collapse/expand
- Reset size
- Clear backend cache for the node
- Copy node information
- Inspect issues
- Delete with connected edges

Selecting nodes exposes a selection toolbar. Studio can surface editable fields for one selected custom-graph node, and it can pin useful graph inputs when no node is selected.

Port colors communicate backend data categories. Connection validation still comes from the live node registry; matching colors alone do not make two handles compatible.

## Failure Recovery

When the backend reports a node failure:

- The node receives an error state.
- Queue records the task/attempt.
- The failure dialog shows the available task, node, exception, message, and traceback context.
- Out-of-memory failures can offer **Release accelerator cache**, which calls `/runtime/gpu_cleanup`.

After an accelerator failure:

1. Stop repeated/loop execution.
2. Release accelerator cache.
3. Return to a known Auto plan or reduce model/input size.
4. Restart the backend if the device remains unhealthy.
5. Preserve a minimal redacted exception before retrying if you intend to report the bug.

## Manual Smoke Test

This test avoids claiming real model support when only the UI is available. Use an installed lightweight model for live steps.

1. Start the backend/client and confirm the connection button reports Connected.
2. Open Setup; refresh and confirm runtime, node capability, and model/cache requests complete.
3. Create a new workflow and choose Text to image.
4. Confirm Studio creates one managed graph and Auto reports either a concrete ready plan or an actionable setup blocker.
5. Press Sync twice; verify node/edge counts do not grow.
6. Switch to an edit or control task; verify required media/model issues appear before Run.
7. Switch back; verify obsolete Studio-owned nodes are removed without deleting unrelated manual nodes.
8. Start a second workflow tab, change its prompt/viewport, switch tabs, and confirm both snapshots restore independently.
9. Open Templates and inspect at least one recipe's inputs, defaults, Gallery proof state, and model requirements.
10. If a small model is intentionally missing, start its install and confirm Models, Setup, and top-bar download state agree.
11. With a runnable plan, perform one one-shot run and confirm Queue attributes progress/failure to the active workflow.
12. If output completes, confirm Gallery can inspect, download, restore, and export the workflow package.
13. Import that package into a new tab and confirm readiness is recomputed for the current backend rather than blindly trusted.
14. Stop the dev processes with the repository stop script and confirm unrelated listeners are left untouched.

For automated UI coverage, run `npm run check:ui`. It uses mocked backend routes and proves client behavior without downloading or executing a real model.

The Models window separates local files from supported model variants. A metadata-only
or incomplete Hub snapshot stays visible for diagnosis. A verified selection confirms
the selected files; running the workflow also depends on its requirements. Search
accepts a repository, variant label, or task. The download view shows the cache
destination and available capacity when the server reports it.

On shared-memory accelerators, Resource usage shows the accessible pool and dedicated
reservation separately. The compact gauge names the busiest measured resource. Storage
shows free space for model downloads, managed Studio outputs, and default disk offload.
Setup lists requirements for the inspected workflow first. Use **Show other runtimes**
to explore additional installations. **Review runtime** opens the package named by a run issue and keeps its controls visible while they have keyboard focus.

### Reviewing a run and navigating the canvas

Select a completed run in Queue or Session activity to see that run’s output. Use
**Open workflow** in the preview to inspect its stages. A result in Gallery has
a **Download** menu for the available file and recipe formats. **Result details**
opens its generation settings and provenance. Restoring a result uses its saved
workflow name when available.

On a narrow screen, the canvas keeps its width as the libraries and workspace
open one at a time. **More toolbar actions** contains file, setup and export
controls. Use **Ctrl+K** (or **Command+K**), type a command and press Enter.
The arrow keys move through available commands. Keyboard users can jump to
the canvas from the first navigation link or resize a desktop panel by focusing
its separator and pressing the left or right arrow.

## Working on a small display

Use **Focus source**, **Focus result** or **Fit workflow in view** on the
canvas. These controls move the viewport without rearranging your graph.
Model Setup exposes technical image settings in Advanced. A private template
can be ready for Custom while Auto has no plan. Check the model revision,
files, runtime, terms and required inputs before opening it. The Auto check
shows a partial estimate only for resolved model owners. Expand **Plan
diagnostics** to see the original backend message.

If opening a dialog fails, use Retry or close the message. After a deployment,
save your graph before reloading the page. A missing offline Gallery copy
does not prevent online previews. Install the copy for offline assets.
