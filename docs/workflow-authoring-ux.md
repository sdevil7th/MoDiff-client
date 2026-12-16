# Workflow authoring and model selection

Creator opens Templates. Developer opens Workflows. Both use the same editable
nodes, Blocks, execution path and independent memory policy.

## Choose a node on an empty canvas

Start with Process Image, Process Audio, Process Video or Process Text/Data for a
deterministic media operation. Select the operation on the card. For generation,
start from the task to get the connected model setup, inputs, generation and output
that its adapter supports. A mask, independent control source, optional upscale
or second soundtrack has its own editable connection.

Search for a specialist such as Gaussian Blur or Decode Latents when you need
its precise controls or an intermediate result. Dragging from a port offers
compatible specialists. **Show implementation nodes** opens the broader library.
When an output has no compatible destination, the picker can offer another
output on the same node and name a destination for it. For example, a native
depth map can offer its preview image for an image processor. **Use … output**
switches the starting socket. Choose a destination to add the node and wire,
or press Escape to leave the workflow as it was. A search with no results
can be cleared to recover the matching destinations for the original socket.
On an empty canvas, **Include catalog Blocks** adds prebuilt compositions to the
unfiltered picker. A matching name or compatible wire also finds them. Saved
Blocks stay accessible under their authored names.

After inserting an advanced operation, its card shows the selected action.
For example, **Pipeline Quantization** supplies a quantization configuration
to **Execution Settings**, which collects device, memory and other loading
choices for the model. Search **Runtime Settings** to find both. A custom
heading on a saved node stays visible.

Fresh examples use one Video Input for a file and its normalization, including
when the prepared clip feeds an edge processor. Prepare Mask combines loading
and aligning a mask. Composite can include foreground sizing, padding and cropping.
A video-to-video workflow with separate footage and motion guidance has two Video
Input cards. Their file pickers identify the source video and the control video.
A saved loader from before per-action video metadata can restore controls when
its library, adapter, schema and ordered modes still match the current registry.
A separately consumed intermediate remains accessible. Opening an existing user
document respects the presentation saved in that document.

Importing a generated workflow JSON by file picker or drag uses its verified
layout signature. Studio measures the visible cards before spacing them, so a
tall file picker has room beside the next stage. Import keeps the graph's nodes,
connections and order. Moving or resizing a node in the JSON invalidates its
generated geometry. Saved Studio documents, exported workflow packages and
older files without the signature reopen with their authored positions. Use
**Arrange graph** to lay out one of those documents manually.
Dropping workflows in quick succession opens them in that order. An unreadable
file reports its error and the next import can still open.

Older saved model loaders can omit the role of a component output. On
restore, Studio fills that gap from the installed node definition when the
action, socket, direction and type match. This keeps existing wires connected
as the downstream controls load. Changing the model still checks each wire
against the new model's component contract.

Scheduled video recipes load their prompt windows into the Generate stage on
first open. Masked video recipes can place a single Composite stage between
Upscale and Video Output. It takes the original clip, the generated clip, and
the aligned mask from their existing connections. Prepare Mask owns mask
growth. Composite owns edge feathering.

## Preview an image batch

**All images** passes on the full batch. **Image indices** chooses what the
**Selected images** socket sends. Enter `0` for the first image, `2,0` for the
third followed by the first, or leave the field empty to select the whole batch.
When the incoming wire carries latents, connect a **VAE** and choose the
**Decode device**. Connecting decoded image pixels hides unused decoder settings. A connected decoder stays accessible.

### Check a draft before running

A fresh task opens on the first missing model, source, or prompt. Use **Workflow stages** in
Studio to move between visible cards. Pick a card to focus it, or use Fit to see the whole
graph. Opening a saved tab preserves its own layout. A preview shows a result in the editor.
Add a connected **Export** stage when you need a media file.

When Run is blocked, open the status in Studio. Each required input appears once even
when both the file check and the graph check find it. Two inputs with the same name
can still need two separate files. **Choose model** opens the model picker on a visible
owner. **Choose source image** and **Choose mask** open the relevant backend file
picker. Use the upload area on Media Input for a file on this computer. For a nested
or ambiguous input, use **Inspect node** and expand its Block. Recheck after switching
tabs or changing the graph. Auto checks memory separately before dispatch.

An unbound draft starts with an empty model, revision, execution profile and checkpoint
variant. Choose an exact model for the task or connect a compatible supplier. An
independent **Checkpoint variant** control, when present, refines the selected model.
Opening the picker never downloads weights or approves terms.

**Templates** keeps the search and filters while you inspect a recipe. In a comparison,
focus the divider and press Left or Right to move it, or Home and End for a single
side. **Back to templates** returns to the card. A missing comparison offers a retry.
In an empty Gallery, **Import media** uploads a file to the connected backend.
**Browse templates** opens the recipe browser. The toolbar Export menu also offers
workflow and result packages, graph files and services.

## Start a workflow

