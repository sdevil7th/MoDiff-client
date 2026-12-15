# MoDiff Client Architecture

Ordinary stages open as a single task node. **Edit stages** or **Edit stage connections**
opens the owned operations on the canvas. **Done editing** returns to the same stage
and keeps edits to its controls and wires. The optional instance presentation flag
`stageEditorOpen` records this explicit view independently of execution. Older
workflows with only the Block expansion flag open as ordinary stages. **Convert to
independent nodes** is a separate, confirmed change to the workflow structure.

Ordinary visual stages follow native model-contract visibility. A scoped metadata
reply that enables an editor omitted by the original model adds that editor to
the effective instance interface, preserving its value, wires, reusable
definition and any deliberate interface removal. Later incompatible models hide
that editor while retaining its value for switching back. Explicit User Node and
registered Block interfaces keep their existing public-control visibility policy.
Numeric editors display retained values outside a newly selected model's bounds
as invalid. Opening, focusing or leaving the editor does not silently clamp the
execution value. An explicit edit uses the existing model bounds and participates
in the normal Undo/Redo history. A model switch is one user edit, including
updates that the selected model signals to downstream nodes. Reapplying a
received signal during Undo or reload preserves the Redo history.
This document describes the current frontend structure, ownership boundaries, data flow, persistence, and extension points. Update it in the same change when a subsystem moves or a public contract changes.

## Guided image prompts

The prompt textarea reads a bounded, declarative `fieldOptions.captionGuide`
from the selected operation. Keep the node generic. The backend declares
task choices, visibility rules and serialization order. The client renders
placement boxes, colour pickers, lettering and change or preservation lists.
The workflow still stores the exact prompt string. Applying a draft commits
one field update. Cancel, unsupported JSON and intervening changes must leave
the original intact. Keep raw text available for advanced captions.

Exercise plain prompts, every supported menu entry, reverse-direction box
drags, numeric coordinates, source order, model switching and save/reopen.
For matching source dimensions, preserve inactive custom sizes and wired
ports. Keep private evaluation examples outside public template eligibility.

An enabled local extension can advertise `params.pipeline.promptPreview` on
the live node registry. The existing prompt editor offers its action only
for a matching image pipeline and task. For example, the optional Magic
Prompt action appears beside **Compose the scene** or **Direct the edit**.
Choose **Use Custom memory** if prompted. Review the source images in
Media Input and the device in Model Setup, then choose **Preview**. Review
any requested terms for the exact model and revision. Only
the connected loader, a direct image reader when editing, and the enabled
prompt extension enter the queue. Save an upstream generator's result and
use it as a local file first. Preview never invokes that generator or
imports a URL. Use **Load Image** for multiple local references. The
provider checks that the reader returned every selected image.

**Regenerate** changes the suggestion seed while keeping the original
instruction and image seed. Review the complete caption before **Apply
prompt**. This updates the prompt in one undoable edit. **Restore original**
works after reopening a saved workflow even if the extension is disabled.
The workflow retains the original instruction, the applied text and the
suggestion seed on the prompt field. Consider both texts private when
sharing workflow JSON. The executable graph contains only the active
prompt. A manual prompt change removes the restore record in the same edit.

The temporary request belongs to one tab and node. The canvas and inspector
share its in-memory status while the page is open. A changed worker, pipeline,
prompt, image order or source invalidates the result. Closing a pending
dialog only hides it. Use **Stop preview** to request task-specific
cancellation. If the worker restarts to stop a preview, wait for its
cancellation receipt before requesting another. Reconnection only checks
status. Opening a workflow cannot enable an extension or run Python.

## System Boundary

MoDiff Client is a browser application. It does not execute model pipelines itself.

```text
React/Vite client
  |-- HTTP requests: registry, files, models, queue, graphs, outputs, setup
  |-- Websocket: node definitions, values, task state, progress, failures
  `-- Static assets: built bundle and template Gallery
          |
          v
MoDiff Python backend
  |-- node registry and graph executor
  |-- reviewed Hugging Face model-library adapters
  |-- model/artifact/optional-runtime management
  |-- files, previews, uploads, workflows, and Studio outputs
  `-- integrated static-file host
```

`app.config.ts` chooses the HTTP origin. In an integrated build it defaults to `window.location.origin`. In development, Vite proxies the paths listed in `vite.config.ts` to `VITE_BACKEND_PROXY_TARGET` (default `http://127.0.0.1:8088`). `VITE_SERVER_ADDRESS` bypasses that same-origin default and should be used only with deliberate cross-origin backend configuration.

The frontend treats backend responses, websocket messages, local storage, dynamic node definitions, and imported packages as untrusted data at their boundaries. Use parsers/type guards before storing or rendering them.

Task telemetry distinguishes omission from explicit `null`. Omitted fields in a
partial or legacy message preserve the previous observation; `null` clears it.
Keep that distinction through websocket handling, HTTP queue coercion, current
tasks and session-history merges. Otherwise loader component/shard/step details
can remain visible after sampling or decoding starts. The task store retains
nullable observations, and presentation omits them rather than substituting zero.

Backend field metadata may declare `requiredWhen: { field, equals }` alongside
an optional static `required` value. Graph Fix and Run readiness evaluate the
same read-only string-selector condition against the current registry. They
retain saved values and wires, including older nodes without that metadata.
An unknown, malformed or connected selector keeps the static requirement;
inspection never executes a supplier or guesses its computed value. Runtime
validation remains authoritative. Ordered media references use this for the
selected image/video/audio input; the initial list and video soundtrack remain
optional. This contract is generic and adds no model-specific frontend branch.

Run readiness also checks literal `filebrowser` fields. Unannotated editors on
normally validated nodes are mandatory; explicit optionality and dynamic
skip-validation remain respected. Raw, immutable and saved definitions stay intact.
Empty paths/collections and blank collection members block submission without
inventing another node or changing the graph. Optional selectors remain optional.
This checks input presence, not filesystem access or decoding; backend boundaries
remain authoritative.

For ordinary graphs, a declared media or text preview linked by `dataSource` to
an output port establishes a visible output even after its node label changes.
Input-backed players and label widgets do not establish an output. The existing
connection, required-input, disabled-node and resource checks still apply;
recognizing a preview does not authorize execution or qualify its result.

The backend may use official model libraries maintained and published by Hugging Face, but the client remains runtime-agnostic. It renders backend-declared task inputs, parameters, outputs, missing optional runtimes, and readiness instead of selecting library classes or maintaining model-specific execution branches. The browser never loads a model runtime or invokes a hosted inference provider.

## Technology

- React 19 and TypeScript
- Vite 8 and Tailwind CSS 4
- `@xyflow/react` for graph rendering/editing
- Zustand for client stores and persistence
- Headless UI through local wrappers where focus/keyboard semantics are nontrivial
- Lucide React icons
- Local MoDiff toast/snackbar provider
- Node's test runner for unit/contract tests
- Playwright for mocked browser flows

`src/theme` owns visual constants; `src/ui` owns reusable presentation primitives. Feature code should not create a parallel design system or state framework.

## Bootstrap And App Shell

- `src/main.tsx` mounts the app inside `ModiffSnackbarProvider`, `WebsocketProvider`, and `ReactFlowProvider`.
- `src/App.tsx` owns the top bar, left rail/panels, central canvas, workflow tabs, right workspace, and app-level Gallery/issues dialogs.
- `src/components/TopBar.tsx` owns New, workflow Save/Save as, Export, graph-fix review, Memory, Run mode,
  context-aware Run/Queue, Stop, runtime-resource status, model/template/settings/Gallery openers, progress, and connection controls.
- `src/components/Workflow.tsx` owns the React Flow canvas, graph/node drops, node search, connections, selection, and canvas-level dialogs.
- `src/components/WorkflowTabsBar.tsx` presents local workflow snapshots managed by `useStudioStore`.
- `src/components/WorkspacePanel.tsx` owns the right-side Studio, Queue, Setup, and conditional Run-as-app tabs.
- `src/components/GraphFixDialog.tsx` presents deterministic repairs produced by `src/studio/graphFixer.ts`; fixes remain
  explicit user-reviewed graph mutations.
- `src/components/RuntimeResourceMonitor.tsx` reads the bounded `/runtime/resources` snapshot for top-bar monitoring.
  During execution its allocator counters may be explicitly paused to prevent native allocator probes from blocking
  the model worker. The popover explains this state; it does not substitute zero or cached readings for unavailable
  values. OS resource samples and the execution's final resource measurements remain separate contracts.
- `src/components/RuntimeOptimizationsCard.tsx` owns the Setup UI for optimization catalog, jobs, receipts,
  qualification, isolated-environment activation, and rollback.
- `src/components/LeftLibraryPanels.tsx` implements template, Gallery/media, model, and related left-rail libraries; node and workflow lists have dedicated components.

The app shell is responsible for arranging features, not duplicating their domain state.

Startup recovery preserves a selected nonempty, dirty, or backend-saved editing
document. If that document changes while recovery is pending, automatic navigation
is cancelled. The activity shelf still reports a running task and opens it on
explicit selection; a fresh empty session can recover its snapshot. Recovery
must not mutate the running graph or steal the user's editing tab.
The empty-canvas workflow launcher opens after startup completes. If discovery
fails, the startup dialog owns keyboard and pointer input until the user retries
or dismisses the error and opens a fresh workflow.

Workflow snapshots and portable packages may omit the viewport. Import and
restore retain the current valid camera when it is absent or rejected by the
existing viewport normalizer, without changing graph content or provenance.

## Graph State And Mutations

`src/stores/useFlowStore.ts` is the source of truth for:

- Nodes, edges, and viewport
- Node selection/cache/execution presentation state
- Graph history/undo-redo
- Visual-to-API graph export
- Connection status and signal propagation

Mutation logic is split into:

- `flowNodeMutations.ts`
- `flowConnectionMutations.ts`
- `flowGraphMutations.ts`
- `flowGraphExport.ts`

The store persists only nodes, edges, and viewport under `modiff.flow`. Runtime, history, and in-flight state are not persisted. A legacy `reactflow` key is migrated when present.

Native Delete uses `removeElements` in one history transaction, including selected
nodes, descendants, incident edges and separately selected edges. The existing
Block deletion checks run before removing any selected wires. One Undo restores
the complete graph; a rejected structural deletion leaves the selection intact.

Single-action whole-pipeline generation uses its ordinary node card. Loading a
workflow with an authored pipeline field set restores the registered actions
for those fields and retains the selected contract's field inventory.
Presentation changes preserve the ordered executable graph.

Built-in grouped stage cards use the ordinary node surface with the existing interface,
bindings, and graph lowering. A saved expanded stage restores as a single card.
Shot groups and reusable Blocks keep their composition controls. Inside an
authored Shot, the generated image input, encoding and generation stages use
ordinary cards. The generated assembly stage uses the same surface. Older
unmarked user Blocks retain their saved form. Supported inactive image-encoding
sockets are derived read-only from backend operation contracts. Connecting one
uses `encodingNodeConnection` and the existing route planner to materialize real
stage endpoints and commit the selected wire in one history transaction; it does
not open the general media-attachment dialog. The smallest admitted extension
must retain existing operations and cannot introduce another required media role.
Default-backed creative values are preserved as well as explicit edits. Lazy
socket handles never enter persistence or API export, and displaying them alone
does not add an executable image stage. Existing real sockets use ordinary wiring.

Connections are validated against handle/input rules. A normal input accepts one incoming edge unless the backend definition exposes spawn/multi-input behavior. `exportGraph(sid, targetNodeId?)` converts the visible graph into the backend graph payload.

`nodeConnectionMatching` shares direction and type matching between the drag-to-add
popup and the inserted connection. It uses the same normalized type compatibility
as ordinary wires, includes `isInput` controls, and respects direction even when
the dragged port is untyped. Suggestions retain installed custom nodes and
deduplicate exact registry aliases while excluding structural groups/loops.
The popup ranks likely continuations from the origin node, handle direction and
declared type (for example, Preview Image after an image output), then presents
built-in/Block and enabled custom-node results in independently collapsible,
independently scrolling sections under one shared search.
The popup searches the executable registry independently of the left library's
view. For every backend pipeline contract that publishes an `actions` map, it
also checks the loader's current task signal before suggesting or accepting a
consumer whose connector declares `signalCompatibility.action`; a text-to-image
pipeline therefore cannot be wired to unconditional generation, and a video-only
pipeline cannot be wired to a video-plus-audio action.
Component inputs can declare a generic signal-driven options map through
`onSignal: { action: "value", prop: "options", data: ... }`. The same map is an
executable compatibility contract for suggestions, direct connections and
reconnections: a source signal with no non-empty option set is rejected. This
also applies to custom nodes that publish the declaration, without client-side
knowledge of Scheduler, Guider, Layers, or model-family names. When a valid
signal changes a single-select field's options, an invalid previous value moves
to the first allowed option; multi-select fields retain only allowed values. A
later source-model change that makes an existing component connection invalid
disconnects that edge and reports the reason before execution.
The more general `signalCompatibility` connector metadata supports exact
string-signal allowlists and structured action contracts. Built-in Modular stage
nodes derive those allowlists from the backend registry, and custom nodes can use
the same declaration. `connectionRole` plus `signalCompatibility.role` separates
same-type components such as denoiser, VAE and scheduler even when they share a
pipeline identity. `required: true` rejects a broad same-type producer that
does not declare a semantic signal; an empty declared value remains pending until
model selection publishes its identity. Pipeline-transform nodes relay the
structured signal so compatibility and dynamic fields survive a chain.
It cannot infer tensor shape, image-channel, model-weight or arbitrary custom-code
semantics from a nominal type, so runtime validation remains authoritative. New
node data is cloned so edits cannot mutate a registry definition. Catalog
enumeration stays in the popup's lazy `nodeConnectionSearch` module, outside
canvas startup.

Expert's Stages panel also resolves connected starters from `POST /operations/starter`.
An explicitly validated evaluation runtime can publish a separate, bounded
`evaluationAuthoring` namespace for Custom memory authoring. Its private profiles
join the same generic model picker and starter path. A reviewed identity can have
internal presentation typing for future templates without becoming a runnable
Studio capability. Explicit contract-only and display-only records must retain
false Automatic/template/Gallery/live flags and no published execution profiles,
runnable modes or qualified modes. The separate private authoring namespace
remains authoritative; presentation typing does not change its starter or grant
qualification.
The parser rejects any collision with an existing public pipeline profile, and
selection and Apply both require Custom memory. Ordinary runtime discovery omits
the namespace and retains the existing choices.

The template browser can offer private examples for an installed evaluation
profile. The client requests `/expert_templates` only after discovering an
evaluation descriptor. A card must match one private profile and repository.
The backend rechecks the selected runtime and bundled file on open. Local
previews and optional source bindings require the exact file in the managed
work directory. Missing files leave the source editable. Opening uses the
normal model terms check and graph importer in a new Custom memory tab.
This path grants no Gallery rights, public template eligibility, or Auto
qualification. A saved workflow keeps its own device, input and memory policy.

Compatible evaluation models remain visible while Automatic memory is selected,
with a Custom-memory requirement. Searching by model or repository ignores
spacing and punctuation. An explicit button changes the current workflow to
Custom; browsing, cancelling, or changing memory never selects or runs a model.
Optional evaluation `adapterAuthoring` uses the existing immutable policy parser
and requires current verified runtime metadata, the exact selected task/profile,
and all declared loader controls before normal Add/Edit LoRA is available. It
does not expand the public model union or grant Auto support. Optional per-task
`authoringRecipes` select a current declared starter; its enhancement offer is
attached after ordinary media/output completion without enabling a provider.

Model Setup's model/task change resolves these offers from the exact selected
public or evaluation descriptor. A public offer does not require Custom memory;
evaluation descriptors retain that separate guard. Preview and Apply preserve the
declared recipe identity, and changing models only attaches the enhancement offer.
Enabling its provider remains an explicit action.

An optional per-task `rawAuthoringRecipeId` declares a distinct raw-prompt
alternative. Explicit Enable selects that exact alternative for a null layout,
or the original declaration for authored regions. Both fresh responses must
declare identical parent operations, bindings, values and edges. Selection and
Enable commit together; existing bindings and explicit structured recipes are
not migrated. Missing, malformed or changed metadata refuses without mutation.
Optional `rawAuthoringRecipeChoices` adds at most four unique, labelled raw
alternatives, including the declared default. The pre-Enable selector changes
only a local choice. Enable revalidates the exact selected recipe; an explicit
raw choice refuses a structured layout instead of selecting a different provider.
The existing parent identity retains that choice through Disable and reload.
These choices grant no runtime installation, resource fit or model qualification.

Static registered fields render versioned option availability from the current
node registry, including after a cross-platform import or registry refresh. This
projection preserves saved values, labels, membership and graph/recipe hashes;
an imported-only or ambiguous option remains unavailable. Dynamic actions and
`optionsSource` retain their existing authority and consent. No registry refresh
changes an authored selection or performs an install.

The backend supplies ordinary node schemas and reviewed connections; the client
assigns canvas IDs through the normal node factory. The result is a normal graph,
with no template receipt or additional execution representation. Users can build
the same stages manually with native typed wires and add an output Preview, Save
or Export node. Plain scalar aliases such as `text`/`string` and `bool`/`boolean`
match in native connections; media collections and model objects remain distinct.

Fresh lyric-video templates use the declared audio starter plus their actual
visual sequence, composition, upscale, lyric overlay, timeline fit and AV export
nodes. The soundtrack's stored branch prompt overrides the advisory root prompt
at creation, and the primary audio task selects its immutable model independently
of the final video media type. The new graph has no managed Studio binding, so
later finalization and reopening cannot reapply the root prompt or a historical
forced-math policy. Ordinary node edits remain authoritative. Existing managed
documents and registered definitions retain their original contracts. This
authoring behavior grants neither Auto admission nor model/output qualification.

`operationAuthoring` is a versioned, advisory annotation on those ordinary nodes.
It stores the selected operation, initial visible defaults and retained unsupported
settings. It does not grant execution permission or replace node params.

When an exact video owner publishes both video-only and synchronized AV operations,
the backend starter selects the one generation operation in its reviewed source
recipe. The wire parser accepts only the bounded owner-plus-one-consumer partition,
with the same declared pipeline socket and a concrete video output. Both operation
contracts remain available; a new starter does not imply two generation runs.
Across an explicit implementation change, a renamed media output can retain an
external connection when both contracts declare media, the former node has one
compatible media output and the selected implementation has one best destination.
Multiple compatible results remain a review issue. This does not infer tensor,
model-weight or custom-code compatibility from a shared type.
Backend-declared `sharedInputs` bind seed controls of stages that continue one
generator. `operationSharedInputs` validates their loader scope and membership;
ordinary parameter edits update the group under one history transaction. Export
uses one random draw per group and rejects inconsistent literals or input sources.
Untouched random-field controls use the declared default before unwrapping the
stored value, so Run and inspection retain a locked zero seed consistently.
New stages inherit the existing shared value; a connected custom source is wired
to every member. Distinct loader branches remain independent. No additional
execution representation or model-family dispatch is introduced. The lazy
`operationAuthoring` planner walks one loader's connected canonical stages,
retains compatible user overrides and custom branches, and previews incompatible
wires and retained settings. Required conditioning comes from the exact upstream
task; instruction editing and image-to-image remain distinct choices.
Changing a Python action or its bound pipeline assigns a fresh runtime ID and
reconnects compatible edges; generic Python instances can retain pipeline-specific
state even when the action name is unchanged. Same-binding actions retain their
IDs, and all adapted stages retain their positions. Exact model round trips
recover archived IDs. Unmatched canonical
stages remain disabled with their saved data. Existing nested Blocks are left
intact and use their composition inspector and structural editing commands.

Resolved dynamic `layerconfig` fields may use dotted module paths with numeric
indices only when the backend also declares the path as a selectable option.
Reserved/empty path segments, undeclared paths, operation ports and ordinary
parameter names remain subject to strict validation.

An optional `layout_conditioning` value uses the built-in `layout` editor only
when its field declares `fieldOptions.layoutConditioning`. Version 1 retains
its original placement/source grammar and declared reference count of 1–8.
Version 2 declares explicit `place`, `relocate` and `remove` actions. Removal
uses a null target box and requires a bound source; placement has no source.
Both versions use normalized XYXY coordinates, at most 32 unique region IDs,
4096 Unicode code points per description and a 64 KiB compact UTF-8 JSON limit.
Text is preserved, including whitespace; unpaired surrogates are refused.
Raw mode stores `null`. Edits use normal parameter history and Block bindings
and never rewrite the prompt field. The backend owns effective serialization.

Source tools remain disabled unless the selected version-2 descriptor declares
`supportsBoundSourceRegions: true` and the operator reads an actual encoded
reference summary through the ordinary cache route. The string output
`layout_reference_summary` on the actual Image Encode supplier is joined to its producer's persisted task, attempt,
run-input hash, workflow and exact current source ancestry. The comparison uses
durable signal declarations: runtime `signal.value` payloads
are discarded from both live and saved ancestry, matching task persistence.
Source values, wiring, signal declarations and task identity remain checked.
Cache reads expand the same executable graph as Run and use its canonical leaf
IDs for ordinary, visual-stage and expanded Blocks. A persisted snapshot may
omit rendered children; those leaves are resolved only from the validated
execution projection, never by guessing presentation aliases.
A genuine encoding
cache hit may retain its earlier producer identity; the client does not relabel
it as a fresh computation. Image Encode can publish a new summary independently
of a Prompt that correctly refuses stale source IDs; re-encode that source branch,
read its summary and explicitly rebind the saved region. The compatible Prompt
summary remains available, but the widget reads the actual incoming supplier.
The summary describes up to ten ordered references,
their content identities and original/processed dimensions. It is local display
context, not an opaque execution receipt. Source/owner/graph changes mark it
stale, and each saved source region requires explicit rebind to a current ID.
An explicit region edit may retain identical already-stale siblings so several
regions can be rebound, removed or reordered one at a time. Every changed or new
region must satisfy the current verified source context; the complete layout
retains its error until all saved sources agree. Whole-layout validation and
backend execution never use this authoring-only exception.
The backend independently verifies the same process-local receipt in Prompt and
Denoise against actual images, processed tensors, owner and tensor versions.
Imported counts or summary strings cannot grant execution authority. A declared
editor does not grant model support, resource fit or runtime readiness.

Generic workflow model descriptors can also carry optional immutable artifact
inventories. Model Manager keeps the existing native selection as its default;
`weightFormatSelections` adds up to two exact FP8R/NVFP4 repository, revision and
file selections through the existing Install/Repair action. These rows require
the existing public execution-profile and selected pipeline-support joins.
Private or unavailable profiles are excluded even if raw capabilities contain
download metadata. Installed files are labeled **Installed**, separately from
execution support, qualification and required-runtime status. This discovery
path does not extend the legacy Studio model union or infer Auto/template grants.

The same generic inventory may declare `defaultWeightFormat` as `native`,
`fp8r` or `nvfp4` for new drafts. A non-native default must match exactly one
declared format selection for the capability's own repository and sole immutable
revision. The ordinary backend starter supplies the resolved field value together
with its selected profile's size and compute dtype. The client validates the
declaration and copies that starter through the existing node factory. Discovery,
opening saved graphs and Run never apply these creation defaults over authored
values. Defaults do not establish installed files, resource fit or qualification.

Backend-resolved operation schemas suppress mount-time selector initialization
and automatic signal actions that would replace exact-profile metadata with
generic family defaults. Signal transport, connection-driven control visibility
and explicit user actions remain active. Derived field-action updates are not
marked as authored user choices; this prevents automatic option normalization
from pinning a default guider across subsequent model changes.

The change applies through `operationGraphTransaction`, using the existing history
transaction, rollback and connection reconciliation. It rejects concurrent canvas
edits, tab changes, active gestures and ambiguous/shared loader ownership. The
model-picker preview excludes only the derived `hidden`/`disabled` parameter
availability flags on ordinary operation nodes from its comparison; values,
authored markers, contracts, bindings, wires and layout remain protected.
Untouched siblings keep their latest availability metadata when committing.
One Undo/Redo restores the complete edit. Imported hints are validated before use;
legacy graphs are not converted on open. Stage inspection shows defaults,
overrides, connected fallbacks and retained settings separately. Retained settings
are not automatically restored or included in execution parameters.

`workflow/visualOperationGroups` composes backend-declared encoder and guidance
roles into workflow-local V2 Blocks. A user-source provider marker identifies the
presentation recipe; it grants no authority. The existing effective graph is the
only executable content. Authoring adapters resolve current public bindings to
ordinary leaves, invoke the existing operation/media planner, then restore the
visual grouping while retaining the immutable definition snapshot. No library
write occurs. Task/model replacement keeps fresh runtime IDs where required;
collapse/expand does not invalidate execution identity. Shared input edits and
export resolve the same connected loader scope across group boundaries.

The same projection supports direct audio Model Setup and native audio
decode/export output groups. Audio Output derives its wording and preview from
the contained media contracts and uses the existing `UIAudioField`. The ordinary
node shell reserves the shared audio minimum width for declared Block previews
as well as ordinary `ui_audio` parameters. Whole-pipeline audio generation stays
integrated, and transcription retains text output. Backend-published selected
adapter policies use the same strict profile/artifact/task join for image and
audio; authoring permission does not enable Automatic memory planning or qualify
model execution. See [audio workflow stages](audio-workflows.md).

Fresh ordinary video drafts group their adjacent native sampler and decoder as
Generate before grouping Video Output. An intervening upscale or an independent
soundtrack keeps its own operation and feeds a separate file exporter. The
encoded-frame alternative validates the same owner and conditioning chain when
decoding must remain inside the native generator. Input file pickers retain their
own media previews; those are distinct from execution output preview bindings.
Image Input, Video Input and Prepare Mask retain their actual typed source and
preparation nodes. Finite scalar/media union boundary types such as
`video|str|image` preserve every native alternative in the canvas and both
validators; nested collection expressions retain their exact identity.

New eligible starters opt into grouping; saved workflows require an explicit
group action. Complex manually nested/mirrored interfaces fail closed during
automatic adaptation, with an explicit editing instruction instead of data loss.

Approved image Encode Inputs and image/audio Guidance compositions render through
the ordinary node shell, not the expandable Block frame. Their canonical V2 data
still owns values, interfaces and execution. Inspection is read-only; Separate
stages is an explicit undoable structural edit. The interface inspector includes
visible optional encoding sockets and labels their deferred stage preparation.

Fresh eligible native image drafts present **Model Setup → Encode Inputs →
Denoise → Image Output**. Encode Inputs contains its actual encoding and Guidance
leaves. Its Guidance disclosure hides controls only; the backend-declared Enabled
setting changes execution. A route without Guidance has no empty Guidance section.
Combined input groups use presentation provenance `modiff.visual-stages.v2/inputs`
so switching to a route without Guidance and back retains this layout. The graph
and executor still use the existing Block V2 contract. Historical v1 groups retain
their separate layout until the user selects **Combine encoding and Guidance**.
Combine and Separate each commit one history transaction. Combine creates a new
workflow-local definition from the current leaves; it never writes saved library
definitions. Current values, control labels, seals and explicitly removed controls
survive the conversion. Unsupported integrated or whole-pipeline tasks retain their
actual operations; required media and additional branches remain visible separately.

Image Model Setup, Prepare Mask and Image Output use that same ordinary
node shell and `BlockInstanceV2` contract. `visualOperationGroups` selects only
existing eligible leaves: a loader with connected built-in descriptor/configuration
utilities, an exact Load Image/Outpaint Canvas pair feeding both image and mask
to the same masked consumer, or a declared image decoder plus its direct previews.
Fresh native image drafts wrap a single eligible loader as Model Setup and its
decoder/preview as Image Output. Whole-pipeline previews and unrelated/shared
modifiers remain external. Prepare Mask remains an explicit optional grouping.
Explicit stage actions leave other instances untouched and commit one history
transaction; opening saved documents does not opt into new groups. Output preview bindings use the existing V2
preview inventory and backend output-slot authority. Model Setup's projected
loader resolves back to its unpacked runtime owner for the complete ordinary
workflow planner, rather than adapting only the wrapper's implementation. Values,
configured interfaces, immutable reusable snapshots and explicit save/separate
behavior keep their existing authority. For a pinned Hub image stage owner, the
model-change preview resolves the source profile and matching immutable revision.
It describes replaced starter connections as rebuilt and still flags an authored
wire whose target disappears.
Model Setup's Adapters controls follow the real ordered adapter wires. The Add
dialog keeps a local draft until a populated local selection or immutable Hub
selection is accepted; blank rows never enter the executable graph. Hub adapters
require an exact commit, contained Safetensors weight filename and expected SHA-256.
Add, Remove and Move use the same graph transaction and Undo path. Native
`previous_loras` chains and whole-pipeline `pipeline`/`output` chains keep their
declared sockets and backend validation. Shared descriptor/configuration suppliers
stay outside the wrapper; connected scalar suppliers and unrelated branches remain
intact. Sealed controls cannot be changed or removed by these actions. A later
whole-pipeline adapter cannot replace and unload earlier adapters silently.
Current selected-profile `adapterAuthoring` metadata can grant image adapter
edits for an exact task, immutable base pair and registered adapter transport,
independently of aggregate capability and qualification flags. The execution
profile parser validates its bounded schema; the permission resolver rechecks
the current operation, profile, selectors, pins and registry before each edit.
Absent policy retains canonical capability restrictions; malformed or mismatched
policy does not fall back. Add checks the declared owned-row limit separately
from permission to edit or reorder existing rows. Structural inspection and safe
Remove can handle an existing bounded chain without granting new authoring.
Other ordered-chain callers retain their legacy limit. This policy does not
change the effective graph, runtime adapter validation, Auto admission or
installation consent.
Optional groups retain ordinary type-inferred scalar editors even when registry
fields omit `display`. An empty or suppressed field label uses its field name
in the explicit interface; the original leaf field and value remain unchanged.
`visualOperationGroupProjection` contains the ordinary renderer/store's
read-only projection and shared-value planning. Structural grouping stays in
the deferred `visualOperationGroups` planner; Guidance's asynchronous schema
edit loads regrouping only when requested. Public graph helper exports and
the same graph transaction remain unchanged.

`operationComponentBundle` adds explicit **Use component bundle** / **Expose
components** actions through those same workflow stage controls. It consumes
parsed `semantics.suppliedBy` declarations and exact scoped component members;
it does not dispatch on model names. The first backend declaration is native
Qwen text to image. Existing loader-to-stage component fanout is replaced only
where the aggregate provides those exact inputs, preserving loader and stage
IDs, creative controls, the separate Guider, and unrelated branches. Independent
suppliers, modifier paths, literal overrides and alternate aggregate sources
leave the entire consumer's raw path unchanged because static type compatibility
cannot prove the backend's sealed component identity. Breakout restores raw
connections without replacing explicit inputs. Required-input/fix projection uses
`componentBundleInputs`; backend object/role/owner/generation checks remain the
execution authority. Each action commits the existing full-graph transaction,
including visual-stage unwrapping/restoration and Undo. This prototype reduces
Qwen T2I's four loader component edges to three, and leaves template defaults and
previous documents unchanged. No alternate executor or hidden implementation
collapse is introduced.

Guidance interface edits record explicitly removed field bindings in optional
`presentation.removedControlBindings` on the instance. The bounded, unique
`{nodeId, fieldId}` list is visibility metadata, not an execution toggle. Removing
a control materializes its current consumed value on the original stage before
pruning its public override; re-exposing the binding clears the removal. Metadata
refresh/regrouping retains the list, while historical omissions without a removal
record still use the read-only field fallback. Reusable-node saves copy the list
to optional definition `removedControlBindings`, used as initial presentation on
insertion. Both runtimes validate these fields; presentation metadata is excluded
from execution hashes. No document is rewritten merely by viewing its controls.

`workflowDraft` completes fresh image/audio starters with ordinary registered
loaders for typed required media inputs before grouping. It reuses sources only
for equal media roles, keeps masks separate from alpha-mask outputs, and reports
missing/incompatible loader definitions. It does not touch existing documents,
invent media for text-only routes, or infer a tensor from a path-only field.
The declared `mask_composite` task belongs to the Image category, so its fresh
draft includes separate ordinary image and mask loaders and a Preview. Its image
loader accepts the ordered background and foreground inputs; the mask loader
supplies the explicit mask pixels. Task categorization grants no runtime authority.
Execution-spec bindings distinguish empty text (`empty`) from an empty component
selection (`emptyList`). Multiple-choice component fields retain arrays in fresh
drafts and canonical exports, including when quantization is disabled. Backend
validation remains authoritative for every selected component.
Server-reported runtime cache IDs remain transient view metadata. Block layout,
control, child measurement and internal wiring reprojection must derive cache
flags again from those IDs and the current exact graph, including the first
collapsed minimum-height measurement after refresh. A restored tab
reprojects them against its current exact owner graph, so reconnect cache state
survives durable snapshot restoration. Native execution records the actual leaf
ID; cache release retires the IDs acknowledged by the backend. These IDs are
never saved as workflow authority and do not establish resource fit or reuse.

Service and CLI tasks do not need a Studio run context to refresh this transient
cache view. Their successful execution and terminal events request the backend's
bounded `GET /cache` roster, matched by exact runtime IDs. The response must still
belong to the current connection and backend identity; newer cache writes,
release requests and acknowledgements retire older reads. This reconciliation
does not grant progress, parameter, preview or document ownership. Those updates
retain the existing task, attempt and workflow checks.