In Developer, search for an action or filter by Image, Audio, Video, 3D, or Text &
Utilities. Click a task once to create connected nodes. Select the model on the
loader and edit the prompt or parameters on the graph. Creating a graph does not
load models or install packages. Custom node source review remains available at
the bottom of the chooser and through Nodes → Custom nodes.

A fresh search covers all workflow categories. Select a category to narrow the
results and choose **All** to broaden them again. Both actions keep your search
text. **Show all workflows** clears the search and the downloaded-model filter
when no tasks match.

The backend resolves a task against published execution profiles. It prefers the
last explicitly selected compatible model when its exact artifacts and runtime
are available. For new image tasks, eligible FLUX 3, MiniMax H3 Image, FLUX.2
and FLUX.1 models have priority in that order. Within each group and for other
tasks, Studio prefers a composable route, then the lower estimated memory
requirement. Templates and saved graphs open with their authored models.
Automatic memory checks the existing read-only resource planner. Custom memory
leaves that choice to the operator. No selection loads weights or changes creative defaults. If no
route qualifies, the connected draft has an empty required model field. Select a
model there before running. Run independently rechecks inputs and resources.
Remembered selections are bounded local authoring preferences, not execution approval.

Fresh public model selections use the backend's declared size, compute dtype and
optional weight storage format defaults. A bounded profile can therefore start
at 512 square with FP8r storage while retaining BF16 compute. These are visible
creation settings; selecting a model never installs its files or qualifies it
for Automatic memory. Saved workflows and authored values keep their settings,
and Run checks the exact current graph against the backend's resource plan.

Composable routes present independent steps in task stages such as Model Setup,
Encode Inputs and Generate. Tasks can need additional image, mask,
conditioning or audio operations. Whole-pipeline routes expose Generate/Edit
operations instead; those nodes do not claim independently replaceable denoising.
Qwen-Image 2.1 uses its supported whole-pipeline route with the compatible
installed Diffusers release. Its historical source review remains separately
pinned.

Built-in stages use the same ordinary node renderer across image, audio and video.
**Generate** presents the public sampling and decoding controls in one card.
**Inspect implementation** lists the underlying operations. **Edit stages**
separates those operations on the canvas as an undoable edit. A saved built-in
stage that was expanded under the older renderer opens as one node.
Reusable Blocks and storyboard shots retain their expandable composition view.
Opening a shot shows ordinary Image Input, Encode Inputs and Generate cards
where those stages are used. Assemble or Assemble & Export is a single card
with the ordered shot inputs and delivery controls. A stage with an authored
nested composition retains its editable Block view.
Identical typed model inputs share one socket when they receive the same output.
Empty optional bundle inputs can also share a socket when their consumers belong
to one model owner. Different sources, required empty inputs and authored bundle
values stay separate. This presentation does not change backend execution.

Encode Inputs keeps one connection when the same image output supplies matching
encoders. Opening and closing frames have separate sockets. Generate uses one
VAE connection when the sampler and decoder share the same component output.
Different sources and fields with their own fallback values remain separate.
Music routes that encode inside Generate keep that existing structure.

For an older saved Encode Inputs or Generate stage, open the node's options
menu and choose **Merge shared inputs**. The edit is undoable, preserves the
saved reusable definition and current settings, and refuses inputs that cannot
be shared safely. Opening a saved workflow alone does not rewrite its interface.
Model and task changes retain a repaired shared connection when the new route
can retain the supplier and its compatible consumers.

The node palette lists **Encode Image** under Models & Components → Condition.
Find the shared **Upscale Image or Video** node under Image & Video → Upscale,
or search by either media type. The Normalize Video, Scheduler, audio mux and
audio generation cards distinguish their controls from the results available
on their sockets.

Curated fresh image recipes can request an exact backend `authoringRecipeId` on
the ordinary operation-starter endpoint. Its optional hash-covered `authoring`
record uses the existing role, edge and semantic form-binding tuples, plus
primitive `initialValues` triples. The backend binds the recipe to the reviewed
pipeline, task, execution profile and base specification. It declares retained
attention/VAE settings, the real Guider's CFG control and FLUX's separate embedded
scale. Qwen masked recipes explicitly select the owned whole-v1 compatibility
policy; outpainting declares the canvas utility and image/mask wires directly.
These are creation defaults, not a second executor or model-loading path. Clients
materialize ordinary nodes, seed untouched unconnected values and then apply
the authored form values. Existing authored or connected settings are preserved.
Requests without a recipe retain the ordinary developer starter defaults and
response envelope. Opening or running a saved graph never requests these defaults
or rewrites that graph. Unknown recipe IDs and mismatched pipeline/task/profile
selections fail closed.

Canonical example-library generation publishes ordinary executable leaves using
the existing projection for MoDiff's declared visual stage groups. Current public
control values, typed wires, operation ownership and stage roles are preserved;
user/custom Blocks are retained. This export mode validates the existing Block
hashes before projection and applies portable-data cleanup afterward. Ordinary
Save/export and the active canvas retain their grouped Block definitions. The
generator does not edit or rehash immutable nested definitions to sanitize them.
Pair-only regeneration also retains the published device fallback defaults on
unchanged, unambiguously matched executable nodes, rather than substituting the
generator host's defaults. Authored device values and fresh field schemas remain
intact; ambiguous matches or incompatible preserved defaults reject regeneration.