The media attachment source picker retains the exact node/port values and graph
ordering. Friendly node/field labels add the nearest upstream declared model
repository or local-source context; remaining identical labels use visible branch
ordinals. Read-only Block projections resolve effective controls and exact output
bindings, with immutable instances cached. Unresolved retained crossings add no
display context and remain available for ordinary repair. This context is
presentation only: all existing source choices, stale-selection checks, task
planning, ownership and cycle validation remain unchanged.

Readiness also checks required file pickers in the selected executable closure.
A connected loader output does not satisfy an empty required source file. Current
registry declarations cover historical loader snapshots without modifying their
saved values; enabled incoming file connections remain valid suppliers. The same
inspection feeds canvas readiness and Run admission.

Saved ordinary-node Blocks retain their legacy format until an explicit edit
requires conversion. Their model/task chooser prepares a read-only candidate
through the existing legacy instance adapter. Preview and cancellation never
rewrite the graph or library. Apply commits conversion and model replacement in
one canvas transaction; Undo restores the original format. The current embedded
values, typed interfaces and unrelated instances survive. Editable exposed
controls follow the reviewed replacement only when every mirrored target agrees;
sealed controls and bindings outside the selected loader scope remain protected.
This path shares the ordinary operation planner and existing backend executor.

Required media readiness also checks generic operation ports in the resolved
execution scope, including internal nodes without public Block ports. Current
backend declarations refresh matching saved operation requirements without
rewriting their snapshots. Missing required media remains blocking under either
memory policy; Fix opens the affected visible node or owning Block. Optional
media, blank prompts, tensor/state inputs and unrelated execution scopes are not
inferred to be missing. A compatible enabled incoming connection satisfies this
presence check; file existence and actual runtime objects still belong to backend
validation.

The ordinary Process Image palette facade resolves Image/Mask requirements from
the cached backend operation contract for its current pipeline and operation.
Graph Fix and required-input readiness share that read-only resolution: adjustment,
tiling and stitching do not demand a mask; Mask Composite still does. Inspection
preserves saved fields and wires. Unknown, computed or ambiguous task selections
retain the existing inspection behavior rather than being declared optional.

`blockControlConnectionsV2` resolves root and nested control aliases against the
owning effective graph and external public-input wires. Connected body controls
show their saved fallback read-only, with the source node/port and an explicit
notice; partially wired mirrored controls explain which targets still use that
fallback. Rendering never evaluates upstream nodes or replaces stored values.
Connection mutations reject competing internal/public drivers and sealed-control
bypasses before mutating either the old or proposed wire.

`nodeMeasurementDispatch` batches passive browser dimension reports outside the
ResizeObserver delivery, together with implicit parent expansion. User drags and
resizes remain synchronous; navigation, removals and unmount discard stale work.
This is not an error-suppression mechanism or a claim that all observer loops are
resolved. Selection-only toolbar code loads on the first actual selection and
then stays mounted so focus changes do not discard open dialog state.

The selection toolbar measures the activity overlay within its own canvas
workspace when positioning its controls. An off-screen selection must not dock
over the activity disclosure; opening the list must also leave node actions
reachable. Activity mount/removal and dimensions trigger a scheduled layout
read. Observer-driven state updates stay outside ResizeObserver delivery and
are discarded on unmount. These DOM layout markers carry no workflow state.

Running from a V2 Block root or internal Block selects all enabled terminal
branches in that semantic scope and their contained upstream dependencies.
Wired outside suppliers and their upstream owners remain in the dependency closure
before validation and lowering, including public-input suppliers. Disconnected
unrelated owners remain outside selected execution. Stored internal fallbacks
remain available. Missing
previews never mean "run the whole workflow". Disabled descendants are excluded;
an entirely disabled/non-executable selection produces an actionable error.
The representative node used for run metadata still prefers a terminal media
preview over an intermediate diagnostic; that representative does not truncate
the actual multi-path execution selection.

All execution surfaces, including Studio and Run as app, must submit this graph representation. Do not add a second hidden workflow model.

Registered Clusters, Hub imports, and User Nodes persist one `BlockInstanceV2`
contract. A legacy registered-Cluster migration uses
`registeredClusterCompilerSupplement.ts` only after the backend supplies an
exact current-route or reviewed historical compiler authority. For a reviewed
historical mapping, the destination `BlockDefinitionV2`, effective graph, and
public interface are compiled from a clean current registered route, its
current profile defaults, and its current creator suggestions. Persisted
historical prompts and parameters never participate in dynamic-field
publication or definition hashing; they are copied afterward only into declared
`BlockInstanceV2.values`. Unknown IDs, incompatible concrete JSON/type pairs,
sealed/static graph rewrites, ambiguous semantic ownership, and stale mapping
hashes fail closed. Repeating generation from identical saved bytes is
deterministic, and each converted workflow instance owns an independent values
object.

`BlockDefinitionV2.graph` is the immutable reusable baseline;
`BlockInstanceV2.effectiveGraph` is the only workflow-local structural copy.
`BlockInstanceV2.values` is a sparse override map, not the complete effective
parameter set. After saving a User Node, a fresh insertion may have no overrides
because the saved control defaults already contain the chosen prompts/settings.
Readers and tests must use `blockInstanceValueV2` for effective values; an absent
override must not be confused with an explicitly empty prompt, zero or false.
Registered Diffusers Clusters, catalog-only reviewed Diffusers workflows, and
user-owned Blocks all use the same Block renderer. The pinned catalog currently
maps all 94 reviewed workflows into 1,794 active ordinary V2 graph nodes at a
maximum upstream depth of five. The unpruned source tree remains the discovery
authority, but a Conditional/Auto placement that owns no selected descendant is
not materialized as a portless active-graph node. It remains available in the
Modular Diffusers library for a route that selects it. Structural availability
does not grant Run, Auto, installation, or publication authority.

Exact Modular containment is semantic metadata, not a nested persistence
authority: `placementPath` and `parentPlacementPath` project recursive React
Flow `parentId` relationships, while the effective execution graph remains
flat. Every projected upstream placement uses the shared Block V2 frame and
ordinary node controls/connectors. Fresh instances start every placement that
owns descendants collapsed, so expanding the root reveals one level at a time.
Expansion choices are stored only in
`BlockInstanceV2.presentation.collapsedContainerNodeIds`; executable `custom`
placements and structural `group` placements are equally valid containers.
Saving any projected subtree creates an independent top-level User Node rather
than a nested `BlockInstanceV2`. Subtree extraction filters both public-input
and control `mirrorBindings` to retained descendants, promotes the first
surviving target to the primary binding, and removes `mirrorBindings` when only
one target remains. Crossing edges become explicit sockets; saved defaults use
the current instance values. Retained controls keep their relative order and
receive contiguous zero-based `order` values. No reference to an excluded node may survive in
the saved `BlockDefinitionV2`, and saving must not mutate the source instance.

`BlockSaveDialogV2` is shared by root headers, projected Modular headers and
the selection toolbar. It captures the workflow context when opened, then
`persistBlockSelectionV2Choice` validates that context and the selected
projection's deterministic owner/node identity before any library write.
Nested selections offer workflow-only or save-exact-subtree-as-new. They
cannot update their owner's reusable definition: a projection has no separate
definition identity. A reinserted saved subtree is an ordinary top-level User
Node and can explicitly update its own mutable library definition. Cancel and
workflow-only never write to the reusable library. This changes neither the
`BlockDefinitionV2` schema nor the single `BlockInstanceV2` persistence authority.

Declared controls are also projected onto every containing Modular Block,
including collapsed intermediate containers. Canvas-only `block-control:`
aliases carry the original `blockBindingV2.logicalId`; edits call the same
owning-instance value reducer as root and leaf fields. Mirror bindings are
deduplicated per ancestor. These aliases never enter execution exports,
definitions, graph hashes or saved workflow authority. Initial field actions
are suppressed on projection mount, just as for ordinary projected fields.

`BlockInterfaceDialogV2` shares the deferred Configure Interface editor between
root and internal Blocks. An internal entry point edits that semantic node's
optional, hash-covered `containerInterface: BlockContainerInterfaceV1`; it does
not edit the root `effectiveInterface`. The declaration owns explicit local
ports and controls whose complete primary/mirror target sets lie within that
exact placement subtree. It lives inside the single flat `effectiveGraph`, not
in a nested `BlockInstanceV2` or a second executor. The dialog captures workflow context and
instance state before lazy loading; changes to graph, interface, values or
definition while it is open reject Apply. Connected-port and sealed-control
checks remain in the store/domain reducer. Newly exposed controls inherit the
current effective field value, including explicit zero, false, null or empty
values. Local controls cannot declare independent `defaultValue` or `values`
storage: `blockContainerControlV1` canvas aliases edit the original bound fields
or existing root logical values. Shared root controls retain their complete
mirror semantics. Configure Interface changes only the selected declaration;
ordinary value edits never regenerate nodes, ports or sibling values.
For newly compiled reviewed routes, caller-control mirrors stop at the first
exact selected block declaring that field as both input and state output.
Later consumers inherit the derived Pipeline State value; requested controls
and creator defaults do not change. Existing `BlockDefinitionV2` snapshots and
instances are not migrated on load. `blockDerivedControlRepairV2` diagnoses
duplicate shared bindings using exact contracts and connected state ancestry;
an explicit Graph Fix retargets only verified shared ownership. Sealed,
independent or wired overrides fail closed. The immutable snapshot, logical
values and unrelated graph/presentation state survive repair and Undo/Redo.
`graphFixMaterialization` is loaded with the deferred Fix dialog; planning and
canvas previews stay synchronous without loading mutation-only code at startup.
Internal connection/removal repairs use the pure graph mutations shared with
native wiring gestures. They update the owning instance's effective graph and
rebuild its projection atomically; raw canvas edges are not durable repairs.
`reviewedValuePortsV2` exposes exact declared intermediate outputs using
`state_output__<name>` and collision-safe `state_input__<name>` inputs. Unconnected
inputs carry no literal/default override; adapted media sockets keep their
identity. Loop-member descriptors are not one-shot value producers. Compiled
definition hashes cover the new sockets; saved historical snapshots are not
silently rewritten.
`reviewedStateDiagnosticsV2` follows exact declared state writers and reports
missing inputs on the affected internal node (or its collapsed root). Unknown
ordinary processors stay opaque. Fix's explicit state reconnection rechecks
the graph hash and contracts, adds one edge, and supports Undo/Redo without
requiring unrelated draft errors to be repaired first. The Fix dialog loads
reviewed contracts even when the palette has not yet loaded them.
Boundary aliases expose resolved instance values, so Fix does not mistake a
filled prompt for a missing wire. Cross-boundary source/bridge additions require
explicit adoption or public-interface configuration, not illegal repair edges.
Undeclared descendants inherit the nearest containing local controls before
root controls. Mirrored inputs remain one logical socket with their exact
subtree-local fan-out, not duplicate labelled sockets. This inheritance is a
view only; editing a value does not manufacture another interface declaration.
`blockContainerInterfaceV1.ts` derives legacy surfaces and rebases durable
bindings; `blockContainerEditingV1.ts` validates connected-port/sealed-control
impacts before atomic edits. Save-as-subtree promotes a configured local
interface to the reusable User Node boundary and snapshots effective values.
Adoption rebases all local bindings with their semantic node IDs and validates
the whole incoming subtree atomically, including forward child references.

Optional `containerInterface.previews` binds descendant media/text outputs using
the same strict preview schema as the root. One owner inventory deduplicates
root and local preview sources; each view keeps its own primary/selection.
The nested Configure Interface editor can add/remove/reorder these bindings and
choose one primary. Its choices are filtered through that same schema validator,
including explicit URL/base64 preview widgets, rather than another type-guessing
implementation. Omitted previews in a programmatic interface edit preserve the
prior selection; explicit `[]` clears only that local surface. Root preview
bindings still belong to `BlockDefinitionV2`, so the root effective-interface
editor rejects a local-preview payload instead of silently dropping it. Preview
selection does not change prompts, parameters, connections, sibling declarations,
or media files. Save-as-User-Node promotes the local selection with the subtree.
`blockContainerPreviewViewsV2` reads current owner state without rebuilding the
projection on a run update. Backend preview slots remain the current-output
authority; persisted completed references are compatibility/move fallbacks.
Deletion/replacement protects retained local preview bindings. The shared
Python/TypeScript fixture is `block_container_previews_v1.json`.

Compatible replacement of a preview or sealed-control owner preserves the
target's semantic node ID. It replaces the implementation behind that role;
it does not rebind immutable definition previews or create another preview
authority. Every retained edge, root/local port and control must still resolve
to a compatible field, and preview fields retain their media and display role.
Sealed-control validation still applies to the replacement. Ordinary unprotected
replacements may use the dropped node's semantic ID and atomically rebase their
retained bindings. Neither path silently disconnects incompatible consumers or
updates the reusable library definition.

Root and local boundaries share the same explicit media/file-picker rules.
A matching file browser may carry an image/video/audio input as its path-valued
control; a video picker may decode a declared PIL-frame sequence. Other string
controls do not become media sockets. Preview widgets use their exact `ui_image`,
`ui_video`, `ui_audio` or `ui_text` display to qualify URL/base64 transport.
The earlier 90 compiled admissions have structural nesting/Save coverage in
both runtimes; this is not model-generation qualification. Four subsequently
added ACE-Step audio composites have separate acceptance tracking in the backend
audio completion plan. They reuse the same Block V2 and ordinary audio nodes,
not a fabricated Modular hierarchy. Their Studio model-type identifier is
`AceStepAudioPipeline`; the sealed implementation class is `AceStepPipeline`.
Standard-composite class checks compare the execution profile with `blocksClass`,
while model-type checks still compare with `pipelineClass`. Numeric literal
bindings remain safe integers except the explicit `boundaryFade001 = 0.01`
continuation seam constant. BPM normalization matches the native template path.

Whole multi-root Block drops create a generic non-executing wrapper, rebase all
children/edges/interfaces, bake effective fields, and retain the source public
surface as the wrapper's local interface. A distinct sole-child interface is
not overwritten. There is no nested instance or executor. Layout coordinates
are converted to parent-relative presentation, independently of semantic values.
The new wrapper starts collapsed. A move retains completed preview references,
not in-flight ownership; reusable definitions omit transient media. Nested Run
exports all terminal paths within that subtree and its contained upstream dependencies.
It excludes outside nodes and unrelated sibling branches. `flowGraphExport.ts` supports an internal
multi-target selection using the existing backend `paths` contract.

Ordinary dragging preserves ownership and grows/rebases the owning frame while
preserving world positions of unaffected nodes. Only Ctrl/Cmd drag or an explicit
selection-toolbar action reparents nodes/Blocks. Modifier-drag hit testing uses the
pre-drag frame bounds. Ordinary reparenting and whole-subtree detachment are separate
atomic edits: encoded semantic crossing endpoints preserve links without promoting
them into the reusable interface, and edited values survive without a library write.
React Flow geometry measurements and overlay observation registration are
scheduled outside the current native ResizeObserver delivery. Small ordinary
graphs and expanded composites remain mounted to avoid same-delivery sibling
mounts; large flat graphs retain viewport culling. Native resize errors are not
filtered in the strict diagnostic browser gate. Historical V1 User Blocks use a
lazy compatibility renderer within the shared Block canvas type; current V2
frames and sockets remain eager, and deferred dialogs capture their context
before loading.

Playwright frontends use a port-specific Vite dependency cache. Concurrent live
and mocked runs must not replace the same optimized dependency files beneath
each other's browsers. This isolates the harness, not product errors; native
resize, missing-handle, persistence and gesture assertions remain strict.

The exact Modular compiler verifies every edge endpoint against the actual
declared fields after hierarchy decomposition. Coarse decoder outputs map to
their final selected upstream writer, including `audio` to official `sound`.
The backend retains raw sound in PipelineState and exposes a sample-rate-bearing
audio object to the ordinary export node; missing rate and unsupported batches
fail explicitly, never silently default to 48 kHz or drop batch members.

`BlockDetailDialogV2` defers route-confirmation and composition details, including
recipe derivation, until requested. Node frames and sockets stay eager. A
composition request is cancelled when its recipe changes or the dialog closes;
an old response cannot qualify a newly edited recipe.