## Keep activity out of the editing area

The Fit, Focus selected stages, and Arrange controls sit beside the workflow tabs.
Fit and Arrange wait for late-loading controls to reach their working size. If an editor fails, Fit uses the visible card bounds so its reload button stays reachable. If a field misses the initial layout deadline in a fresh example or a verified generated file, MoDiff spaces the cards using their available sizes. Run Arrange again if a late field grows. Reopening a hand-arranged file preserves its positions.
When a page opens with only finished activity, **Session activity** shows a
compact count. Live work opens the list automatically and keeps its result
visible unless you fold it. Click the heading to fold or reveal the same
notifications, or use Enter or Space. The heading retains **Active now** while
work is running or downloading. Folding preserves history, work and the canvas.
The toolbar's download activity button opens the list when you need download
progress. **Clear** remains a separate action for finished notifications.
Session activity has its own row below the canvas. Expanding it gives history a
scrollable area and keeps the visible sockets and selected-node actions reachable. A finished run keeps its status and elapsed time. Progress bars belong to active work.

## Structured image layout and optional prompt enhancement

An encoding field exposes structured layout only when its current backend schema
declares support. Region IDs, descriptions and normalized boxes remain ordinary
graph values with Undo/Redo and saved-workflow persistence. Version two separates
Place, Relocate from source and Remove from source. Removing a source explicitly
converts the draft to Place, retaining its description and target box; a removal
without a target starts with the full-frame target. Connected fields remain read-only.

Source-region tools require **Read encoded references** from the matching encoding
task. The client checks the recorded graph and reference identities before offering
those coordinates. Replacing or reordering media invalidates that context; read the
new encoding and explicitly rebind affected regions. A cached display summary is
not permission to execute a different source graph. Ordinary nodes and exposed
Block fields share the same editor and validation.

Where the current backend recipe declares an optional enhancement, **Enable
enhancement** adds its ordinary nodes and bindings through one graph transaction.
Review its model and resource settings, then choose **Preview**. Normal workflow
Run continues to use the authored prompt and excludes the declared optional
branch; Preview runs only that branch and its declared dependencies. Both paths
retain the selected Auto or Expert resource policy.

**Apply** requires the completed owned Preview, current runtime/source identity,
consumed inputs and validated output summary to agree with the current document.
Changing the prompt, references, model, workflow or worker invalidates a stale
proposal. Apply uses the ordinary Undo transaction. **Regenerate** reuses the
original request after an untouched Apply; **Disable** preserves subsequent user
edits. Reload requires a fresh verified Preview before applying a proposal.

For an authored layout, **Append wording: BF16 + NF4, preserve authored layout**
is an explicit alternative to the unchanged FP32 append default. Choose it before
Enable. It pins the reviewed PUP model and BF16/NF4 provider controls; it never
falls back to another precision. Both append modes keep the exact original caption
prefix and every authored layout field, adding only reviewed wording. They do not
ask the model to generate a region table. Runtime readiness and memory fit remain
separate checks.

An older enabled enhancement may refer to a retired execution profile. If its
current declaration cannot be resolved, **Disable** can still remove the two
exclusively owned built-in enhancement nodes after checking their saved ownership
and complete connections. This recovery keeps the current prompt, layout, media
and unrelated graph values, including previously applied wording. It is one
undoable edit and grants no execution permission. Then use **Choose model** to
select the current public version of the same model, review the normal model
change, select the desired current enhancement mode, and **Enable**. Refresh alone
does not migrate an old profile; shared or ambiguous enhancement branches require
explicit connection repair before Disable.

Older schema-one operation hints may omit the retained-settings list. Reading
those controls treats the missing list as empty without rewriting the document.
A present malformed list remains invalid; the current backend declaration and
normal reviewed model change are still required.

The same-model change preserves an inline legacy layout when its exact task,
artifact, owner and resolved layout schema remain compatible. Bound source regions
also require the existing ordered reference and preprocessing context to remain
exact; only the explicitly replaced execution-profile selector is excluded from
that comparison. Other changes, including changed context declarations, keep the
old layout in the normal retained-setting review rather than reusing stale source
bindings. Connected layout inputs use the ordinary connection review.

An enhancement declaration may additionally select `preserve-authored-v1` for
structured layouts. Preview may enhance the caption and region descriptions only.
This capability uses a distinct private version-two authoring recipe. Existing
version-one plain recipes keep their exact declarations and bindings; importing
an old document does not silently upgrade it to structured enhancement.
The complete table must map one-to-one to the authored IDs, source image indices,
source/target boxes and actions. A generated ID can be remapped only through a
unique exact geometry/source/action match; ambiguous or changed regions are refused.
Coordinates must map exactly to the publisher's integer grid and are never rounded.
Existing reference bindings are retained, never created by enhancement. Apply
does not grant a new source-region tool: `sourceRegions: false` retains that
boundary while `layoutPolicy` admits preservation of an already authored DTO.
The downstream encoder still checks the current reference binding. Apply
changes the caption/layout pair in one Undo transaction. Native model output,
browser Apply, model turnover, Auto placement and hardware fit require their own
validation; a declaration or client contract test does not establish them.

## Group nodes into a reusable Block

Select nodes and choose **Create block**. New definitions use Block V2 and can
contain existing Blocks such as Encode Inputs. Their nested contents, values and
crossing connections are retained. Existing saved definitions are not rewritten.
Creation errors appear inside the dialog. Public sockets and controls remain
available; the dialog lets you choose controls and rename ports.

Connection validation follows executable nodes inside containers. A loader and
denoiser grouped around an external encoder can exchange values without creating
an execution cycle. Required input checks also inspect these internal nodes; a
missing model connection blocks Run and identifies the affected node or Block.

**Fix graph** recognizes output connections through public, mirrored and direct
Block crossing sockets, including collapsed internal nodes. Moving a Resize out
of a Block keeps its existing route to an internal Preview; Fix does not suggest
bypassing it. Missing or invalid crossing connections still receive diagnostics.

When changing a model inside a Block, the change preview may retire untouched,
automatically derived outputs that the new route cannot provide and nobody uses.
Connected outputs, configured interfaces and preview bindings remain protected.
Incompatible contracts require repair before the change can be applied.

Scalar inputs declared with an editor (text, number, toggle or choices) retain
both their editor and optional socket. A connection supplies the execution value
and disables the literal editor; disconnecting restores the saved fallback.
The source is shown when available. Model and media inputs retain their sockets.

Field callbacks follow declared aliases on containers and visual stages. An
ordinary native leaf inside a user Block keeps its direct callback owner; its
input or output socket is not another container interface. Cyclic projected
aliases stop resolution without changing the Block or granting a new callback.

For a custom graph using Auto memory, **Graph ready · Auto check at Run** means
static graph checks passed. Run checks the exact backend resource plan before
submission. Use **Resources → Check Auto execution plan** to inspect it earlier.
Installed model files alone do not qualify a recipe; Custom memory retains your
chosen settings without claiming Auto qualification.

## Change the model

### Model Setup adapters

An empty Modular setup with a connected, declared non-image output hides the
image adapter section. Existing adapter rows and connected suppliers remain
visible. Direct audio workflows use their own declared adapter policy.

**Add LoRA** requires the selected image model's current backend capability,
execution profile, exact repository/revision pair and registered adapter sockets
to agree. Missing, refreshing or unsupported metadata disables the action with a
reason; opening and applying an adapter draft both recheck it. A LoRA socket alone
does not declare model support. The profile's optional `repository_revisions`
metadata contains bounded, unique pairs for its declared repositories; older
metadata remains readable but does not authorize new adapter edits.
An optional selected-profile `adapterAuthoring` policy can explicitly permit
editing adapters for its declared task, exact base-model pair and registered
adapter node. That permission is separate from aggregate model support and
runtime qualification. An optional `requiredControls` map constrains the
actual model owner before Add, Edit or Move. The current conditional Super
image route requires NONE/Auto Offload disabled/CPU weight staging, no
quantization or external components, and remote code disabled. Redux editing
requires effective NONE, no quantization/prequantized component, and declared
`device_map=none`. A declared pure execution recipe may override placement; a non-`none` raw
loader device map still wins over the recipe. Unbound `null` inputs qualify
only through the current registered optional-input schema. Missing,
malformed, unknown or ambiguous controls disable editing with a reason; no
field or execution recipe is inserted to obtain permission. Auto can use
only an already admitted candidate satisfying these controls. These checks
do not enable model execution or satisfy Cosmos safety/runtime readiness.
Without it, native aliases retain the canonical
pipeline's adapter restrictions. Malformed or mismatched policy disables edits.
Separate policies cover the dense pinned FLUX.1-dev, FLUX.1-schnell and
FLUX.1-Krea-dev native text-to-image profiles, FLUX.1-Kontext-dev editing, and
FLUX.2-klein-4B text-to-image and editing. Each permits only its own reviewed
repository/revision pair; sharing a pipeline class does not transfer permission.
Multi-reference authoring uses the current backend owner's explicitly declared
edit execution mode, with the actual task and profile still checked. Saved graph
hints cannot grant that mapping. Compatible FP8/NVFP4 models, Klein Base/KV and
unrelated tasks receive no permission from these policies. Existing runtime
routes and qualification remain unchanged. Add also checks the owned-row limit. Reaching that limit
leaves permitted existing rows editable and reorderable.