At run submission, `modularComposition.ts` reconstructs a structural
recipe against the pinned upstream hierarchy, not the saved User Node snapshot.
This keeps added/replaced/moved/removed upstream placements meaningful after
Save as User Node and reinsertion. Ordinary utility nodes remain ordinary graph
nodes. Unchanged graphs and parameter-only edits keep the original runtime
route. The edited recipe and full placement paths travel with each affected
`ReviewedModularWorkflowStep`; they do not mutate the durable Block definition.
API-graph and portable workflow exports use the same lowering as Run. Selected
workflow specializations (including required inputs) are restored from their
exact reviewed contracts before edits are applied to the unpruned tree.
Loop-member wires determine the ordered upstream loop. Disconnected or cyclic
member chains fail with a named correction instead of silently using the old
order. Exact upstream identities and loader/state ownership remain enforced.
The preview rebuild receipt is still structural evidence, not a model-output
qualification or publication approval.

Customized ownership is source-neutral: optional hash-covered
`BlockGraphNodeV2.parentNodeId` names an existing semantic container in the same
flat graph. Ordinary nodes inserted inside an upstream Block keep their real
module/action and have no fabricated `modularDiffusers` identity. Without this
field, exact upstream placement remains the parent source; explicit parents
may not contradict an existing upstream parent. Missing/non-container parents
and cycles fail strict frontend/backend validation. Shared parent resolution
drives disclosure, layout, local-interface scope, deletion/replacement and
subtree saving. Saved subtrees remove only parent references leaving their
copied scope. All other ownership and current field values remain intact.

`blockDropTargetsV2.ts` performs shared deepest-visible-container hit testing
in absolute graph coordinates. Ordinary palette nodes and exact Modular or
saved User subtrees use one insertion/adoption history transaction, including
rollback on failure; they cannot leave a detached canvas child. Saved User
subtrees carry baked current values and rebased local interface bindings.
Independent multi-root Blocks use their existing explicit public interface on
a generic wrapper; this path never guesses an interface or discards connected
external edges. `reviewedBlockContextV2` assesses pinned component requirements,
not membership in the destination's original tree. Semantic-invalid drafts may
be authored and saved; declared component conflicts appear as advisory findings
and runtime checks use the actual connected Python component types. Source
provenance stays immutable, while execution context is rebound **after** saved
values are baked. Tensor socket compatibility alone never authorizes foreign
Pipeline State transfer or an unreviewed class/revision.

`blockReparentingV2.ts` supports ordinary internal node/User-container moves
between visible expanded containers in the same instance, including back to
the root. Stable fields, semantic IDs and wires remain unchanged; canvas
parent-first ordering is never execution order. Cycles and local declarations
that would point outside their owner reject atomically with Configure Interface
guidance. Upstream placements can also move: retain their original source path
and definition, rebase execution paths, and lower the edit as a move rather than
an insertion—even after repeated Save as User Node. A new occupant of a vacated
path is not the original node. Moving a loop member outside its owning loop
retains the draft but produces a scope/calling-convention diagnostic.
Empty generic groups remain expandable insertion targets.

Reviewed loop sockets use explicit `iteration_input__`, `iteration_output__`
and `iteration_previous__` prefixes. These edges remain in the saved effective
graph, but `reviewedLoopConnectionsV2` lowers them to bounded
`iteration_bindings` descriptors before outer-DAG export. Both endpoints must
reach the same concrete loop owner through the Loop Members chain; matching
path strings alone are insufficient. The existing upstream loop owns timestep
iteration. Previous-iteration values require initial state, current producers
must precede consumers, and a wire cannot silently overwrite a constant.
Ordinary legacy loop-member fields remain inert unless explicitly bound.
New palette loop members expose only these consumed iteration bindings, not
duplicate ordinary step controls. Loading existing saved recipes does not rewrite
their fields or inject new constant values.

`reviewedLoopDiagnosticsV2` names empty loops, orphan/wrong-convention members,
forks, invalid order/scope/ports and competing constants. `reviewedLoopRepairV2`
offers only an unambiguous missing baseline descriptor link, with graph-hash
revalidation and the normal single Undo transaction. Fix retains explanations
even with no automatic candidate; it must not hide a problem because no safe
repair can be guessed. Component declaration warnings are non-blocking because
the user may have supplied a valid replacement component.

A complete internal subtree can be moved out as a workflow-owned User Block.
Current values, local interfaces, relative layout and completed preview
references are retained. It does not create a library entry or transfer an
in-flight run. Crossing wires need exact existing public ports on both sides
and complete mirror fan-out; retained root controls/previews must be rebound
explicitly. Undo restores the original ownership in one transaction.

Execution checks imported graphs too: duplicate internal/public drivers and
sealed-control wires fail visibly before dispatch, rather than relying only on
pointer-gesture validation. Disabled semantic ancestors propagate to their
execution descendants even though execution nodes have no canvas `parentId`.

Moving an exact Modular leaf back to the ordinary canvas retains its upstream
identity as `modularDiffusersCatalogNode`; projection ownership markers alone
are discarded. Reinsertions must not silently downgrade it to an anonymous
utility. Concurrent consumers of the Hub node-library endpoint share one
in-flight fetch so that every awaiting compiler receives the settled result;
an explicit refresh after settlement still fetches again and validates strictly.

Runtime public entry points validate and clone caller-owned V2 authority on
every call. Private helpers may reuse that already-validated clone within the
same operation, and visible-edge receipts are indexed once per owner per
operation. Do not substitute cross-call caches over mutable instance objects
or remove hash/receipt validation to improve responsiveness. Natural node
measurements must not drive larger textarea minima synchronously; explicit
user sizing may. Observer-triggered layout writes are coalesced to a frame
and cancelled after unmount/disclosure changes.
Client/backend strict validators and the shared
`tests/fixtures/block_container_interface_v1.json` contract must change together.
Absent optional declarations retain existing canonical bytes/hashes; old
readers reject new declarations rather than silently dropping them.

`BlockInstanceV2.presentation.internalLayout` stores each node's compact own
box relative to its immediate semantic parent. It must not store a recursively
expanded subtree size. At render time the projector measures visible children
bottom-up. An explicit nested-card resize sets that layout entry's optional
`sizeMode: 'compact'`; subsequent moves and DOM minimum-size measurements retain
it, but measurements never create it. Both client and backend reject any other
present value. Moving an expanded frame retains its marked compact dimensions
rather than persisting the derived child envelope. Unmarked entries keep the legacy expanded-footprint migration,
so manual sizes are not confused with historical recursive bounds. This marker
is presentation-only and cannot change graph hashes or execution authority.
The projector derives expanded ancestor bounds with header/right/bottom padding,
and shifts colliding siblings without rewriting the saved preferred positions.
The same collision solver applies to root-relative (non-hierarchical) Blocks,
including standard-pipeline catalog routes. Root-relative coordinates are
converted only for projection; saved layouts and execution graphs are not
silently migrated. A node resize must therefore separate siblings in either
layout mode, not only in a Modular hierarchy.
If a control or connector tray changes a child's measured size, the complete
ancestor chain is rematerialized atomically. Collapse restores the compact own
box; it can never reuse or constrain an expanded descendant envelope.
Expanded bottom clearance includes the full public/derived connector tray, not
just a fixed gutter. The projector reserves each row using the shared tray's
20px line height, 4px row gap, padding and border, plus 28px of clear canvas.
Hidden optional sockets are counted conservatively. Both root and nested bounds
use this rule. Browser containment assertions compare children against the
parent header and tray boundaries, not merely the parent's outer rectangle;
keep those tests aligned with any future connector typography changes.
The production-browser geometry check inspects both projected Block frames and
ordinary internal node frames (their `data-node-parent-id` mirrors React Flow's
existing `parentId`, not a separate ownership model). It checks all visible
siblings, including loaders/previews, and exercises collapsed-root resizing and
ordinary-child resizing before rechecking every ancestor's content bounds.

Global **Arrange graph** treats each V2 root as one layout unit. Its recursive
projection is owned by the Block fitter and must not be resized or repositioned
independently by the legacy graph arranger. Arrangement persists the root's
new position in `BlockInstanceV2.presentation` in the same undo transaction;
internal layout, values, interface and execution hashes remain unchanged.
Click-inserting a saved User Node uses the same collision-free placement policy
as a registered Cluster and focuses the inserted node. If the bounded placement
search is full, placement continues beyond the occupied rightmost edge instead
of falling back onto an existing expanded Block. Explicit drag/drop keeps the
user's chosen target and its normal adoption/composition validation.

Every visible internal Block exposes a declared or derived connection surface. When a
semantic edge or public binding crosses a subtree boundary, the canvas projects
that exact descendant socket as a typed handle on the container whether the
container is collapsed or expanded. A collapsed edge uses the container handle;
an expanded edge remains attached to its visible leaf while the container keeps
the same interface for ordinary external connect/reconnect gestures. The
handle-to-leaf binding is runtime-only projection data: it is not written into
`BlockDefinitionV2`, `effectiveGraph`, persistence, or content hashes; the
underlying optional `containerInterface` declaration is durable and hash-covered. A
reconnect through the visible handle updates the original semantic leaf
endpoint. Edges wholly contained by one unopened subtree remain hidden, and
opening it restores the original endpoints. Execution always expands the full
flat `effectiveGraph`, independent of presentation collapse or node size.
Explicitly declared sockets remain available while their node and field exist with
the correct direction. Additional crossing sockets are derived only from live edges;
the last disconnection removes them. `blockCrossingConnectionsV2` encodes the leaf
endpoint in an ordinary durable workflow Edge handle, and `BlockCrossingPortsV2`
shows the separate collapsed tray. Rendering never promotes these sockets into
`effectiveInterface` or the saved User Node boundary. Declared mirrored inputs project one visible
socket and identical canvas wires coalesce with exact semantic edge receipts.
Connect/reconnect/delete operate on the complete receipt group atomically;
expanded leaves remain individually editable. No gesture invents execution
wires merely to display a socket. Connected local ports cannot be hidden or
rebound until their affected wires are disconnected.
Internal Block resize minimums include the shared header and connector tray so
shrinking a Block cannot clip its handles or make its crossing links disappear.

Repeated projected socket labels are qualified by their relative upstream
placement (for example `height · prepare latents`, omitting shared prefixes). Hovering the
label or handle reveals the exact placement and semantic field. Each mirror
consumer retains its own stable handle and exact endpoint; matching labels or
values never imply a merged fan-out port. This metadata is canvas-only and does
not change either V2 persistence schema, creator defaults or definition hashes.

Connection replacement resolves the semantic target before inspecting existing
wires: an expanded leaf and an ancestor socket are two views of the same input.
The reducer validates current durable source/target fields and commits one
replacement, retaining the edge ID, without first removing the old projection.
An identical wire/reconnection is a no-op. Missing/incompatible/stale endpoints
leave the original connection intact; errors are surfaced through the canvas
notification path. Reconnection reads the current edge by ID rather than trusting
captured projection metadata. Undo, persistence and execution use the same
effective graph. Tests cover these gestures on Qwen through the live frontend,
and label/endpoint stability across all 94 catalog hierarchy contracts; those
checks are not all-model execution qualification.

Every contextual upstream placement is searchable under **Modular Diffusers
Blocks**. Leaf entries insert as ordinary nodes. Container entries insert as
source-neutral V2 fragments and, when dropped into an expanded compatible
Block, are flattened and rebased into that root. The immutable
`sourceDefinitionId`/`sourcePlacementPath`/`sourceExecutionScope` triplet is
retained for exact backend composition lowering. Upstream Python identifiers
may begin with `_`; public connector/control IDs remain on the stricter public
ID grammar.

Canvas search shares these catalog entries, filters and factories with the Nodes
library. Registered task Blocks appear in normal search; upstream implementation
entries and catalog-only structural Blocks require Show implementation nodes.
The Nodes sidebar groups ordinary stages by task and exposes alternative actions
on the same row. Action search uses the backend catalog vocabulary. The Workflows
sidebar groups starters by output, and its layout follows panel width.
Examples search matches individual words across the title, action, model and
repository. Older indexes can provide the model through their example directory.
Saved workflows and drafts use the same keyword matching on their titles and
source labels.
Dragging a typed wire also searches model-specific operation contracts. An
operation or saved stage boundary can supply the pipeline and task when the
user has not selected them. Ambiguous boundaries leave that choice to the user.
A candidate can declare a port absent from its generic registry entry. Selection
resolves the operation, verifies that exact port and direction, and connects it
in one graph edit. An unverified match still requires explicit opt-in.
Typed suggestions load `/huggingface/registered-block-interfaces` and match only
compiled public ports whose complete route pins agree. Upstream leaf suggestions
use the ordinary node factory's declared sockets; containers without public
sockets remain available through plain search. No internal socket is guessed.

Selection resolves asynchronously before a single add-and-connect history
transaction. Full definition/hash validation and the existing canvas connector
validation run before commit. Failure retains the search and original wire for
retry; Escape, a changed discovery selection or a replaced workflow cancels
insertion. Metadata requests are shared across library/picker/factory callers,
and failures offer Retry catalog without installing or enabling any runtime.

Fresh registered insertion fetches one build-time compiled, hash-pinned entry
from `/huggingface/registered-block-v2`. The entry is generated from the live
backend node schemas, schema-v6 definition/admission, route ledger, and exact
unpruned Modular hierarchy. Both runtimes validate the complete
`BlockDefinitionV2` and its canonical SHA-256. Insertion therefore performs no
hidden node materialization, dynamic field action, optional-runtime activation,
Hub access, or model load. `npm run catalog:block-v2:generate` regenerates the
compressed backend catalog; `npm run catalog:block-v2:check` recompiles all
entries in a disposable temporary directory and is required by the main
validation gates. The hidden dynamic-field compiler is retained only for
explicit, receipt-bound legacy V1 migration.

Sealed admission-declared signal identities retain only their exact options-map
branch in compiled definitions; unrelated installed pipeline choices cannot change
the immutable selected contract. Ordinary node descriptors and mutable selectors
retain their full maps, and a missing selected branch or mismatched signal refuses
compilation.

Values stored in a reviewed compiled catalog entry establish the initial
`BlockInstanceV2` baseline and MUST start with customization state
`unchanged`; they are not user edits merely because the compiler emits them
eagerly. A later value edit compares shared public-input/control values with
the reviewed control default, changes only `instance.values` plus the explicit
customization marker, and can return to `unchanged` when restored to that
default. Boundary-only inputs have no definition-owned default and become
workflow-local as soon as a value is supplied.
An explicitly reviewed `media_file_path` route may retain the publisher's
media-shaped public type while binding to an ordinary internal loader's file
browser. Execution validation recognizes only that narrow file-browser/media
boundary adaptation; arbitrary incompatible field types still fail closed.
Graph Fix validates the latter through the same execution expansion used by
Run. When a structural edit makes it invalid, the owning root receives an
explicit reviewed-structure recovery choice. Recovery restores baseline nodes
and edges while retaining only custom additions that keep the resulting graph
executable. It is never an automatic definition update or silent graph reset.

## Registry And Model State

`src/stores/useNodeStore.ts` owns backend discovery:

- `/nodes` registry definitions
- `/hf_cache?compact=1` Hugging Face cache view
- `/local_models` local model index
- `/model_cache/diagnostics` cache paths, completeness, and external-package discovery
- `/runtime/status` runtime/package/device information
- `/model_capabilities` Studio profile compatibility
- `/hf_download` install/repair tasks

The shared model cache-status helper matches exact repository IDs. For an exact
revision/file selection, additive backend `observed_selections` metadata takes
precedence over historical `planned_revision`/`planned_files` download receipts.
A complete selected snapshot can be ready even when an unrelated native receipt
is stale or incomplete; a negative or malformed observation cannot fall back to
that receipt. Older backends and artifact layouts without observations keep the
receipt compatibility path. Observations describe bounded file presence, sizes
and managed-cache containment, not content verification or execution permission.
Studio and ordinary graph requirements consume this same result.

The additive `operationContracts` catalog on `/model_capabilities` describes the
existing generic Modular stages and task-scoped standard image/video/audio/3D
adapters. `src/workflow/operationContracts.ts` validates versions 1, 2 and 3,
bounded identifiers/arrays, unique `(pipelineClass, operationId, task)` operations
and ports, and explicit declaration/decomposition states before `useNodesStore`
retains them. Version 1 is normalized with null tasks and visible ports. The parser loads on demand when capability discovery starts, keeping
it out of the static startup module graph. Unlike Studio model profiles, pipeline names are not narrowed through
a frontend family union. Older backends without this catalog produce an empty
list; failed discovery clears these declarations instead of reusing stale data.

Version 3 also accepts `integrated` model operations: one existing action owns
and executes the model. Shared `operationOwnsModel` handling selects that node
for starter validation, model changes, inspection and Block ownership. The
browser does not split it into artificial loading/compute nodes or identify its
model family. Backend support describes it as a complete pipeline call; its
ordinary node schema retains the exact artifact selector and required media.
Identical internal-node replacements preserve the Block instance; restoring the
definition node recomputes customization from the remaining graph, interface and
public value edits. Neither operation changes the saved definition.