Existing unsupported adapters stay visible with their values and connections.
Their editors and ordering controls remain disabled; **Remove** can repair the
graph through the ordinary Undo transaction, subject to shared supplier and
sealed interface checks. Opening a saved graph never discards adapters or regroups
its stages. Reviewed whole-image adapters preserve the owner-to-generation scope
through their actual pipeline sockets rather than becoming operation stages.

Fresh native image recipes group their declared image decoder and connected
Preview into **Image Output**, including decoders whose backend operation uses
the generic `diffusion.decode_latents` identity. This changes presentation only;
the executable decoder, output fields and Preview edge remain intact.

### Export a weighted LoRA

**Merge Diffusers LoRA Artifact** requires a component with PEFT's weighted
merge and adapter export APIs. Select the transformer or UNet that holds
**all** the source adapters. Loading an adapter on a text encoder does not
make it available on the denoiser. A component can support mixing weights
at inference time without supporting export.

Use a fresh output directory and a new adapter name without dots or path
separators. MoDiff writes the adapter and its merge manifest together.
With a PEFT wrapper, MoDiff removes the temporary merge from memory after
export and keeps the original adapters available for another mix.

### Guidance control visibility

Removing a Guidance row through Configure interface hides the row, not the
underlying operation or its effect. The current value is retained on its original
stage. Explicit removals are recorded by `{nodeId, fieldId}` in the optional
instance `presentation.removedControlBindings` list and survive reload and dynamic
field refresh. Re-exposing a control clears its removal record. Reusable-node
definitions can carry the same optional `removedControlBindings` list as initial
presentation; it is excluded from execution identity. Both client and backend
validate bounded, unique bindings. Historical omissions without a removal record
are not guessed to be deliberate removals, and opening a workflow does not rewrite it.

### Model selection

The **Model** row shows the current checkpoint. Open it to choose a different
one. The reset icon restores the model's defaults for unconnected prompts
and generation controls. The cable icon opens the available connection and grouping
actions. Hover or focus either icon to see its label. **Runtime settings**
contains the built-in loader controls for device placement and memory use.
A narrowed node shortens the displayed model name. Hover the selector or open
it to read the complete name.

The model field of a canonical loader opens **Choose model**.
Search by model or repository and optionally filter to Downloaded. Names precede
repository IDs; download status is a trailing badge. Selecting a row resolves the
backend starter and updates the owned operation graph through the normal graph
transaction. Edited compatible values and unrelated branches remain intact.
An untouched starter can change between composable and whole-pipeline routes
without leaving disabled old nodes: its internal edges and controls are checked
against a backend-resolved baseline, and its unique media preview is reconnected.
Edited values, custom wiring or ambiguous outputs use the preservation/review
planner. Schema or connection differences requiring review are shown before applying.
Undo/Redo and saved workflow reload use the same graph history and persistence.

Model-change **Needs attention** details open automatically for each selected
model requiring review. Read the incompatible values before Apply; the operator
can still collapse and reopen the section with the pointer or keyboard. Keeping
the current model leaves the graph unchanged. This presentation does not resolve
an incompatibility, waive validation or change the model-selection planner.

Legacy managed Task changes apply the existing fallback for an unavailable
default/CUDA device using the current backend runtime metadata before building
the graph. CPU offload settings normalize through the ordinary form policy;
authored prompts remain intact. Explicit unavailable XPU, MPS or unknown device
choices remain visible for validation. A newer document or creative edit still
cancels a pending graph operation.

A raw implementation/component loader has a picker restricted to compatible
installed artifacts. In a connected workflow, model selection derives the Pipeline
Type and applies both atomically. A raw implementation loader exposes Pipeline Type
only when no workflow/model-choice contract can infer it. Clicking a row
applies its repository to that field. **Manage model files** opens management;
copying a repository ID is not required for selection. Canonical switching does
not broaden a legacy loader's accepted runtime contract.

Model choices remain backend-declared. Standard and Modular routes for one
repository share a model row. The current implementation stays primary; otherwise
ready composable operations are preferred. Other implementations remain available
under the row's disclosure. An explicit successful selection is remembered per task.

**Restore model defaults** resets unconnected creative controls using the selected
profile's starter. Model ownership, memory settings, media and custom branches
remain intact; Undo restores the prior graph. Public Block model controls resolve
the owning internal loader before using the existing atomic Block transaction. Imported custom sources still require explicit review
and approval; opening a picker or choosing Developer does not enable code.

## Names, examples and library

Raw loaders use distinct names: **Load Image Pipeline**, **Load Audio Pipeline**,
**Load Modular Components**, and **Load Model Component**. Composable workflow
canvases present the loader and its settings as **Model Setup**. Other corrected names include **Prepare Outpaint Canvas**,
**Generate Image with Control**, **Preview 4-Channel Latent**, and **Export Video Asset**.
Names are selected by execution identity, not guessed from class-name substrings.
Serialized identities and custom titles are preserved; previous built-in labels
remain searchable.