Each port retains its pipeline scope, original semantic name, direction, declared
types, requiredness, visibility and value/component/pipeline roles. A conditioning
bundle can have both value and component roles on one socket. Whole-pipeline
actions and loaders are distinguished from Modular blocks/bundles; their task
identity preserves conditioning requirements and specialized outputs. Hidden
fields are presentation metadata, not execution permission. These are adapter
declarations, not compatibility verdicts,
runtime readiness, installation consent or graph recipes. Existing dynamic field
signals, graph validation, optional-runtime and resource planning remain their
respective authorities. Version 3 adds exact executable bindings and the task
support inventory. The Nodes library uses these contracts for ordinary node
insertion and reviewed starter/model/task changes.

`runtimeCatalogNodes` suppresses only the exact canonical registry contract and
its aliases when a bound operation covers the selected pipeline/task. No selection
or incomplete support preserves registry discovery. Distinct schemas remain
accessible; implementation filters expose covered entries too. Alias search never
changes runtime identities or migrates saved graphs.

The shared node/Block inspector serves the side panel and canvas dialog in the
unified editor. Parameters reuse canvas controls; Interface, Implementation, Docs and
Run details read declared contracts and current workflow state. Opening inspection
does not trigger field actions or enable custom source.

Bound library drag insertion carries a transient, single-use gesture token; it
never serializes trusted node metadata into the drop payload. The backend resolver
supplies the exact selected contract. Workflow, selection, catalog and destination
changes invalidate a pending resolution. The ordinary node factory and existing
Block adoption transaction retain ownership, persistence and Undo behavior.
Resolution code loads on demand; importing a drop payload grants no source consent.

Registered composition labels use Blocks; the reusable group displays Saved Blocks.
The persisted `User Nodes` group key, runtime categories and legacy `cluster`/`block`
identities remain unchanged. Names in saved definitions are never rewritten.
Distinct workflow stages and historical renderers remain compatibility paths;
`DiffusersVideo.GenerateLTX2` is already a hidden subclass of `GenerateVideoAudio`,
with the exact inherited callable and field contract verified in backend tests.
No further backend implementation is removed without execution equivalence.

Registry keys use `module.action`. Node creation and Studio graph reconciliation must verify the live key and parameter schema before wiring a node.

Node discovery uses a shared `NodeCatalogView` policy. The editor starts with
`common`: generic nodes, utilities, enabled custom nodes, graph-qualified
task Blocks and Saved Blocks. Independent implementation and experimental filters
add entries without hiding common ones. `useNodeDiscoveryStore` shares transient
filters and pipeline/task selection between the library and canvas search. Selection
is scoped to the current workflow/canvas epoch; it does not adapt existing nodes.
Saved revisions remain distinct. Upstream implementation blocks and component
references remain available through the implementation filter.

Obsolete workspace-mode and per-mode layout preferences are stripped once during
settings hydration. Active panels and documents are retained; there is no mode switch.
The workflow's `useStudioStore.form.resourceMode` independently owns execution
planning, including registered-Block authority preparation and selected-node Run.
The top-bar Memory control is independent of editor presentation. Managed resource-policy
edits use the existing form/graph synchronization; presentation changes never call
that path. `NodeContent` exposes developer controls and uses resource policy for
Auto-managed/override indicators. Field groups keep their mounted identity across disclosure toggles, so revealing
an unchanged advanced control cannot repeat its initial backend schema action.
The permanently disabled
Studio resource header and its unused refresh handler were removed; the top bar
is the single policy selector.

Both storage keys and legacy normalizers remain unchanged. A restored workflow
keeps its own resource settings while tabs share the global editing preference.
Import, backend hydration and local-storage restore coerce persisted form types
without selecting a new Auto recipe. Authored precision, quantization and offload
values survive even when today's profile recommends another placement. An
explicit model/settings edit can request a new plan; Run still validates the
unchanged document against current backend admission. Restoring values grants
neither resource fit nor execution qualification.
Explicit graph imports preserve the document's normalized memory policy while
inferring their image recipe summary. Raw graph imports also retain each node's
authored device value and default, including mixed CPU/accelerator placement;
the current form device does not rebase them. Summary defaults do not repair
missing or malformed graph fields. Explicit device rebasing remains separate.
Generation graphs with an upscaler or deterministic processing stage infer their
summary from recognized model-loader declarations before standalone processing
fallbacks. Staged video retains a compatible authored task, Encode Inputs prompt,
Denoise frame/settings values and ordinary export frame rate without requiring
Studio roles. Profiles sharing a repository retain matching authored model
context. This is a descriptive summary, not graph validation, resource admission
or permission to rewrite executable nodes; standalone operations retain their
own task summaries.
Passive tab switching, closing, backend hydration and browser reload retain a
recognized saved ordinary image form;
Save As, Duplicate and output Restore retain that form too. These paths do not
replace authored captions, model/task summaries or resource settings from graph
inference, and an unchanged checkpoint does not trigger an autosave. The saved
selected mode remains the existing mirror of the normalized form mode. Managed
and template recovery keep their existing separate rules. Graph inference must
not replace an explicit Custom policy with Automatic.
Missing or unrecognized legacy forms still infer a graph summary, including
output restores before default-value coercion could hide the missing form.
Missing or invalid legacy choices and fresh raw-graph inference still default to Automatic.
Graph Fix and Run Issues may open Expert tools without changing execution policy.
Older clients can read the same workflow fields but still couple their controls;
independent behavior requires the matching updated client bundle.

An optional runtime requirement is discovery data, not permission to mutate the Python environment. Template browsing/opening, registry refresh, and Auto planning must remain non-installing. Installation begins only from an explicit user action against a reviewed backend runtime profile, and the client keeps Run blocked until a later backend status confirms the compatible installation.

`WorkflowSetupChecklist` combines base environment, concrete model artifacts,
extra feature packages and system prerequisites. `workflowSetup.ts` exports the
same enabled/selected dependency closure and ordinary modular lowering as Run,
with seed randomization disabled and no graph submission or preparation actions.
It sends this concrete graph to read-only `POST /runtime/workflow-setup`, binds
responses to the active document and backend instance, and discards obsolete
observations. Exact model revisions remain separate; connected model values are
not filled from registry defaults. Unresolved computed selections remain unknown.
Runtime actions reuse the existing consent/job lifecycle below, not a second
installer. Staged installation, restart, verification and active worker status
are distinct. Every required runtime profile needs an exact active match; an
explicit composite alias can satisfy that match. Optional profiles outside the
inspected scope remain available under Show other runtimes, without becoming
prerequisites. Job file counts do not establish exact download-file identity:
follow the existing repository job and prevent duplicate mutations when the
public status cannot prove that row's selection.

While the current runtime observation is pending, the checklist shows checking
instead of passing a null profile to the setup card. A failed read is unavailable
verification, not evidence that installation is missing. Only a successful current
read supplies profile conclusions. Refresh uses the existing model-index batch
once; that batch already refreshes the runtime and optional-package catalog.

The Setup surface renders install or repair only when the exact profile is
`qualified`, `cutoverReady`, and the backend advertises
`installActionAvailable`. It sends the profile ID, exact spec digest, and
literal consent by `POST`, polls only the returned bounded job ID, and exposes
cancellation while staging is active. Activation is a second confirmed `POST`
against the returned or cataloged environment ID and is shown only when
`activationAvailable`; rollback likewise requires confirmation and a backend
advertised previous environment. Browser reloads may show a cataloged
`staged_unchecked` environment, but activation still performs the backend's
full integrity verification. No template, discovery, or planning path invokes
these mutations automatically.

Model visibility, artifact presence, and Auto readiness are separate concepts.
Explicit operation-authored graphs remain workflow-owned through save and restore,
even when their shape matches a legacy five-node template. Canonical legacy
adoption must not attach a Studio binding or reset their memory policy. Alternate
model implementations show their backend profile identity as well as pipeline
class, so variants sharing one class and repository remain distinguishable.
User Nodes offer source/family and saved-workflow-context library views. Context is display-only,
derived from the existing `name — workflow` save convention; it is not `source.workflow`, which names
the upstream execution route. Legacy names without that convention appear under an explicit fallback.
The library shows actual V2 content revisions (or legacy save timestamps), never schema numbers as
revision numbers. Distinct definition IDs remain independently insertable even when their names or
contents match. Updating a definition replaces its library copy, not embedded workflow snapshots;
the list is not an archive of overwritten revisions. Grouping/search never modifies definition hashes.

`src/studio/modelCache.ts` and `artifactRequirements.ts` describe local artifact
state. The backend `/auto_resource/plan` response is the sole Auto compatibility
authority; `src/studio/autoResource.ts` validates its versioned
`compatibility` assessment and UI surfaces render that assessment without
re-evaluating GPU, platform, OS, or memory thresholds. A missing plan is
presented as **Checking compatibility**, never as a client-side hardware guess.
Schema-v2 selected candidates also carry an exact loader module/action,
execution-profile ID, and execution path. Before any candidate values reach the form or graph, the
client verifies the unique same-ID candidate and the executable managed loader
on the visible canvas. Unrelated or disabled loaders do not satisfy that check,
and a mismatch remains a blocking readiness issue.

Migrated exact pairs additionally carry a versioned backend Studio execution
specification. `src/studio/executionSpecs.ts` accepts only the bounded exact
schema, recomputes its canonical content hash, and binds it to the matching
execution profile. `graphBridge.ts` then creates the declared generic roles,
validates every node/parameter/typed handle against the live registry, applies
only declared form and Auto bindings, and seals the specification identity into
the graph binding and finalization proof. A malformed versioned response clears
specification authority and blocks managed reconciliation; it never silently
downgrades to the legacy schema-v2 recipe. Legacy responses with no new-schema
marker remain supported while exact pairs are migrated.

Reviewed model usage notices live in `src/studio/modelUsagePolicies.ts`.
Template and model-manager components consume that registry generically. Only
dependencies with `acknowledgementRequired` alter template-card UX; the stored
acknowledgement key includes repository, revision, policy version, and terms
URL so changed terms are shown again. Hugging Face gating remains an upstream
account action and install recovery uses the backend's structured error code.

## Websocket And Task State

Node execution `memoryUsage` records carry finite byte measurements or `null`
when a measurement is unavailable (including CPU-only runs). The parser accepts
those null values without dropping the execution event; the cache store preserves
them and the node memory footer/popover displays a dash, not an invented zero.
Measured zero remains `0 B`. Execution timing and phase timing records still
require finite numbers, and numeric strings or malformed memory records are rejected.

Every welcome refreshes authoritative runtime readiness, including after worker
replacement or package repair. The existing discovery request gate discards older
responses so they cannot restore stale Setup errors after the replacement is ready.
During HTTP recovery, a validated new backend instance also triggers one runtime
read while health is unready. Setup can therefore show repair requirements before
the readiness gate permits reconnecting. Repeated probes for the same instance
do not repeatedly inspect the runtime, and stale connection probes cannot refresh it.

Fresh executable attention bindings use the authored automatic policy unless a
reviewed candidate explicitly supplies another backend. The disabled registered
compiler skeleton retains its existing metadata identity; qualification replaces
its provisional attention values before enabling children. A CUDA device does
not by itself authorize forced native flash attention.

- `src/stores/useWebsocketStore.ts` owns connection/session identity, reconnect state, and loop timers.
- Retiring a pending socket detaches application callbacks immediately and closes
  it after its handshake. Open sockets close immediately; retired sockets cannot
  update a replacement connection or start recovery work.
- `src/components/WebsocketProvider.tsx` connects the store to React lifecycle.
- `src/stores/websocketMessageHandler.ts` validates/routes runtime messages.
- `src/stores/useTaskStore.ts` owns the queue snapshot, current task, count, and progress presentation.

Important message families include:

- `welcome`: session/backend identity and queue hydration
- `node_definition`: dynamic parameter/schema replacement
- `update_value`: backend output values written into node fields and Studio output attribution
- task/graph lifecycle: queued, started, progress, completed, cancelled, and failed
- model/cache updates: refresh affected discovery stores
- resource planning/retry: disclose selected Auto plan, fallback, and cleanup
- notification/error: user-visible state with bounded detail

Run updates carry task/client-run/attempt identity. Workflow-owned dynamic
field/schema messages and queued field-action completion also carry the
originating WebSocket session, workflow tab, and canvas epoch. Handlers must
reject late or unrelated updates that would overwrite another workflow tab,
replacement canvas, or newer attempt. Identity-less legacy field messages are
accepted only when a single open workflow leaves no tab ambiguity.

Queue snapshot recovery uses the same workflow ownership check as live node
progress before resolving a canvas target by ID or label. Background tasks stay
visible in Session activity without marking a similarly named node in another
draft as running; navigating to the owning workflow restores its progress.

Rendered canvas fields retain the workflow context that owns their immutable
parameter schema. Before dispatch, a field action must still match that context
and a live node, module/action pair, and field. Delayed option updates and errors
also check ownership. This prevents an unmounting template control from sending
an empty request or changing controls in the incoming custom workflow.

## Studio Domain

Registered Block planning projects declared speech controls, including audio,
language, timestamps, chunk length and stride, into the corresponding task
form fields. Single-file media controls project a native one-file upload list
to its exact path without changing the instance. Multiple or substituted files
remain subject to backend authority equality and filesystem validation.

The `src/studio` directory contains domain logic rather than one monolithic component:

- `types.ts`: forms, modes, model profiles, graph bindings, tabs, outputs, templates, and run context
- `modelProfiles.ts`: catalog presentation, form defaults, artifact notes, and legacy capability fallback; it must not select nodes or loaders for migrated pairs
- `executionSpecs.ts`: strict backend recipe parsing and runtime receipt construction; Flux Schnell, Dev, and Krea text-to-image, Flux Depth and Canny control-image, Flux Redux edit-image, Wan 2.2 I2V A14B image-to-video, and Wan 2.2 TI2V 5B text-to-video use this path
- `templates.ts`: curated workflow recipes and Gallery metadata
- `graphBridge.ts`: create/reconcile a managed graph from a Studio form
- `resourcePlanner.ts` and `autoResource.ts`: form normalization and the versioned backend Auto plan contract
- `modelUsagePolicies.ts`: reviewed dependency usage/access notices and acknowledgement fingerprints
- `runReadiness.ts` and `useRunReadinessIssues.ts`: graph/model/input/runtime validation
- `runPreparation.ts` and `runCoordinator.ts`: submission metadata, deterministic identity, runtime hints, and response attachment
- `blockResourceRouteBindingV2.ts`: fail-closed identity projection for one current registered admission; it binds the canonical `BlockDefinitionV2`, Studio execution specification, immutable primary artifact, and every pinned admission dependency without granting execution or Auto authority
- `outputContracts.ts`, `outputApi.ts`, `outputUtils.ts`, and `previewState.ts`: validate, persist, classify, and present generated outputs
- `workflowPackage.ts`: portable JSON/PNG workflow metadata
- `templateReadiness.ts`, `templateExactness.ts`, and `templateQuality.ts`: publication/readiness rules
- `workflowInference.ts`: infer Studio context from imported/custom graphs