New resolved operation schemas receive task examples. FLUX Schnell, FLUX.2 Klein
4B, Z-Image Turbo, original Qwen Image, Stable Audio Open and AudioLDM2 have
concise creator-derived examples with source links. Earlier Qwen 2.1 examples remain intact. Other
mapped tasks use labeled MoDiff examples. Numeric settings continue to come from
reviewed execution profiles. This does not migrate saved prompts or replace edited
values. Full creator-example coverage and all legacy insertion paths remain tracked
work; the presence of a sample does not qualify a model's output.

The sidebar offers **Start**, **My workflows**, **Example workflows** and
**Recovery drafts**. Start uses the same task browser as the Developer launcher;
it creates a separate tab without replacing the current graph. Open workflow
shows My workflows. Lists remain bounded and paginated.

New documents autosave as recovery drafts. Explicit Save promotes them to My
workflows; a delayed autosave cannot demote a saved document. Existing documents
without an intent marker are treated as saved without rewriting their files.
Unknown historical documents are not reclassified or deleted.
The open library incorporates acknowledged backend saves and deletions immediately,
so closing a newly saved tab keeps its row available without Reload workflows.
These summary updates do not refetch on canvas edits or overwrite newer unsaved
tab contents. An older list response cannot undo a later save acknowledgement.

Reopening an acknowledged document does not create a new backend revision just
because the canvas adds disconnected-port metadata or the registry's exact empty
image preview. Save comparison uses the same narrow hydration rules and captures
the relevant node definitions at acknowledgement. It does not rewrite the stored
snapshot or ignore authored inputs, nonempty previews, schema changes, wiring,
positions or later registry changes. Actual edits still autosave normally.

Shared select, combobox and multiselect menus use an 18rem preferred cap, further
limited by available viewport space. The cap is passed through Headless UI's
anchoring constraint so its inline styles cannot override the intended limit.

## Verification boundary

Regression tests cover naming, task creation, model changes, edited prompts,
Undo/Redo, reload, cancellation and long option lists. Backend tests resolve
contracts without loading weights. These checks establish authoring behavior;
they are not all-model image/audio output qualification. Video output qualification
remains separate.

A recorded Windows Auto run on an RTX 4080 with 16 GiB VRAM and 32 GiB RAM
generated a 1024 × 1024 image in 50 steps with original Qwen-Image
(revision `75e0b4be04f60ec59a75f475837eced720f823b6`, BF16, SSD streaming).
An unchanged repeat reused every stage and returned identical image bytes.
Changing only the seed reused model loading and prompt encoding and produced a
different image. This evidence covers that configuration. Other Qwen variants,
loading modes, hardware and current builds require separate checks.

Native Modular execution has also been checked with Z-Image Turbo and FLUX.2
Klein 4B using the same generic graph. An unchanged Z-Image rerun reused all
nodes; changing its seed retained models and prompt encoding; changing its prompt
retained models. Switching to FLUX preserved the edited prompt and generated a
new image. This is representative execution evidence, not every-model coverage.
A first Run click immediately after switching and editing parameters failed to
submit during this check; a later click succeeded. That timing issue remains
under investigation; a fresh-session first-click repetition passed.

A later instrumented repetition of baseline, unchanged, seed, prompt and FLUX
model-switch runs submitted successfully on the first click in all five cases.
The original intermittent failure is retained as unresolved; this is diagnostic
evidence, not a claimed fix.

## Final representative authoring acceptance

The final production-build journey created a Z-Image Turbo text-to-image workflow
from the task browser, restored its creator-derived prompt and completed all five
independent Modular nodes on the first Run click. The workflow was explicitly
saved, a second workflow was created from sidebar Start, and the first workflow
was converted to a user Block. Its public model control then switched the same
Block to FLUX.2 Klein 4B and completed all five nodes on the first Run click. Both
1024×1024 outputs were visually reviewed: the restored Z-Image prompt produced
the intended portrait and the FLUX prompt produced a cat with the legible requested
sign.

That journey exposed one compatibility defect before it passed. A derived Block
interface can contain optional fields from its source model that the target model
does not implement. Model replacement now removes only unavailable fields that
were generated automatically, remain at their defaults, have no stored boundary
value and have no outside connection. Explicitly configured interfaces, connected
inputs, sealed controls and edited values continue to reject an unsafe switch and
use the existing review path. The focused operation-authoring suite covers both
the allowed and protected cases; the final client check, production build and
bundle limits passed. The mirrored backend web bundle matches the tested client
distribution byte-for-byte.

This is representative acceptance of task-first creation, defaults, save/draft
separation, Block ownership and cross-family Modular switching. It does not expand
the all-model image/audio qualification boundary above. The browser harness ended
with a bookkeeping assertion that expected the still-open recovery draft in the
mocked saved-document list; application execution, output capture and error checks
had already passed, and only the explicitly saved workflow had correctly been
written there.

## Preview image framing

Template image cards and their detail view keep the complete published image
inside the existing preview frame. The image must be sized against the frame;
`object-fit: contain` alone does not prevent intrinsic image height from
overflowing a CSS grid and being clipped. Square, portrait and landscape media
are covered by measured frame-boundary browser checks at narrow and wide sizes.
This is presentation only: source media, approved recipes and generation
parameters remain unchanged.

## Large saved workflow checkpoints

The browser recovery cache retains the active workflow, every dirty workflow,
and unacknowledged documents. It bounds redundant inactive saved copies by
count and serialized size so several large saved graphs cannot prevent the
active tab checkpoint from being updated. This does not close live tabs, delete
backend documents, trim their contents or limit workflow/model size. Saved
documents omitted from the browser cache remain in My workflows; clean
acknowledged drafts remain in Recovery drafts. If the active
workflow or unsaved edits alone exceed browser capacity, the existing Save or
export warning remains in effect.

## Guidance model connections

The standalone Guider exposes its choice of guidance algorithm and its
model-specific controls after a connected Denoise stage supplies a model
identity accepted by the Guider. General guidance controls remain editable
while the model connection is absent. The canvas and Parameters view show
where to reconnect. The Interface view records the Layers socket and its
dependency on a model connection.

Removing the model connection keeps authored guidance values and any existing
Layers wire. A connected Layers socket stays visible. Undoing the removal or
reconnecting the same supported model restores the authored settings. The
editor applies the same presentation rules to older saved workflows and
uses the current registry to check which model identities the Guider accepts.

## Opening and inspecting a workflow

Fresh tasks, templates and examples wait for each stage’s controls to load, then measure the open sections and sockets before arranging the graph. A status message announces preparation, and the canvas accepts keyboard and pointer input when its stages are visible. If a stage’s controls cannot load, its workflow remains available. Choose **Reload workspace to retry** in the affected stage to recover its controls. This includes nodes supplied by a Python extension. Long forms start with up to 960 pixels of controls. Right-click the stage and choose **Fit height to controls** to expand a stage further. Saved workflows reopen at their authored sizes and positions.

**Enabled** opens the settings for a guidance operation. Switching it off preserves your settings for the next time you enable it. A modular model loader shows **Offload Mode** when automatic offload is enabled, supplied by a wire, or required by the selected model’s adapter settings. Canvas and inspector controls edit the same stored values.

New task starters fit the visible graph after its stages are measured. Use **Fit workflow in view** to see the whole graph, or select stages and use **Focus selected stages**. These actions move the canvas view and preserve your stage positions.

An ordinary stage displays its working ports and wired outputs. **Show implementation ports** reveals available diagnostics, route state and guidance-layer settings. Connecting one keeps its socket visible when the other implementation ports are hidden. **Choose model** on Model Setup opens supported models for the current task. **Change model / task** in the same dialog previews compatible substitutions and the affected wires. Device selectors use the reported accelerator name alongside the exact runtime device ID when available.

**Node help** describes the current stage and its exposed inputs and outputs. For a saved stage, port descriptions follow its bound operations and current wiring. For custom nodes, add a description to the node and each declared port. Model component sockets and wires share a role color. Read their labels or hover over a socket to see its role when two components use the same underlying wire type.

When Studio opens a saved stock workflow, its cards show the controls in the order declared for the operation. For example, a video prompt comes before callback settings. Model authors can supply the choices and captions for a field, including supported audio sample rates. Turning off **Sample** hides temperature, Top P and Top K for text generation. Turning it back on restores the stored values. A connected control remains visible. For an older image workflow, the selected model can add a secondary guidance setting. Its override opens the numeric control and uses the registered editor, including after the workflow is reopened.

On an empty canvas, opening Templates gives that dialog keyboard and pointer focus. Escape returns to the workflow chooser with its previous selections.

When creating a reusable Block, review the suggested inputs, outputs and editable settings under **Customize Block interface**. Existing external wires keep their ports. Other available ports or settings can be enabled before saving. In **Add custom node**, **Choose Python file** selects a file on your browser computer. **Add node** sends the selected file to the backend and enables it. Local paths entered under **Advanced options** refer to the backend machine.

## Connecting a media stage

A new Export, Preview, Upscale, or Control Map card can start with **From connected media**. Connect a typed output to choose an appropriate operation. An ambiguous output opens a choice. Replacing the input of an existing ordinary stage with another medium requires confirmation. Cancel keeps the old connection. Choose the upscaling model or edge algorithm on the resolved card. To use a different soundtrack, select **Export Video with Audio** and connect both inputs.

Choose **Detect local media** in Media Input for a local image, recording, or clip. A clip with sound starts in video mode. **Use the audio track** exposes its soundtrack. **Original clip** preserves timing and embedded sound, while **Video frames** supplies decoded pictures for processing. A Video Preview can play the original or create a temporary playback file from frames.

The source card places **Edit image and guides**, **Edit clip** or **Edit audio** beside **Source options**, directly below the file selector and above the preview. Use **Fit workflow in view** if the card extends outside the canvas. Pick a tool beside the preview. The same tools appear when a saved template opens and when a source is added to a new workflow. With a narrow editor, use **Guidance tool** above the preview.