`src/stores/useStudioStore.ts` checkpoints stable authoring state in page-owned `sessionStorage` under `modiff.studio`: form values, prompt/snippet data, imported assets, workflow tabs, app-mode configs, blueprints, and pinned inputs. Output history and preview-slot state are backend-owned, hydrated from `/studio_outputs`, and deliberately excluded from browser checkpoints. Live graph binding, graph-finalization status, Auto request state, and active run contexts remain volatile unless restored from a package/output snapshot. See [Browser page workspace checkpoints](#browser-page-workspace-checkpoints) for legacy recovery and closed-page limits.

`src/studio/workflowFileSave.ts` and the workflow request helpers persist named snapshots through the backend workflow
API. Local tabs remain the editing surface; a successful explicit Save creates or replaces a backend library file,
while Save JSON copy is a browser download.

Tab arrangement is browser-local presentation. `moveWorkflowTab` resolves source
and destination IDs against current state and changes only the array order.
Pointer previews stay outside the store until drop; structural tab changes cancel
an in-flight gesture. Backend document-sync signatures are order-independent.
The local checkpoint selects at most twelve active/recent saved tabs and retains
every dirty tab, preserving their original relative order both when writing and
restoring older checkpoints. Unsaved edits must not disappear merely because
more tabs are open. A failed browser storage write leaves editing usable and
shows a persistent warning to Save or export before refreshing. Flow, settings,
and Studio use the shared `checkpointStorage.ts` adapter so failed writes cannot
abort canvas edits or panel actions. The warning clears only after every failed
storage key has recovered; a successful unrelated write cannot clear it.
Background sync durably saves
recovery drafts on the backend; explicit Save places the current document in
the named workflow library. Neither can be assumed to have succeeded while
its persistence request is failing.

An unchanged canvas checkpoint preserves the document's dirty marker and edit
timestamp. Autosave rechecks the exact backend-owned document signature when its
shared write chain reaches dispatch, so an acknowledged explicit Save is not
followed by a duplicate PUT. Newer edits and a rejected save still require their
normal persistence request; acknowledgement and hydration guards remain intact.

Startup hydration captures each originally clean document before its backend
read. A delayed canvas checkpoint may add passive connection flags and an empty
preview declared by the current registry; these alone must not turn the older
browser checkpoint into an authored update over the newer backend document.
The startup merge compares that clean baseline within the same canvas and
revision context. It recognizes only absent/false connection flags and exact
registry-declared empty image previews; every other value, form, intent, layout,
wire and definition stays exact. This comparison does not rewrite persisted
snapshots or apply to own-save acknowledgements. Restored dirty documents,
edits made during the read and active runs retain their existing protections,
and a tab closed during the read is not reopened by its response.

`src/components/StudioPanel.tsx` is a UI composition layer over those modules. It must not become the owner of graph execution, network parsing, or long-lived domain state.

`graphNodeControls.ts` resolves inspector fields from ordinary parameters or the same `blockControlParamsV2`
contract used by the canvas. Inspector mounts suppress initial field actions: canvas insertion/finalization owns
schema discovery, while explicit field edits retain their normal actions. Writes check the originating workflow
ID and use existing history-aware flow mutations. Missing pinned projection nodes may be read from a temporary
fully expanded projection; revealing them changes presentation explicitly, never the execution graph or definition.
`updateFieldActionStore` keeps declared action writes separate from direct field edits: actions can reveal hidden
parameters and signal connectors omitted from the inspector, but both source and target must belong to the live node.
`GraphNodeInputs` remounts per workflow to avoid carrying field-local state across documents. `GraphArtifactActions`
uses graph readiness issues, including exact revision/file/repair options, and never reconciles a guided form when
an asynchronous download completes. `workspaceVisibility.ts` reopens a collapsed workspace for deliberate graph
editing without replacing an already-open tool. Creation opens Studio; refresh retains the persisted visibility.

Alternate control views supply `NodeContent.controlIdPrefix` for DOM input/label and radio-group identity.
The field's `nodeId` and `fieldKey` remain the graph/action identity; they must never be replaced with an inspector
DOM ID. Inspector field grids use one bounded column so native input widths cannot overflow a narrow workspace.

Registered-route metadata uses a reserved
`provenance.registeredBlockV2RouteBinding` field. `runCoordinator.ts` always
removes an inherited value first and attaches a replacement only after the
current embedded definition, graph/interface, library admission, canonical
SHA-256, artifact, and dependency list match. A prepared graph must also match
the current exported nodes and paths and already carry the identical binding;
otherwise the run remains valid in Expert mode but its publication proof is
explicitly unbound. Missing WebCrypto follows the same non-blocking/unbound
path.

Maintainers can preview outstanding resource workloads with
`npm run release:resources:run -- --dry-run --include-quantized` in the client
checkout. A pending job has a reference workload. Check the exact model's fit
on the target host before running it. Each job passes its declared precision,
offload mode and quantization to the Gallery runner. Registration compares
those requests with the captured execution plan and reports any discrepancy.

The Node release scripts keep family resource coverage and exact-route
qualification separate. `live-proof-provenance.mjs` locks the route-binding
hash and full model-set hash. The standard `resource-qualification.mjs` lane
may qualify only a recipe explicitly declared by a release-contract template;
even when its retained proof carries an exact route binding, it cannot create
an exact-route qualification. Existing family history is emitted as
`legacy_unbound` and cannot authorize a sibling Cluster route.

Exact-route resource evidence has its own two-run lane:

- `current-resource-routes.mjs` asks the backend publication audit for the
  current reviewed definition/admission manifest. The manifest binds the
  canonical `BlockDefinitionV2` SHA-256, Studio spec, immutable primary
  artifact, and the complete sorted dependency set. Unknown, stale, sibling,
  duplicate, custom, or ambiguous routes fail closed.
- `route-resource-qualification.mjs` accepts exactly two completed V2 live
  proofs with distinct backend task IDs and capture times. Both proofs must
  have the same current route binding, canonical workload hash, full model-set
  hash, complete execution recipe, runtime lock, backend source/contract, and
  deterministic contract, plus positive measured duration/memory and retained
  output hashes.
- Backend-source identity is process-bound. The replaceable backend worker
  captures a canonical source fingerprint before importing executable backend
  and node modules, exposes that startup claim through `/health`, and includes
  it in the complete `graph_completed.runtimeFingerprint` receipt. The capture
  runner computes full source-file inventories before and after execution and
  requires both inventories to match the worker claim. Missing claims, changed
  source, malformed inventories, and reused workers started from older source
  fail closed. A reused worker is acceptable only while its startup identity
  still exactly matches both filesystem snapshots.
- V2 provenance created before process-start source attestation is not current
  qualification evidence. Offline repair may use only the original retained
  before/after inventories and completion receipt; it never substitutes the
  source currently present in a checkout.
- Run it with
  `MODIFF_ROUTE_RESOURCE_PROVENANCE_A=/absolute/proof-a.json MODIFF_ROUTE_RESOURCE_PROVENANCE_B=/absolute/proof-b.json npm run release:route-resource:qualify`.
  It copies both proofs into
  `data/qualification/release/route-resource-provenance/` and records their
  hashes in `route-resource-workload-receipts.v1.json`.
- `resource-qualification-report.mjs` reopens both retained proofs, checks
  their file hashes and every receipt field, resolves the route against the
  current backend manifest again, and only then adds a `routeQualifications`
  entry. This does not increment model-family recipe coverage.
  If receipts are invalid, it reports every rejected receipt (including the
  retained and current route identities for stale pins), exits nonzero and
  leaves the existing report and proofs unchanged. It never silently omits
  stale/corrupt receipts or rewrites their bindings to make coverage pass.

The route receipt explicitly records `familyCoverageDeclared: false`,
`publicationAuthority: false`, and `autoAuthority: false`. Therefore the lane
cannot promote `executable`, `autoEligible`, Gallery, or public flags. The
checked-in registry may remain absent/empty until two real current-V2 frontend
proofs exist; no baseline is inferred from standard-template evidence.

## Guided Graph Reconciliation

Studio graph updates follow this rule:

1. Resolve the selected task/model/profile and any exact backend execution specification against the live registry.
2. Inspect the current graph binding.
3. Reuse compatible managed nodes with stable identifiers.
4. Add missing task-specific nodes/edges.
5. Remove obsolete Studio-owned nodes/edges when the task changes.
6. Preserve unrelated manual nodes and user layout choices.
7. Apply dynamic field actions and wait for graph finalization.
8. Store the new binding and synchronize form values.

Capabilities with exact execution specifications also declare
`studioExecutionSpecModes`. The client requires that list to match the received
specification modes exactly. A declared mode with a missing or malformed recipe
blocks instead of falling back; an undeclared sibling mode continues through the
legacy reconciliation path until its own exact recipe is migrated.

Repeated reconciliation with the same inputs must be idempotent. If a user changes a managed graph until its binding diverges, clear the binding and treat it as a custom graph rather than silently rebuilding over their work.

For a migrated pair, the validated backend specification owns the loader node,
pipeline class, generic roles, positions, edges, form bindings, and Auto field
allowlist. The client may use an exact legacy execution profile while talking to
an older backend, but it must not restore a removed model-family switch. Flux
Krea text-to-image is the first P0.3e migration: its direct image facade and
`FluxPipeline` identity now come from the backend profile/specification. Flux
Depth and Canny control-image are the next migrated pairs: their loader,
control-image source, control generator, preview route, and
`FluxControlPipeline` identity are also backend-declared. Flux Redux edit-image
likewise receives its loader, reference-image source, edit generator, preview
route, and `FluxReduxPipeline` identity from the specification.
`modelProfiles.ts` retains presentation and form defaults only for all migrated
pairs. Wan 2.2 I2V A14B and TI2V 5B also use backend-owned video recipes. I2V
adds the generic image-loader route and dual-transformer bindings, while TI2V
declares scheduler flow shift; native-flash eligibility, VAE tiling, and export
frame rate are declarative bindings rather than model-name graph branches.

Managed graph finalization proofs are consistency checks, not authorization tokens. The current proof schema binds the resolved graph shape, authoritative field schemas, and the sorted source/target handle specification. Restoring a proof also revalidates the exact live managed-edge set and executable dynamic field groups; a preserved edge ID with changed endpoints, an incomplete dynamic route, or a recomputed checksum over a malformed contract remains non-runnable until reconciliation produces a fresh proof.

## Run Flow

```text
User selects Run
  -> validate connection, graph, output reachability, and Studio inputs
  -> if Auto, fetch/confirm accepted candidate proof
  -> verify the candidate's exact target against the visible managed loader
  -> reconcile/finalize managed graph
  -> export visible graph with websocket session id
  -> apply deterministic/runtime/candidate metadata
  -> capture run context and input hash
  -> POST /graph
  -> attach task response and accepted preview-slot state to client-run identity
  -> consume websocket progress/output/failure
  -> persist attributable Studio output
```

`src/studio/runCoordinator.ts` owns submission identity and output attribution. `src/utils/runGraph.ts` owns transport. Callers own readiness and user feedback.

Every custom graph in Auto, including an untouched registered Cluster, plans its
lowered execution scope through `/auto_resource/workflow`. Source-authority
receipts do not replace that executable resource plan. A rejected plan prevents
submission; it cannot silently fall through to Expert. Planning preserves the
instance's creative settings and immutable source definition.

The Workflows library renders at most 50 saved rows per page. Search covers the
complete summary inventory and returns to the first page; paging never deletes
workflows or fetches their full documents. This bounds action-menu rendering even
when thousands of saved workflows exist.

A rejected or unavailable workflow memory plan opens the existing **Run blocked**
dialog with the backend explanation and a fresh-Run recovery path. This feedback
stays visible until dismissed; it does not fabricate a task or failed generation.
Late responses cannot open it after a workflow, graph or memory-policy change.

Run-blocking diagnostics retain their exact Studio field or backend-declared
optional-runtime alternatives when available. **Edit setting** and **Choose
supported task/model** reveal the actual Studio control; **Review runtime** opens
its Setup entry; **Review Auto options** opens the read-only workflow resource
inspector. Navigation does not install packages, submit a graph, change settings
or grant Auto authority. Unsupported runtimes remain explicitly unavailable.

`runRecovery.ts` binds each displayed issue list to its workflow/canvas/form
epochs and durable graph inputs. Recovery checks that origin again at the click,
rejecting stale actions without treating progress, selection or node positioning
as edits. `useRunRecoveryFocus.ts` owns bounded, volatile focus requests: it opens
existing disclosures, waits for the requested control or runtime metadata, and
cancels on panel departure or changed document. Reload cannot restore a pending
focus request. Runtime failure history retains its separate task/run ownership.

Session activity merges queue history by execution timestamps before applying
its 30-entry limit, retaining running work ahead of waiting tasks and finished history. Repeated or
reordered history snapshots must not evict a new submission or promote old runs.

The activity shelf can fold into its heading without dismissing notifications.
Its disclosure is volatile component state, independent of workflow data and
task ownership. The heading retains active-work status while folded; explicit
toolbar download navigation opens the list. Clear and per-item dismissal keep
their existing meanings. Shelf height changes temporarily pan the visible cards
up and reduce zoom only when vertical space requires it. The adjustment uses
the original view across successive rows and stays out of the saved graph.
Folding restores the view unless the user has moved it. Preserve graph values,
positions and all active, failed and finished records. Check pointer access
without pressing Fit, including after rapid completions and keyboard disclosure.

Run completions share one inline action in the Session activity heading. Keep
the latest task identity on that button and each original run in the history.
The action also works when a completion arrives before its queue snapshot.
The snackbar provider expires each message independently and limits the two
groups separately, so successful runs cannot displace a persistent error.
Test with real workflow IDs, since a bare queue update can populate history
without creating a notification. Check inspector tabs with the list open and
folded, as well as the canvas sockets.

Saved User Nodes retain model/prompt/settings provenance independently of
registered-route authority. For an unambiguous Modular Diffusers User Node,
`blockRunFormV2.ts` reads its expanded executable loader and parameter fields
for display and run-context attribution. It does not reuse the global Studio
form or issue an admission/Auto receipt. Conflicting parameter summaries,
multiple loaders, and unknown model/mode identities are not collapsed into a
claimed single-model summary. The complete submitted API graph remains the
execution record. Output hydration can recover a saved User Node's summary
from its immutable graph snapshot and exact preview-node ownership, including
outputs previously mislabeled using unrelated Studio state.

A Studio-owned run carries its exact resource receipt in both Auto and Expert
mode. The Expert overrides resource policy removes Auto admission requirements; it does not remove the
executed model, dtype, quantization, placement, or offload provenance. A raw or
imported graph without a Studio run context still receives correlation and
workflow-origin metadata only, so the client never labels an arbitrary manual
graph with the current Studio form.

Qualification capture treats `graph_completed.runtimeFingerprint` as the
terminal complete runtime receipt. Compact queue/output fingerprints are
corroborating scalar claims and cannot replace its packages, torch, and data
directory payload. Before inference, the Gallery harness persists the backend
source identity; after inference it persists and compares a second identity.
Offline repair may use only those original source snapshots plus the retained
node contract, model fingerprint, executed graph, completion receipt, and
decoded media. Missing or disagreeing evidence remains blocked instead of
being filled from the current filesystem or a later backend response.

`POST /graph` is always queue admission. The toolbar labels the one-shot action **Run** while the queue is idle and **Queue** while work is active or waiting; both paths use the same coordinator and never invoke cancellation. A queued context is indexed immediately for attribution but does not replace the active canvas owner until its exact `task_started` event arrives for the same workflow tab and canvas epoch.

## Fields And Dynamic Actions

- `src/components/NodeContent.tsx` turns backend node parameters into field props and selects a field implementation.
- `src/fields/` contains built-in parameter and output fields.
- `src/ui/FieldFrame.tsx` (exported from `src/ui`) preserves common layout and graph interaction behavior.
- `src/utils/fieldAction.ts` handles backend-defined `onChange`/`onSignal` actions.
- `src/utils/useInitialFieldAction.ts` handles required initial dynamic-field synchronization.

Fields must preserve `data-key`, `modiff-field`, `nodrag`, `nowheel`, hidden, disabled, and backend-action contracts. Backend-provided styles are sanitized to safe layout properties by `src/theme/modiffStyle.ts`; visual styling from dynamic payloads is not trusted.

Ordinary numeric controls keep incomplete typing in a local text draft. Blur,
Enter, step buttons and completed drags commit the bounded finite value as a JSON
number, including zero and precise floats. Arrow keys adjust the draft until
commit; Escape restores the prior value. Historical imported numeric strings
remain readable; merely opening a field does not rewrite the saved document.

The backend isolates reviewed nonqueued generic Modular loader/schema callbacks
from live model owners. Their existing `/fields/action` and WebSocket messages
are unchanged; no client model-family dispatch or extra execution path is needed.
Custom and model-changing callbacks still require the backend's model lease.
Both paths retain workflow/canvas/form ownership checks. Aborting a stale browser
request frees its HTTP connection but does not cancel its Python thread; the
backend drains that work before releasing its relevant lease or changing code.

Managed dynamic fields may opt into the versioned `fieldOptions.studioBinding`
contract. Version 1 is intentionally small: an `identity` binding reads only
the allowlisted `maxSequenceLength` form field, while
`nearest-option-to-long-edge` reads width and height and selects the nearest
numeric option declared by that backend field. Direct dimension identity
bindings are rejected. Long-edge options must be unique integer dimensions in
the reviewed 16-through-2048 Studio execution envelope. A group synchronizes fields that
publish the exact same binding signature. Unknown versions, transforms, form
fields, extra properties, malformed or out-of-envelope options, and partially
matching group declarations are inert; the client does not infer a fallback
from model, repository, class, label, or field name. This metadata changes
values in the existing visible graph only and is not another workflow or
execution representation.

Durable snapshots never retain `onChange` or `onSignal` behavior. Restored and imported nodes remain inert while the registry is unavailable, then rebase the current registry's behavior onto matching stored fields, remove actions that are absent from the current contract, restore missing live hidden fields, and preserve stored values. This lets the backend evolve a generic node contract without adding model-name branches, executing behavior from an untrusted workflow, or silently dropping an execution-critical field from an older workflow.

Registry `hidden` defaults must not overwrite an existing workflow's dynamic
visibility, required sockets or bounds. A field hidden in text generation may
be required in an edit mode. Missing hidden metadata is filled from the live
registry; existing schema and values remain intact. UI-only preview contracts
still refresh from the registry. Audio contract finalization compares effective
values (explicit override or declared default), matching the field-action request.
An exact audio recipe uses its own role/edge proof, never an image-embedding check.
Standard audio composite admissions also declare the generator's form action.
The pinned pipeline class and exact task resolve backend-owned field visibility
before compilation, so inactive music controls cannot appear on sound-effect
nodes. This metadata action does not load weights or authorize execution; the
connected pipeline remains the runtime authority. Native-rate and waveform-count
constants are explicitly parsed and pinned, not inferred from a family label.

Backend-issued execution identities are opaque client values. The durable copy lives in a normal hidden parameter, so workflow snapshots, exports, and run-input hashes include it. A matching output `signal` may carry the identity across connected generic nodes while the graph is live; signal values are deliberately removed from durable snapshots and must be reconstructed by the backend after restore. The client transports and reconciles these values but does not parse repository names, pipeline classes, or identity fields to select behavior.

Collapsed legacy Saved Block controls in the canvas and inspector resolve backend field actions through their
explicit exposed-field binding. Requests use the existing internal runtime node
identity and raw parameter names, with current instance values. Value, visibility
and parameter replies map back only to that instance's declared exposed fields;
unexposed or ambiguous targets remain inert. The saved definition and peer instances
are unchanged, and ordinary/expanded nodes retain direct routing. This does not
convert the legacy Block or add support for replacing its complete dynamic schema.
Workflow, canvas, form and session ownership checks still apply to the replies.

Generic model selectors coalesce free-form repository edits through a short bounded debounce. Backend `onChange` work runs for the initial value and the latest repository selection or source switch; it must not run once per keystroke.
Their compatible choices come only from backend declarations. Hub entries apply the declared class/id filters. The current local-model index contains paths but no class metadata, so local ID-only filters remain usable while any declared local class filter fails closed with no candidates until the backend publishes metadata that can evaluate it. The generic model selector does not infer a model family from repository names, connected nodes, or the current Studio profile, and it does not rewrite backend repository defaults.

Custom React fields are dynamically imported from the `@custom-fields` Vite alias and served by the backend under `/user`. Treat custom fields as trusted operator-provided code, not untrusted data.

## Outputs, Gallery, And Packages

Backend `resolvedExecutionInputs` receipts are bounded local plaintext history.
The client validates identity, allowlisted scalar values and recomputed summaries
before displaying captured settings. Connected prompts/settings replace only
output details, never saved workflow fallbacks. Gallery distinguishes captured
values from legacy declared metadata and marks ambiguity explicitly. No tensor,
model object or credential is captured. Receipt identity cannot be reassigned by
history enrichment. See the paired backend API reference for
limits and omissions; receipt presence is not output-quality/publication proof.

History and workflow packages preserve the bounded decoded RGB input projection
for reviewed image edits and the typed audio input observation for speech
recognition. The Edit projection identifies the pixels supplied to Diffusers
and their connected source. Speech control accounting records the dispatched
timestamp, chunking and task arguments separately from the audio identity.
Missing observations in older receipts stay missing. The canonical evidence
reader checks saved inputs, native outputs and the pinned recipe before
accepting a private execution record.

Optional `summaryScopeVersion: 2` keeps builtin LoRA/adapter descriptor fields in
their original node records while excluding them from the primary-model summary.
The parser recomputes summary, ambiguity and omissions with the same exact builtin
identities as the backend. Other primary owners and custom lookalikes remain
subject to ordinary ambiguity checks. Unknown versions are rejected. Without the
marker, legacy all-node aggregation remains unchanged, including a historical
adapter/base revision ambiguity. Refresh, output packages and history retain the
marker; parsing does not rewrite old receipts or prove that an adapter was applied.

`update_value` messages that match recognized output fields are attributed to the active run context. The client stores a bounded output view and synchronizes through `/studio_outputs`. A backend preview slot, scoped by workflow/node/field, is the authority for the main preview: an accepted new run marks the slot pending, a generated output promotes its durable output ID, and tab changes or browser refreshes do not reclassify it. The Previous strip excludes that ID. Saved canvas values and current-run heuristics are compatibility fallbacks only when talking to an older backend that has no preview-slot contract.

An output can carry:

- Media URL/type and backend storage metadata
- Model/task/template identity
- Prompt and generation settings
- Form, visual graph, graph binding, and API graph snapshots
- Parent/source/variation lineage
- Task/client-run/input-hash identity

Encoded video measurements are retained per media item as `mediaMetadata` with `source: "encoded-file"`. The output boundary accepts only positive finite measurements (integer dimensions and frame counts). Gallery labels use the primary video item's measured dimensions, frame count and frame rate. Without encoded measurements, use captured execution inputs labelled Resolved; only receipts without an execution-input capture fall back to values labelled Requested. Missing captured fields are not filled from form defaults. Inspect keeps requested settings, captured execution inputs and encoded measurements separate. Neither display path rewrites the form or workflow reused for generation.

Gallery restore creates a workflow tab from the snapshot. Rerun recomputes current readiness and Auto state before submitting; persisted output metadata is not blindly trusted as current runtime proof.

Gallery and Previous previews preserve declared text and JSON output types. Strings
display literally; other captured values use formatted JSON, including `0`, `false`
and `null`. React text rendering keeps markup inert in cards and the shared text
viewer. History parsing preserves explicit captured null; only absent values keep
the legacy URL fallback. Gallery's text/JSON download fetches the original backend file without
reserializing it; Previous and viewer downloads export the displayed text. PNG
packages, image overlays and Send to edit are unavailable for text/JSON outputs.
Metadata packages, favorites, history identity, workflow restore and rerun retain
their existing contracts.

For images, Gallery uses decoded media dimensions for the output-size label and
reports captured input dimensions separately. Reference-driven edit geometry may
have no explicit width/height call arguments. Do not infer those missing inputs
from the output image or form defaults. Inspect and refresh must retain the same
distinction between delivered media, captured settings, and legacy declarations.

Gallery and Studio output previews use `imageUrlLightboxOpener` for resolved
image URLs, including durable backend `/file` references and comparison pairs.
The lightbox retains the image URL sanitizer; raw base64 node-field values use
their separate encoded-image input contract.

Workflow packages are JSON. Image packages can also embed the `modiff.workflow` metadata key in PNG text chunks. Imported packages must be parsed/coerced at the boundary before they affect stores.

Studio's custom graph summary reads the current lowered graph on import and
reopen. A single declared model owner with literal selectors can use the
backend display label for its exact pipeline, profile and repository. A missing
or conflicting catalog label falls back to the declared pipeline. Model
references from several nodes or unresolved selectors retain the general graph
summary. A workflow share export also records that model identity in the
portable summary from the same captured graph. Legacy Studio form validation
and recorded output restore data keep their existing contracts. The portable
summary never rewrites executable nodes or attaches a managed Studio binding.

Gallery's PNG package export preserves existing PNG image bytes and converts
other decodable image formats, including JPEG and WebP, to PNG before embedding
workflow metadata. Conversion uses the browser image codec and rejects images
larger than 64 megapixels. Decode or encode failures remain visible export errors.

Expert's **Export → Service package** lazily loads `ServiceExportDialog`. It reuses
TopBar's existing Block/Modular lowering, checks the captured workflow context,
and asks the backend `/service_package` boundary for supported scalar inputs and
persisted preview outputs. Names refer to exact lowered node/field identities;
there is no second graph representation or client-owned model dispatch. The
backend owns portability checks, observed dependency/model/custom-code manifests,
and execution-time validation. `studio/servicePackage.ts` narrows responses before
showing candidates or downloading JSON. Auto keeps its existing compact menu.
Service packages run through the existing backend queue; they are not standalone
Diffusers Python or an alternative graph import format.

## Templates And Gallery Assets

Curated templates live in `src/studio/templates.ts`. Git stores their typed
definitions, asset identities, and small manifests. Published examples,
default-input media, and provenance records live in a public Hugging Face
Dataset pinned by immutable commit SHA. `src/studio/templateAssets.ts` is the
single URL resolver. Local mode exists for migration and verified offline
copies; release builds use remote mode and do not copy Gallery media into the
bundle.

Publication tooling in `scripts/` enforces:

- Template coverage
- File existence and media type
- Quality/review schema
- Provenance and duplicate-run rules
- Redaction of public local paths/source commits
- Manifest integrity

Keep recipe visibility separate from Exact/publication status. A template can be useful and visible while honestly blocked on an artifact or backend capability.

## Requests And Boundary Validation

Use `src/utils/requestJson.ts` for typed JSON requests. It provides timeout, status, parse, and error normalization. Domain modules should supply a parser when a response affects persistent state, graph execution, or security-sensitive UI.

Request owners also use latest-request/mutation guards so a delayed response cannot overwrite a later refresh/edit. When adding an endpoint:

1. Define the smallest response type.
2. Parse/narrow `unknown` at the boundary.
3. Add a finite timeout appropriate to the operation.
4. Make stale-response behavior explicit.
5. Normalize errors for the user without discarding useful developer evidence.
6. Add request contract tests.

## Styling And Accessibility

- `src/theme/modiff.css` defines Tailwind tokens.
- TypeScript-only visual constants live in `src/theme`.
- Reusable components live in `src/ui`.
- Feature components use tokens/primitives and describe domain behavior/layout.
- Dialogs, menus, tabs, and icon-only actions must retain focus, keyboard, label, dismissal, and scroll behavior.

`ModiffDialog` owns the bounded flex frame and accessible description. Optional toolbars stay outside the
scrolling body alongside the fixed header and footer. Model Manager uses that toolbar for search and inventory
sections; local search filters already-resolved profiles without refetching resource plans for each keystroke.
Refresh leaves search, section navigation and dismissal available, with progress in the footer. Destructive cache
actions remain disabled while an inventory operation is pending. Token drafts are password fields, cleared on
cancel/dismissal and never read back from the server. These presentation controls do not grant model access,
acknowledge licenses, change installation targets or initiate downloads by browsing.

See the [frontend style guide](frontend-style-guide.md). `npm run style:audit` prevents new raw visual literals outside approved source areas.

## Tests And Gates

Saved Modular instances are diagnosed against the loaded exact upstream block
ID/hash in `blockSeedRepairV2.ts`. A seed on a step that does not consume a
Generator remains a visible, nonblocking warning. The existing Graph Fix dialog
offers an explicit choice only when the concrete `state_in` / `state_out` ancestry
identifies an unoccupied Generator consumer. The atomic transaction moves the
seed field and its root/local bindings and incoming wire, retaining logical IDs,
values, unrelated graph content, layout and the immutable definition snapshot.
Sealed/mirrored ambiguity, stale contracts and local-subtree scope violations
are refused with an explanation. Loading a workflow never applies this repair.
Readiness invalidation includes effective graph/interface identities and cached
instance-value fingerprints, so collapsed model switches and repairs cannot
leave an old readiness result on screen.

Task-driven readiness invalidation tracks task identity, lifecycle, workflow
ownership and the displayed run label. Progress percentages, heartbeat timestamps
and step counters update their normal task surfaces without revalidating the
entire Block graph or rebuilding its Fix plan. Resource snapshots remain a
separate invalidation signal, and changing the selected workflow rechecks queue
ownership even when its graph is otherwise unchanged.
Explicit null telemetry clears the previous phase's status fields. Terminal
activity shows the final status and late progress cannot replace its archived
name, percentage or phase.

Run Details can offer Retry Decode when the backend confirms a saved denoising
checkpoint for that failed run. Submitting it opens a new run in the normal
queue and preserves the original model placement and VAE tiling by default.
Where the backend enables the option, a user may explicitly turn on VAE tiling
for that retry. An expired or unavailable checkpoint leaves the failure details
open with the backend's reason.

- `scripts/*.test.mjs`: unit/contract tests for graphs, templates, requests, Gallery, styles, and coordination
- `tests/e2e/studio-mocked/`: deterministic browser coverage with mocked backend routes
- `npm run check`: format, lint, types, styles, unit tests, build, and bundle budget
- `npm run check:ui`: mocked Playwright Studio gate
- Gallery verify/coverage commands: public example and template publication gates

Mocked browser coverage proves client behavior. It does not prove model installation, GPU compatibility, output quality, or a live backend model path.

Set `MODIFF_GALLERY_STABLE=1` for long browser regression runs to disable
development hot reload while independent checks update files. Headless Vite
servers used by tests/catalog readers set `server.watch: null`; they do not
need live reload. The interactive development server excludes generated
`artifacts/` as well as Playwright result directories from its watchers, so
large qualification traces cannot exhaust the host's inotify limit. When exercising
byte-pinned default-media uploads, `MODIFF_E2E_TEMPLATE_INPUT_CACHE` may point
to the `template-gallery/runtime-inputs/assets` directory of a pinned Hub
Dataset snapshot pulled through `huggingface_hub`. The mocked harness serves
matching cached bytes only after validating the SHA-256 basename; the app
still performs its normal checksum and upload. Missing cache entries retain
the normal remote path, so this option alone does not make the entire Gallery
suite offline. Backend file mocks match the `/file` endpoint exactly; broad
substring mocks can corrupt unrelated font requests containing `/files/`.

## Change Guardrails

- Preserve compatibility for existing graph JSON, local-storage migrations, backend endpoint names, and websocket message fields unless a coordinated migration is explicitly part of the change.
- Keep graph execution visible and single-sourced through `useFlowStore`.
- Keep network and persistence payloads guarded at their boundaries.
- Preserve workflow-tab/run attribution across asynchronous work.
- Document backend needs in the relevant public issue or cross-repository change; do not add workstation-specific handoff trackers to permanent docs.
- Pair runtime claims with the correct proof level.
- Update this document, user guides, tests, and backend contract documentation together when ownership or behavior changes.

### Reviewed video file boundaries

A reviewed upstream video input may be annotated as a list of PIL frames.
Its public file-path adaptation must describe the bound video file browser;
the decoded runtime connection remains a video socket. Wan Animate2's base
and distilled routes declare this adaptation explicitly. Updating those types
also updates the paired backend compiled catalog and its exact client pins.
Preserve creator values, graph edges, structural containers and their layout.
Do not relax generic input validation to accept an image file adaptation on a
video loader. The focused regression exports both creators with only their
required media paths supplied.

Helios Base, Pyramid, and Pyramid Distilled expose the generated video file
on the Image-to-Video and Video-to-Video Block boundary. Source width and
height remain independent outputs and describe the loaded input. The rendered
preview still comes from the same Video Export action. Saved instances retain
their original immutable graph and public sockets. Auto recognizes the exact
prior catalog definitions and applies the same graph, interface and resource
checks when those instances reopen.

The registered Cosmos 3 text-to-image outputs appear as Image on the
canvas. Wav2Vec2 and Whisper text outputs appear as Transcript. These
labels are presentation defaults for the exact registered output
descriptors. Editing a port label overrides the default. The displayed
name leaves the saved identifier, type, binding and definition hash intact.

The four registered Cosmos 3 Omni routes whose standard decode container
has exactly one decoder display an ordinary Decode Latents stage. The stage
projects every decoder socket, including the unwired Latents and Output Type
inputs. Inspect Implementation shows the original decoder. Audio branches
and customized container interfaces retain their own expandable views. The
projection leaves the stored hierarchy and execution graph intact.

Running from a generic User Node root resolves to a terminal media preview
inside that specific expanded instance (or its first terminal node when it
has no media preview). Both the store export and run coordinator use this
resolution. Other disconnected User Node instances remain outside the run;
ordinary incoming dependencies of the selected endpoint are retained. A
legacy User Node with no executable terminal fails explicitly.

### Block authoring and retained demo previews

`useBlockEditorStore` captures the workflow epoch, selected scope and request identity
for Save and Configure interface. `BlockEditorPanelV2` lazily renders their compact
right-workspace content; switching documents cannot apply a stale draft to another
Block. New User Nodes use an editable, prefilled name and omit outside nodes/wires
and derived crossing sockets.

`blockPreviewPersistenceV2` maps an exact run and field to its retained backend media
URL. A ready backend current-output slot for the same workflow/node/field can restore
completion missed while the browser was closed. A merely newer output from the same
node is insufficient. Snapshots, saves and reloads retain these durable references
without changing graph values or execution ownership.

### Recognized graph tasks in output history

`resolvedExecutionInputs` can carry backend `graphTasks` alongside captured call
arguments. The client validates each owner against its captured execution class:
Modular loaders, whole image pipelines, Transformers depth/caption loaders and
built-in image processors retain their existing node contracts. A unique supported task updates the output label while
leaving its saved form untouched. Gallery labels a receipt with absent, null or
conflicting task recognition as **Task not uniquely captured**, rather than using
the saved form's task. Only outputs without a consumed-input receipt retain their
historical task label. This metadata grants no
execution or resource authority and adds no frontend model-family dispatch.

Legacy whole-image imports with presentation roles and no explicit managed receipt
retain ordinary graph authority. Import preserves their executable values and
wires instead of synthesizing a managed execution specification. Explicit or
invalid managed receipts continue through their existing validation.

History model labels and Gallery filters use the validated captured model
identity. A readable catalog label for a generic pipeline requires a single
observed loader with a matching published repository and immutable revision.
Conflicting or missing catalog labels keep the captured pipeline name, and
Gallery filters keep their canonical model keys. Output packages include an
observed model owner in their portable summary while preserving the recorded
legacy restore form and receipt. Missing or ambiguous evidence is explicitly
uncaptured. Legacy outputs without receipts keep their historical labels. Finite,
safe decimal strings from native controls can be displayed as numbers without
rewriting the receipt or saved form. This presentation conversion never merges
conflicting captures or fills missing values from form defaults.

Versioned deterministic operation descriptors (`Builtin*OperationV1`) resolve
to their existing built-in presentation profiles only when the validated receipt
contains the exact native processor owner and matching summary identity. Their
source is the versioned `builtin://` operation contract, not a Hub model inherited
from a form. Without a graph-task declaration, a unique supported task can be
displayed from complete native media call controls; missing, conflicting or
unsupported controls remain uncaptured. Native receipts and historical forms stay
unchanged through history, output packages and reload. Captured outputs with no
prompt or model repository never borrow those fields from compatibility defaults.

Block preview projections retain source-field artifact metadata only when its
URL and available task identity match the current instance media reference.
Older cached artifacts stay in the immutable source snapshot but cannot override
a newer rendered output, including after save/reload or explicit legacy conversion.

V2 preview fields resolve their declared, owner-bound source to the canonical
execution node and output field before reading the active workflow's current
preview slot. A ready slot supplies the complete ordered media collection;
pending or failed slots retain their current-run status. The exact-task scalar
reference remains the saved fallback when no current slot exists. This applies
to collapsed and nested previews and older definitions that expose a declared
output preview as a control, without changing their saved graph or interface.

Durable Block text previews display the text value from the exact task and
field, rather than the retained `.txt` download URL. Only an explicit current
preview slot for the active workflow can advance the preview to a different
task. New Block creation excludes output preview fields from editable controls;
existing saved definitions remain intact. Legacy preview controls also project
the matching instance preview and cannot display stale source artifacts.

Queue rows and tooltips give completed/cancelled/failed states priority over
retained progress messages. Failure diagnostics remain visible, including for
older backend receipts.

Runtime Auto resource updates are applied only after the websocket handler
checks the active run's ownership. Their current-value comparison uses the pure
expanded-leaf export with seed randomization disabled; it never requests fresh
ancillary execution authority or submits that snapshot. Connected resource fields,
newer literal edits and conflicting shared Block controls continue to reject the
update. Successful patches retain one Undo transaction. Actual Run and Preview
still require their exact current ancillary execution scope before export and
submission.

Ancillary graph readiness resolves the current declaration asynchronously before
the synchronous collector inspects its execution scope. While metadata is pending
the graph shows Preparing; failed verification blocks Run with reload/reopen
guidance. Consumers share a display-only witness tied to the complete durable
graph, active workflow epochs and current registry/operation metadata. Stale
requests are aborted and cannot replace the current tab's result. Ordinary graphs
remain synchronous and request no ancillary metadata. Run and Preview still
resolve fresh declarations, and an unprepared synchronous export still refuses.

Durable node snapshots treat absent UI state and UI state containing only live
validation/status fields as the same authoring state. This keeps normal run
status updates from invalidating an unchanged Preview. Explicit authored UI
settings, including `false` and zero values, remain part of the source identity;
input, wire, worker and proposal receipt changes still invalidate Apply.

Reviewed graph transactions clear selection by default, including full model/task
replacement. An in-place action can explicitly preserve selection for same-ID
nodes when its plan declares no selection intent. PUP uses that option to keep
its inspector mounted through request refresh, verification and Apply. A plan
that explicitly selects or deselects nodes still controls selection. Selection
remains transient: it is absent from durable snapshots and does not relax
workflow epochs, graph signatures or Apply guards.

The additive `append-details-preserve-layout-v1` declaration selects the generic
`enhance_prompt_append_details` operation and one plain PUP generation. Its
version-three `caption-append-preserve-layout-v1` proposal appends the exact native
wording to the exact authored caption with two newlines; the entire authored
layout, including descriptions, remains unchanged. The client independently
checks that composition against the current declared policy, operation, request
hashes and producer before enabling Apply. Native wording cannot contain region
tags, Markdown fences or a table. The UI labels this as appended wording, never
native layout generation or semantic-fidelity proof. Apply stays one ordinary
history transaction; Regenerate recaptures the original request after an
untouched Apply, so appended text does not accumulate. Existing plain and native
structured proposal schemas remain strict and retain their own declarations.

Public append has separate FP32 and BF16/NF4 identities. The FP32 default and all
older parent DTOs retain their hashes; selecting the NF4 layout choice binds its
fixed provider controls without changing append composition or layout validation.
When a saved enhancement's current metadata is unavailable, Disable has a local
removal-only path: bounded matching parent/child role maps, the two exact built-in
provider/proposal types, their complete expected edges, and exclusive ownership
must all agree. It preserves the current authored pair instead of restoring an
unverifiable original request. Workflow context/signature guards and one normal
Undo transaction still apply. It neither refreshes execution authority nor
rebinds a profile; the ordinary reviewed model-change planner must select the
current public model before a current enhancement can be enabled.

A source-declared `required_diffusers_provider` binds an execution profile to
one of its declared optional overlays and to an explicit required-now runtime
requirement. Its specification repeats the exact identity as the hash-covered
`requiredDiffusersProvider`. Both legacy specification key sets remain valid
without that extension; omission, a different provider, base delivery or a stale
hash refuses a new provider-bound specification. This declarative dependency
does not hide model choices or grant installation, activation, fit or Auto
qualification. Observed runtime readiness remains a separate backend decision.

An explicit public execution profile may declare bounded per-task
`authoringRecipes`, including a distinct raw default and labelled raw choices.
Public descriptors and the private evaluation namespace share the same strict
offer parser: every row must belong to its exact profile, pipeline and supported
task, with unique choices and the declared default included. Known Studio model
identities retain those offers through the ordinary workflow picker rather than
discarding them at the legacy presentation boundary. The existing prompt editing
controls consume the same descriptor maps for both sources; public offers do not
receive `evaluationOnly` or inherit private authority. Payloads without explicit
offers preserve their earlier behavior, and public/private collisions still
refuse. This editing metadata grants neither model fit nor execution readiness.

The optional `layoutAuthoringRecipeChoices` offer adds explicit modes for authored
regions. It includes the normal append default and is disjoint from raw choices.
The descriptor carries these as `layoutPromptAuthoringChoices`; Enable selects
only an exact currently declared identity. A saved explicit mode survives Disable
and reload, while null layout, conflicting raw/layout selections and withdrawn
metadata refuse without editing the graph. Selecting a mode and enabling its
nodes remain one Undo transaction. No model name selects this policy.

The `constrained-authored-table-v1` mode uses a separate hash-covered
`authoredLayoutConstraint` and the generic `enhance_prompt_constrained_authored_v1`
operation. The client validates the closed source/tokenizer/limit contract and
matches it to the consumed request, exact original row projection, token input
fingerprint and sealed completion. A complete EOS may end at the token limit only
for this explicit mode. Existing plain/append completion rules and key sets stay
unchanged. The raw output hash is part of the existing sealed producer record;
it is not reconstructed from parsed JSON, whose escapes may differ. Apply still
requires the current producer, atomic authored-pair checks and human wording
review. Fixed coordinates, a valid table and `contract_only` metadata establish
neither generated geometry nor semantic quality, Auto or hardware qualification.

### Template weight storage format

Optional form and locked-template `weightFormat` selects immutable storage,
independently of compute dtype and diffusion quantization. Missing or native
values preserve historical native recipe hashes. A present unsupported or null
saved/imported value becomes a blocked `null` sentinel: the workflow and its
authored graph remain recoverable, hashes distinguish it from Native, and an
explicit supported selection is required before planning, installation or Run.
Execution and field-edit parsing stays strict. Explicit non-native values
participate in recipe locks, Modified detection, persistence and resource-plan
identity. Managed controls synchronize only inside their existing binding;
ordinary graphs remain authoritative over their own node values.

A non-native selection needs the current backend's exact profile, pipeline, Hub
repository, immutable revision and format-specific file manifest. Model Manager
uses that manifest, so a native-only installation cannot satisfy the selected
format. This metadata grants no runtime, Auto, model or Gallery qualification
and does not install packages or files during discovery. The legacy managed
Studio form planner still requires Expert for non-native formats. Ordinary
workflow graphs carry the exact `weight_format` field into the complete backend
workflow Auto plan; only that plan can admit a declared format and workload.
Native-only plans cannot be reused as format-specific readiness or hardware-fit
evidence.

## Browser page workspace checkpoints

Studio workflow tabs, the active document/form and the Flow canvas checkpoint use
`sessionStorage`, so another app page's welcome/output refresh cannot overwrite
the workspace restored on reload. Settings continue using shared `localStorage`.
When a page has no checkpoint, it recovers exact bytes once from the current
`modiff.studio`/`modiff.flow` shared keys before trying `studio`/`reactflow` aliases.
The page keeps a per-key recovery marker; clearing its checkpoint does not revive
an old shared document on reload. Shared recovery bytes are never overwritten or
removed. Existing document normalization and dirty-workflow retention still apply.
A blocked/full session store keeps live editing usable and shows the existing
Save/export warning; it never falls back to shared workspace writes. Session
checkpoints survive page reload. Saved workflows and server-backed drafts remain
available after app/server restart; closed-page or browser-session recovery uses
saved workflows/exports, with no promise to restore a closed page's unsaved tab
roster. Legacy import can recover only the retained historical shared snapshot,
not values that an older page already overwrote.

### File-backed audio and video input players

Load-node players and file-picker previews share `fileBackedMediaPreviewUrl`.
Selected filesystem paths are backend identifiers and go through the managed
`/media/preview` endpoint, including absolute POSIX paths and Windows paths.
Existing browser URLs and bundled public assets retain their normal handling.
Both scalar and picker-array selections project without rewriting saved params;
clearing the selection also clears stale output-backed input previews on reload.
Audio references selected from AV files use the backend's soundtrack conversion.
For a reviewed Gallery video input the player prefers its declared browser-playable
derivative. If playback fails it tries the original and the managed preview of the
local input. Downloads and execution continue to use the source recording.
When a built-in loader includes a dedicated player for the selected file,
the file field keeps its replace and remove actions. A distinct retained result
and a newly selected source each keep their own player. File fields shown alone,
including in the inspector, still display their source media.

Video file-picker previews reserve a bounded landscape frame before metadata
loads. Portrait clips remain fully visible inside that frame through
`object-contain`; their intrinsic dimensions cannot enlarge an arranged node and
cover neighbouring controls. This display sizing does not change the source
file, authored node positions, wires or saved execution parameters.

### Fresh example stage presentation

Bundled Example workflows use the same V2 visual stages as fresh templates. The
opener infers the form from the original graph, folds actual connected operations,
and preserves the ordered executable graph. Whole-pipeline Diffusers paths combine
the loader, private quantization and execution settings in Model Setup; their
native generation operation sits inside the shared Generate stage and already
performs its own encoding and decoding. The V2 boundary retains its authored call
fields rather than hydrating inactive controls for other models from the generic
root-node schema. Internal-only setup connections remain inside Model Setup.
Shared suppliers stay external. Connected video Load and Normalize operations
share Video Input unless another branch consumes the original clip. Storyboards
retain separate Shot groups. These wrappers grant no new execution or editing
authority, and ordinary imported files and saved documents retain their authored
presentation.

Fresh example and template layouts wait for two consecutive measurements of the
visible layout nodes, with a bounded five-second deadline and an explicit retry
error on timeout. Hidden nodes and owned projections are excluded consistently
with the layout engine. Initial form inference may settle during this wait;
switching the selected document or changing its canvas cancels the pending layout.
The final arrangement updates the same durable Block presentation used by normal
Arrange, before acknowledging the opening or creation.

Whole-task legacy imports follow the same ordinary-graph policy across image,
audio, video, 3D, speech, text and deterministic media. Presentation roles without
a current managed receipt do not grant managed-template authority. Existing
explicit managed receipts and template-owned documents keep their normal
validation. A rejected automatic form synchronization reports its error instead
of throwing through the React view; the strict imperative synchronization check
and existing Auto/Custom submission policy remain in force.

Existing decomposed template creators explicitly retain their historical stage
traversal, including the original provenance factory byte vectors. Fresh bundled
Examples instead preserve their canonical source order before folding any stages.
This compatibility choice changes presentation ordering metadata only and does
not reinterpret historical approvals or rewrite saved documents.

Planning-only templates remain available for reading their notes. Their card and
detail actions say “Planning only” and cannot create a workflow. The shared
creation entry point checks the same policy before creating a tab or changing
the active document, including callers outside the browser dialog. Model terms
review is not requested for an unavailable creation action. This presentation
guard does not change model execution, resource limits or historical assets.

New self-contained Block creation uses the existing legacy movement reducer as
a pure graph operation. The UI wrapper supplies reusable definitions and Cluster
metadata for explicit legacy edits; importing a planner does not import browser
configuration or read stores. The reducer and ordinary V2 compiler remain shared.

Node preview history requires the same workflow identity as the current document.
Unscoped legacy outputs remain in the gallery. Reusing canonical node IDs in a
fresh example cannot attach those outputs to its input previews or expand its
layout with unrelated media.
<!-- Runtime option projection follow-up, 16 November 2026. -->

Aliased Block controls resolve current runtime option presentation through the
same declared control bindings used by connected-input hints. Every mirror must
agree. The current backend may mark hardware status as
`runtimeOptions: availability` or physical device enumeration as `choices`;
saved/imported markers cannot grant this behavior. Dynamic options providers
remain authoritative. This refresh never persists a second field schema or
changes values, definition hashes, executable API or authority receipts.

Numeric fields compare a committed value with the actual saved value/default
before writing. Leaving an untouched field cannot add an Undo entry, and Enter
commits once. Out-of-range saved values can still be corrected by an explicit
commit. Native browser regressions cover Tab, Enter, Undo/Redo and Save/reload.

Ordinary visual stages resolve field actions through their declared native
bindings, including mirrors. Their renderer uses the real node identity; a
presentation label is not an action owner. Imported schemas may omit callback
hooks, so explicit edits resolve those hooks from the current native registry.
Returned field values and metadata update the workflow-owned effective graph
and public values through the existing Block reducers. Reusable definitions and
registered Block editing policies remain intact.

A changed native signal from a scoped metadata response or a user connection
may dispatch its registered downstream metadata hook. Imported ordinary consumers
with omitted or suppressed automatic hooks use the current registered hook for
that explicit change too. A scoped reply identifies its exact publishing field
and value; superseded payloads cannot replay callbacks, and a rendered relay
copying the value early cannot swallow the downstream refresh. Opening or restoring a
stage does not replay those hooks. Saved disabled presentation cannot veto a
registered metadata refresh, but does not grant execution or bypass model,
resource, consent or sealed-control checks. Stale session, tab, canvas and form
responses retain the ordinary rejection rules. Browser regressions exercise
model switching, downstream contract updates, Undo/Redo and Save/reload without
submitting a graph or downloading weights.

Fresh graph measurement waits start their bounded observation window on the first
available browser frame. A large synchronous initial render must not exhaust that
window before ResizeObserver can report its first bounds. Completion still requires
two consecutive measured frames; incomplete graphs still fail instead of being
laid out using invented dimensions. Example and template opening share this rule.

Model-reference inspection reads `modelReferenceInactiveWhenHidden` only from the
current native registry. An explicitly inactive auxiliary may retain its selected
repository without being reported as a missing dependency. Imported opt-out hints,
hidden primary models, active auxiliaries and unknown visibility remain conservative.
Inspection never clears a selection or grants backend execution/resource admission.
Stage control disclosures use a zero-minimum single-column grid. A long model
identifier must shrink or truncate within its control rather than setting an
intrinsic grid width larger than the node. Apply this constraint to both shared
stage controls and Encode Inputs groups; clipping the parent alone hides the
controls and does not correct their layout. This is presentation only and must
preserve the native execution graph and authored values.

# Expanded visual-stage field actions

Projected containers expose declared local controls, not native callback owners.
Resolve those controls through the owning instance and its exact container
interface before looking up the native field action. This also applies when a
visual stage is nested inside a storyboard shot. Stale renderer identities and
foreign owners must fail closed. Hidden inherited aliases remain presentation
metadata and must not be treated as additional visible controls or rewritten in
the persisted execution graph.