For a mask, open **Select a region → Magic Select** and click inside the subject. Click again to add another area, use **Subtract** to remove a spill or **Replace** to start over. Shift-click adds and Alt-click subtracts. With the picture focused, move the cursor with the arrow keys and press Enter to select. Hold Shift to move ten pixels at a time.

Increase **Colour tolerance** to include more shades of the last area you clicked. Increase **Edge sensitivity** if the selection crosses an outline. To include disconnected patches of one colour, choose **Colour** and turn on **Include disconnected areas**. Use **Brush** for details. **Reset region** clears just that region, including an imported mask. **Undo** brings it back.

The tint follows the current region. **Inspect exact mask** previews the combined result after protection. Connect **Edit mask** to a compatible mask input. A model expecting a Canny guide uses **Create an outline** instead. **Apply to source** keeps selections editable after reopening the workflow.

### Pick a subject by point or name

1. In **Media Input → Edit image and guides → Select a region**, use **Magic Select** for colour and edges. Choose **Smart Object** to follow a subject across changing colours. This uses local CPU inference. **Download required models** requests the missing files through MoDiff. Refresh after the download completes.
2. Mark inside the subject, then use **Exclude point** on anything picked up by mistake. Or enter a short description in **Find by name**. Lower **Minimum confidence** to admit weaker candidates. Only the strongest matching box is used. You can combine a description with points.
3. Choose **Find object**. Check the outline before **Use selection**. **Discard** keeps your earlier pixels. **Add** combines picks, **Subtract** removes pixels and **Replace** starts over. Use a brush for fine details. Apply to save, or open a new edit workflow directly.
4. Open **Edit with a model**. **Automatic** prefers inpainting on a compatible checkpoint. Other single-image editors can change the entire image internally. MoDiff fits the result to the source dimensions and composites it over the original through **Edit mask**. Black pixels keep the source. Feathered edges blend the two images. The model may still miss the subject or produce visible seams.
5. Choose **Protect selection** to edit the surroundings, **Remove object** for an editable inpainting prompt or **Use as guidance** to allow changes outside the mask. Guidance requires a compatible input. A restoration mask keeps edited pixels during restoration, without limiting sampling. Check the new tab before pressing **Run**. Opening a workflow never starts generation.

**Region prompts** builds up to eight passes, one per nonempty edit instruction in list order. Each has its own model settings and mask snapshot. The previous composite feeds the next pass. Later passes win on overlaps. Protected areas are subtracted from each mask. Region strength applies to the separate guidance export. To change the saved region shapes together, reopen the original source and prepare the workflow again. A missing negative prompt input or extra required source calls for a different editor or manual wiring.

For video, open **Edit clip → Track a region → Mark an object to track**. Pause on a clear frame and choose **Correction shape → Magic Select** or **Smart Object**. Click, check the outline and accept it. Only the largest outer contour becomes an anchor. Check **Follow motion**, direction and **Preview edit**. Correct drifting edges or mark an absence at a cut. A typed name finds the subject on one frame. Tracking uses OpenCV and can lose a subject behind an obstruction. Connect the mask clip to a compatible video workflow.

| Source | Example                                                                                                                                                                                                                                                                                        |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Image  | Open **Create an outline**, drag the comparison divider and use **Apply to** to select the receiving Canny input. The source keeps the original photo. To start a blank canvas, open **Source options → Draw sketch**. In a batch, choose which image to replace or add the sketch at the end. |
| Video  | Mark frames and their timestamps for a reference-guided shot, or position joints and a face crop for a performance guide. Camera movement, subject paths and driving-speech timing can also be saved as a shot plan.                                                                           |
| Audio  | Drag on the waveform to select a passage. Isolate a stereo part, tap cues, place a recorded sound against a picture, or detect notes in a clean hum and correct them by ear.                                                                                                                   |

**Keep on this source** saves a revision without changing a wire. When a compatible connected input exists, the destination menu names it. **Cancel** discards the draft. A single Undo restores a wire replaced by Apply. See the [source editing reference](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/docs/source-media-editing.md) for the available outputs and their compatible model inputs.

Secondary guidance in video, the Storyboard shot-seed override, and the attention LoRA scale each have an enabling switch. Turning it off hides the unused editor and preserves its saved value. A connected value or switch stays visible. **Duration (seconds)** on Compose Video and Export Video with Audio is the length of the output clip.

A video Guidance card whose only operations configure guidance uses the same Enabled switch, settings and Help as image guidance. Turning guidance off keeps its saved values. A separately wired sampler and decoder use their operation names on video graphs.

### Fixed-size image checkpoints

Saving, exporting and reopening a workflow read the native sample dimensions
from its connected, pinned loader and image sampler. DDPM and DDIM CIFAR-10
use 32 × 32, Consistency ImageNet uses 64 × 64, and the Janus-Pro 1B image
operation uses 384 × 384. Janus text and caption operations have no generated
image size. A reopened source document retains its individual node devices.
The downloaded image and any downstream resize can have different dimensions.
