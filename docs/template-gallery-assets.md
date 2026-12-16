# Template Gallery asset storage

MoDiff stores its public Gallery payload in a public Hugging Face Dataset,
while Git contains only code, metadata, and SHA-256 identities. Runtime URLs
are pinned to one immutable Dataset commit. Public users do not need a Hugging
Face token.

On an offline install, set `HF_HUB_OFFLINE=1` and point `HF_HUB_CACHE` to the
cache containing the pinned Dataset snapshot. Gallery setup verifies its rights
records and every listed asset before copying files, including for snapshots
transferred from another machine without a cached Hub tree listing.

The browser groups recipes by task and lists **Advanced & planning** last. This group contains recipes that explicitly declare a custom experimental creator, plus planning-only drafts. Recipes with private previews retain their task categories. Declared creator recipes also appear in their relevant task categories. Model and operation filters follow the recipes in the current results, including independently named checkpoints that use the same execution pipeline.

**Recommended** combines curated examples across media with each task category’s featured recipes. **Getting started** includes every recipe marked Starter. **Low VRAM** collects recipes explicitly classified or tagged for low-memory use. These collections overlap with task categories so an image workflow can appear under both Image and Getting started. Use **Ready on this machine** to filter by the current setup.

Sorting by recommendation gives one matching recipe a larger card with its own approved Gallery output. Recommended, All templates and Image open with **Larch on the Glacial Pond**. Opening that card creates the Lumina Image 2.0 landscape workflow. The separate FLUX 3 pine-lake landscape is available under **Ceramic Radio → Model showcase**, together with its prompt-upsampling recipe. Opening the Ceramic Radio workflow uses the radio recipe shown on its card. Template authors can nominate category leads in `src/studio/templateBrowser.ts`. When a filter excludes the first choice, the browser selects another matching reviewed output.

Choose **Details** to inspect a recipe and **Open workflow** to create its graph. In a before-and-after preview, move the divider or focus it and use the arrow keys. The Featured and usage labels sit below the comparison. Returning from Details restores focus to the selected card. Starting a new search or changing a filter displays its matching recipes immediately.

The browser shows a loading message while it checks the Gallery index. A failed lookup retries once. If the retry also fails, reopening Templates checks again. The private-preview placeholder appears only after the index loads successfully and contains no approved output for the recipe.

Approved supplementary showcases are listed in `src/studio/templateShowcases.json`.
Their exact media and redacted recipe/review records use this same immutable
Dataset, asset inventory, per-file rights ledger and publication verifier. Each
entry binds both file hashes. Template cards use the current recipe’s approved preview, with a
placeholder when the manifest has no matching result. In a template’s detail
view, **Model showcase** opens the supplementary media and links its own consumed
prompt, ordered inputs, model pins, settings and accepted limitations.
The `templateExports` list connects the reviewed Winter Delivery, Final Mise en Place and editable Subway Musician exports to the exact template settings and bundled inputs. Each has an MP4, a poster and a redacted record of the graph hash and limitations. Changing the recipe invalidates this display match. These entries preserve the existing execution receipts. The earlier Subway sound edit remains available as a separate showcase.
Templates without a public example explain the difference between a private example, user-supplied material and a temporary download error.

The MiniMax green-centre perfume showcase is an ordered-reference material edit;
its blue-centre text-to-image source is separately registered.

Workflow video showcases use the same pinned Dataset and file-by-file rights
checks. Look for them under **Workflows → Example workflows**. Monday Morning
in New York uses the LTX-2.5 Full image-to-video with audio route for its crossing.
The card plays the approved two-shot edit and links its recipe and review record.

[Hugging Face's current storage policy](https://huggingface.co/docs/hub/en/storage-limits)
describes storage for a free user or organization's public repositories as
**best effort**, and asks that public uploads provide real community value. The
[versioned asset inventory](../config/template-assets.v1.json) records the exact
file count, total size and per-file hashes for the complete Gallery. The runtime
source descriptor separately selects the approved available subset. This release
uses a public Dataset; that is not a contractual free hosting guarantee. Monitor
the current Hub policy and keep the byte manifest portable enough to migrate to
another public Dataset namespace if needed.

The checked-in source configuration is
`src/studio/templateAssetSource.json`. The current release selects a public
Hugging Face Dataset by immutable revision and explicitly lists withheld assets.
`mode: "local"` remains available for a complete verified local copy. Never replace
the reviewed source with a guessed namespace or a moving `main` revision.

## Deterministic inventory and current-source reports

The inventory uses repository-owned MIME mappings for supported Gallery formats,
including the existing `audio/x-wav` spelling, rather than the host's registry.
Unknown extensions remain `application/octet-stream`. PNG/WebP dimensions come
from their checked headers even when the operating system has no MIME entry;
an invalid known image is an error, not an opaque-file fallback. Byte hashes,
sizes, purposes and complete-set checks remain strict.

This does not rewrite an older approved manifest. If identical image bytes have
older generic MIME metadata or omitted dimensions, preserve that original set
and prepare a separate metadata proposal for review. Running `inventory --write`
changes the asset-set identity; it is not a way to dismiss a mismatch without
reviewing dependent rights/source records and the immutable Dataset update.

The release-candidate report runs the existing `release-contract.mjs --check`
before claiming `releaseContractCurrent`. A stale contract, verifier failure,
timeout or inability to start the check makes that gate false and adds
`release-contract-not-current`. The bounded check never regenerates the contract,
installs packages or fills missing qualification evidence. Its private diagnostics
are not copied into the public report. `--check` still verifies the report itself,
and `--require-ready` still enforces every other release gate.

## One-time public Dataset setup

Before publishing or refreshing examples, preserve each run's original consumed
recipe, graph, task receipts, model/input identities and source/runtime provenance.
Historical examples keep their original recipe authority when templates change.
Updating a template hash alone does not establish equivalent execution.

The template browser labels retained approved media **Previous recipe example**
when the earlier creator lock matches without the new execution selection.
It also recognizes an added explicit Hub artifact revision only when the
published record's model revision and model commit both already contain that
exact immutable repository/revision pair. The previous lock must still match
all other settings, weight hashes, input bindings and review requirements.
This read-only display lookup never rewrites the current template or published
record, and never satisfies current-graph exactness or the release Gallery gate.

### Explicit historical recipe records and curated showcases

`config/template-recipe-history.v1.json` retains exact creator declarations for
approved examples whose authoring stages have changed. Each record binds the
current declaration to the original template lock, graph, full model set, inputs,
media, provenance and review hashes. Older selection metadata comes from the
preserved source declaration; it is not inferred from a similar pipeline name.
Run `npm run gallery:recipes:verify` against the materialized pinned Gallery.
The verifier rejects changed prompts, controls, model sets, inputs or sidecars.
It never edits an original receipt or grants current-graph execution proof.
When accepted current-recipe replacements supersede every active historical
example, this ledger may contain zero records. Preserve prior declarations and
sidecars in the immutable Dataset history; an empty active ledger grants no proof.

Run `npm run gallery:verify -- --reviewed-history` to verify the complete
Gallery using any exact historical recipe records. The report separates
verified current examples, available historical examples, and historical
records whose media are withheld. Rights, media, provenance and review checks
still apply. The default `npm run gallery:verify` continues to check the
current recipes only.

The detail view links these outputs under **Previous recipe example**.
Repository-relative weight filenames can resolve to their exact recorded Hub
repository, but only the added revision field may be omitted from an older lock;
weight hashes, filenames and every other setting remain binding.

`config/release-showcase-scope.v1.json` names a curated preview selection and every
excluded template with a reason. `npm run release:showcases:verify` checks that
selection with the ordinary Gallery media, provenance, review, storage and rights
checks. Historical entries additionally require their explicit recipe records.
It reports current and historical examples separately and never counts excluded
items as completed. The full storage subset is still hash-verified.

The release contract keeps the original quality decision separate from
`reviewedExampleReleaseApproved`. Current release approval requires the exact
current-recipe manifest entry and available media, previews and review records.
A prior approval remains recorded when its recipe changes or the source
descriptor withholds an asset for rights review, but cannot satisfy this gate.
Unknown approval-status spellings also remain blocked.

This is a showcase gate, not overall release approval. Ordinary Gallery coverage,
canonical-workflow, resource and hardware qualification gates remain strict and
must be reported separately. Curation neither hides execution failures nor sets
a time limit on users' workflows. The default complete Gallery verifier is
unchanged; only an explicit maintainer selection scopes its example checks.

### Reproducing reviewed input bindings

`npm run gallery:runtime-inputs:check` recognizes both historical snake-case input
roles and the native camel-case roles, including ordered `referenceImages[n]`
inputs. It preserves original provenance and verifies exact input bytes. A
comparison image produced by the connected denoiser/decoder/upscaler chain is
not a root workflow input. Missing or disconnected ancestry remains an error.

For an outpaint recipe that builds the expanded canvas and boundary mask in
the graph, pass the original source via `--reference-image`. Recipes with a
workflow-start mask binding also require `--mask-image`; the capture runner
reads this distinction from the selected template.

Control edits use separate `--reference-image` and `--control-image` files.
For control inpainting, supply `--mask-image` too. Each gets its own input and
content hash in the run record.

The generator can reuse hash-verified installed runtime input files. It stages
all originals before replacing that cache, including inputs referenced by a
retained recipe declaration. Explicitly authored appended templates are checked
without changing their bindings or assigning them base-template packed indexes.
Reviewed binding identifiers and labels belong in
`scripts/template-default-input-overrides.json`; they do not authorize different
source bytes. Changed generated binding metadata follows the same immutable
Dataset update procedure as other asset metadata.

The maintainer-only `gallery:repair-evidence` command repairs one retained example
from its original evidence. It requires the original per-run provenance and
matching creator settings, admission locks, consumed form, canonical graph,
completed task/node receipts and pinned inputs. Indexed reference roles preserve
input order. It refuses missing authority or changed recipes before modifying
sidecars, preserves source/runtime/model identities, capture time and the original
ordered output byte identities, and retains content-addressed before-copies with
rollback if paired writes fail. Persistent storage failure or process termination
can require recovery from those originals; this is not a crash-atomic transaction. Its media
discovery excludes sidecars and preserves output collection order. Use it on
private retained evidence; public asset updates still follow the publication
procedure below. Missing current execution or quality proof requires recovery
and review of matching receipts or a genuinely accepted new run.

For historical reconciliation, preserve the original manifest, provenance and
quality-review bytes before assembling a candidate. Keep current recipe
comparison separate from the retained creator and any recorded derivative.
Media with a previous-recipe match remains historical even when its bytes and
review are valid. A missing complete model-set record cannot be reconstructed
from a singular model field or a graph naming one loader.

Public provenance intentionally redacts source/runtime details. Its maintained
public verification uses the pinned original attestations; a private validator
requiring unredacted source inventories is not interchangeable with that check.
Do not interpret expected redaction diagnostics as authority to fill missing
fields, relax current proof requirements or rewrite approved sidecars.

A later private run can supply a current-recipe replacement candidate when an
original pre-run declaration matches today's locked settings and execution
selection, and the original task, consumed controls, graph, model, source and
media independently corroborate it. Keep any absent output template identity
absent. Preserve the run's source, capture time and original public/private
status; do not retrospectively label it a public-default execution.

Prepare its proposed entry, public-format provenance and exact media outside the
active Gallery. A single reviewed run is not an exact duplicate proof. Carry
private human acceptance separately from the template rubric, per-file rights
and publication decision. An unfinished review must continue to fail the normal
publication checks. An isolated local verification fixture is not authority to
change the real Dataset source or weaken its complete-set checks.

In particular, matching prompts, seed and media do not make Expert execution
prove a currently selected Auto recipe. Required-input paths are real input
bindings rather than blank template defaults; retain their original content
identity and establish current bundled-input authority separately. Missing
consumed fields cannot be filled from submitted intent or listening approval.
The [paired recovery checkpoint](https://github.com/sdevil7th/MoDiff/blob/fix-ui-ux-issues/plans/release-20261028/gallery-evidence-recovery.md)
records the recovered current-recipe replacements and their remaining proof
boundaries. Original Expert observations retain their recorded policy; later
Auto observations remain separate evidence. Register an accepted retained output
only after its formal quality review and exact-file redistribution approval.

### Registering an accepted retained output

Bind the original media bytes and creator settings to the actual completed task,
graph, consumed controls, immutable model set and source/runtime evidence. Carry
the existing visual or listening verdict separately; never fill missing execution
fields from that verdict or relabel a single reviewed run as duplicate exactness.

Complete the existing template-quality rubric and record the reviewer and review
time. A proposed score is not a score previously supplied by the reviewer. Obtain
explicit approval of the proposed record and the per-file rights terms before
publishing new or changed bytes. Preserve earlier Gallery entries, media,
provenance and reviews outside the active set and retain the prior immutable
Dataset revision for rollback.

A maintainer can explicitly accept an example with its disclosed visual
limitations. Retain the original scores in that case. Record
`maintainerAcceptance` with schema version 1, decision
`accepted_with_disclosed_limitations`, the same reviewer and acceptance time as
the review, the maintainer's statement, and `acceptedReviewHash`. Compute that
hash using `canonicalJsonHash` over the complete review before adding
`maintainerAcceptance`. This binds acceptance to the exact media and execution
bindings, scores, findings and limitations. Ordinary reviews require scores of
at least four. An explicitly accepted review permits scores from one to five
while retaining the technical, objective, hard-failure and modality checks.
Publication still requires the exact-file rights record.

For video, `acceptedFindings` can list the specific qualitative diagnostics the
maintainer accepted, such as disclosed subject morphing or temporal artifacts.
The verifier accepts only its enumerated visual findings. Full playback,
card-size inspection, source comparison, duration, frame counts and execution
evidence still require their own records. Keep the actual findings in the review.

MiniMax Music 3 resource comparisons use the registered Chamber Pop graph and
check all five completed stages. The model loader records which components
actually have group hooks and which are resident. The language model and RVQ
decoder use leaf hooks, the transformer and condition encoder use block hooks,
and the vocoder stays on the GPU. The cloud worker must identify the exact
checkpoint files and report those placements. The semantic generator treats
the duration setting as an upper bound and can finish the song earlier.
Each private measurement keeps the decoded duration, sample rate and waveform
checks alongside the peak memory and elapsed time for that run.

Fresh image-conditioned LTX evidence uses the existing native video reader.
It binds the ordered `Image.Load` byte hashes, reference wires and consumed
conditioning strength, alongside generator and upscaler ownership. Fresh modular
control evidence uses `observed-workflow-auto-control-resource-v1`. That reader
binds the base and auxiliary model, exact source-image bytes, native loading
controls and both Guider and denoiser guidance values. It preserves the original
null task and explicitly records that the control-scale argument was not captured.
The saved loading request and the current Auto default may differ while the
original graph and native applied policy retain their exact values.

Verify the replacement entries with the normal Gallery verifier, then refresh
the complete byte inventory and SHA-bound rights ledger. Unchanged approved bytes
keep their original rights reviews; changed metadata and media require their own
approved records. Publish the approved subset when holds remain, anonymously
verify the exact returned commit, and update the complete inventory and pinned
source descriptor together. Do not clear unrelated rights or model holds.

After the source update, rerun Gallery verification and coverage and compare the
remaining errors with the preserved report. Report repaired entries separately
from overall release eligibility. Build/package and test the changed source before
claiming that a running application serves the new registration.

The release-contract generator also inspects the bundled backend node sources.
It ignores removed module directories only when they are empty or contain solely
the residual `__pycache__` directory. Other missing initializers, Python sources
or unresolved registry declarations remain errors; cached bytecode is never
imported to reconstruct a missing module.

Hardware registration uses the run's measured execution device and backend,
not the first accelerator listed by its host. CPU execution cannot qualify a
CUDA, ROCm, XPU or MPS profile. GPU evidence must identify the actual device
index in captured physical device metadata, with a matching backend. Missing
or contradictory measurements remain blocked; old receipts are not rewritten
to supply them. A conditional/preview profile still records an observation,
not supported-profile qualification. Runtime installation tiers and CI checks
alone do not establish physical model qualification.

Resource qualification reads the locked baseline through its release receipt.
A `/template-gallery/` reference resolves only inside the client or bundled
Gallery cache; it names a reviewed provenance bundle whose original `run` is
retained. A direct retained v2 file remains supported. Both readers verify the
receipt's original content hash and exact template, task, graph, model, runtime,
candidate, output, duration and peak-memory fields. Files are bounded and cannot
escape their managed root or traverse symbolic links. A corrupt preferred cache
is an error, not a reason to select a different copy or a newer run.
Gallery hashes use the existing provenance canonicalization, including its
case-sensitive key ordering; they are not interchangeable with workflow-graph
hashes. When current retained and Gallery receipts share a completion time,
the explicitly current canonical association takes precedence. A newer matching
receipt still wins, and stale receipts remain excluded. Original private run
fields are never filled from a redacted projection or today's checkout.

This permits reuse of complete original resource evidence without inference.

For a reviewed retained Gallery recipe, `node scripts/resource-qualification-campaign.mjs --dry-run --inspect-retained`
reopens the original native task and verifies the reviewed template, settings, graph, fixed seeds, and installed
checkpoint fingerprint. This comparison currently supports a single generic image, audio or video pipeline with
an explicit offload owner and unchanged precision. The original source image must feed the declared
image-edit or video-generation input directly. The reader checks the bytes actually loaded and the
new sampler's execution record. The SDXL InstructPix2Pix and Stable Video Diffusion comparisons also
bind the effective offload mode from the connected runtime settings, sampled output type and task.
A repeated image must retain its original decoded dimensions and pass the image quality checks.
An alternate app filename
requires the same input role, size and SHA-256 at that same connection. A pending row means the original workload is
available for comparison. It earns no qualification until a separate full resource run passes.

Use `--preflight-retained-resource` with the Gallery runner's `--record-resource-qualification` and exact
resource options to check the machine's installed snapshot and the graph Studio would submit.
The browser intercepts that graph before it reaches the backend. The check preserves every executable connection,
generation setting and deterministic policy, and only permits the pipeline and its resource recipe to change
their offload controls. Successful preflights count under `verified`. A skipped result gives the mismatch
and a failing exit code. Neither produces a new output or a resource receipt.

When Studio's current executable graph differs, capture one full private reference with the ordinary template
runner's `--record-qualification`. Pass its registered `proofSha256` to the subsequent resource run with
`--resource-reference-sha256`. Both registration and report replay verify the exact reference bytes, current
catalog and settings locks, workflow identity, immutable model, complete output and live proof. The reference
and subsequent measurement must have distinct task IDs. Neither step publishes or replaces approved media.

The runner also inspects the actual outgoing graph before submitting a registered-reference comparison.
It checks the ordered stages, connections and input content against the same workload rule used at registration.
If Studio changes which independent branch executes first, the runner stops before inference. That order can
change peak memory even when both branches lead to the same final image. A file can move between machines
when its content, role and connection still match the reference.

For an image ControlNet or T2I Adapter recipe, the registered run contains both checkpoints.
The verifier checks their immutable revisions against the shipped workflow, its model requirements,
the executed loader and the model set. It also follows the generator's control connection back to the
original guide file, including a Canny preprocessing step when present. An extra checkpoint or a
different guide cannot qualify through this comparison.

For a private video placement comparison, the pinned CogVideoX-2b and Latte-1 examples can retain their
original delivery sizes. The verifier checks the reviewed video's decoded receipt and requires the exact
width, height, frame count, frame rate, duration and audio arrangement on the new output. Ordinary quality
checks, including blank output and isolated flashes, also apply.

A CPU/float32 recipe can supply the workload for a separate private GPU image benchmark when its graph uses
one Diffusers image pipeline, one sampler, one preview and explicit resource and precision settings. Capture
the resident GPU reference using the ordinary Gallery runner with
`--private-image-benchmark-source cpu-proof.json --private-image-benchmark-role reference --private-image-benchmark-device cuda:0 --dtype float16 --offload-mode none --resource-mode expert --quantization-mode none`.
Use `--template` for the source recipe. Repeat with `--private-image-benchmark-role comparison` and each
declared placement under test. The runner checks the graph before submitting. A different machine must
preserve the executing backend and its node contract and, when the cache timestamps differ, supply the
reviewed complete checkpoint file inventory. CPU process memory cannot establish a GPU memory measurement.

To register privately, place the source, resident reference and comparison proofs and images in one
directory. Make a `modiff.private-image-resource-package.v1` JSON record with `format`, `source`,
`reference` and `comparisons` (an array). Each entry has `proof` and `image` file references containing
`path` relative to the package, `bytes` and lowercase SHA-256 in `sha256`.
`node scripts/register-private-image-resource-benchmark.mjs path/to/package.json` validates the native
measurements, decodes all the images and stores the files in the local qualification area. Subsequent
packages can add comparisons to the same reference. The resource report counts each measured family
configuration. Gallery approvals and the original CPU recipe retain their own records.

Private CogVideoX 2B repeats can keep the reviewed 720 × 480, 25-frame, 8 fps output. The comparator
checks that exact pinned checkpoint and original timing, decoded frames, motion, contrast and audio.
The Gallery media policy still applies to new previews. When a browser preview points to the same
completed video export, the runner fetches the retained MP4 from the backend and checks its byte hash
before decoding it.

If Studio misses the update for a final Image Preview, the runner can recover the
worker's saved WebP and observed execution settings. The completed task, session,
run, canvas, form and executable graph must all identify the same single preview.
The runner checks the retained file's byte hash before using it for qualification.

For a retained checkpoint copied or downloaded to a different filesystem, the reported model-set hash can
change because it includes the cache modification time. The reviewed selections in
`config/retained-resource-hub-selections.v1.json` bind the original app's selected filenames and immutable
revision to the publisher's file hashes. Capture every current file as `{name, size, sha256}` in a JSON
object with `repoId`, `revision` and `files`. Pass that file with `--resource-snapshot-inventory`.
Both installations must report complete, healthy snapshots of the same class set and size. Every current
file must match the reviewed selection. The original task supplies its observed revision, selected files,
size and install status. Only the current installation has this independent per-file hash audit.

When the original run records a digest over every named file and its content, recompute that full
digest on the new installation. The Hub can store identical files at different paths as one blob.
Its reported size must equal either the sum of the named files or the sum of the distinct verified
blobs. Every named file still contributes to the original digest.

The native OmniGen image comparison supports a resident run on CUDA. Bind its
measured backend to the Windows worker source, then verify the original prompt,
seed, step count, immutable files and decoded output. A cancelled CPU-offload
attempt supplies diagnostics only.

For a native Expert video benchmark, retain the original graph submission and acknowledgment,
completed task, events, resolved inputs, private MP4, installed model observation and file inventory.
Keep the worker's independent health responses from before and after the run. Both must identify
the same process-start source inventory as the task. The reader verifies that the loader, generator
and exporter executed, checks the measured GPU allocation, then decodes the exact saved MP4.
Its dimensions, frame count, rate, duration and audio format must match the reviewed original. The
same image, motion and sound quality checks apply to the repeat. An original clip shorter than the
current Gallery minimum can qualify its exact private comparison. Publication rules still apply
to any new Gallery submission. Expert runs with no Auto candidate qualify only their declared
family, precision, placement and quantization combination.

The retained VACE benchmark can also include the registered RealESRGAN x2 upscaler.
Verify its separate complete installation and single pinned weight against the original
file size, SHA-256 and revision. The generator must feed the upscaler and its output
must feed the video exporter. Record both installed models in the result. The measured
peak and elapsed time cover that complete workflow.

For the Wan character-animation comparison, use the registered opening image, face
video and pose video. Keep each uploaded file, upload response and original SHA-256.
Enable MoDiff's existing `MODIFF_CAPTURE_BUILTIN_MEDIA=1` qualification setting
before starting the worker to capture the exact pixels. Its loader receipts identify
the source bytes and decoded images or video frames. Each sampler input must match
the corresponding loader's pixels, including frame order. Swapping face and pose,
adding an unverified destination or omitting a file prevents qualification.

For a retained video-to-video reference, the original upload and saved source must agree on file
size and SHA-256. The reader follows the source through normalization to the generator on one
ordered execution path. Moving that file to a different machine preserves its identity only while
the role, bytes, wiring and remaining workload agree. A changed graph needs a fresh reference.

The Wan TI2V and ACE-Step soundtrack comparison varies placement on the video loader and its
own execution recipe. Both models must match the original pinned file inventories. The audio
loader stays on model CPU offload. The reader follows each generator to the same video export,
including audio duration fitting, and checks fresh execution and the audio sampler's effective
controls. The encoded file must decode with the original video timing and audio format. GPU peak
and elapsed time describe the complete two-model workflow.

For Qwen Image ControlNet, the image loader supplies the guide to the generation stage.
The retained graph binds the Qwen base and the separate InstantX ControlNet to their
own pinned revisions. The resource check verifies both sets of installed files, the
guide pixels, the effective control strength, the guidance interval and true CFG.

Private Windows audio comparisons validate the active step and guidance settings at the sampler, the
completed task, measured GPU peak, and the decoded WAV’s channels, sample rate and duration against
the original run. The reader distinguishes resident and sequential placement. AudioLDM2 uses float16.
LongCat AudioDiT and Stable Audio use bfloat16.

The six short AnimateDiff and AnimateLCM benchmarks each bind the SD 1.5 base, the motion adapter,
and, on the two guided routes, the ControlNet. The retained workload follows the source video through
normalization and the guide through edge extraction. The repeat verifies the uploaded bytes, the
file actually opened by the video loader, the executed processing nodes, and the sampler’s task.
A reviewed 512×512 clip with 8–16 frames is compared at its native dimensions. If the repeat matches
both the encoded MP4 and the decoded-frame hash of the reviewed original, the private resource receipt
can carry its inherited full-frame flash warning. The Gallery checks still report that warning on any
new publication. The resource receipt requires a separate successful sampling task and measured peak.

Reading a public baseline does not restore source attestation removed by
redaction: the candidate run still needs the full provenance validator, unchanged
workload, declared resource recipe and native measurements. Family qualification
does not grant the separate exact-route two-proof lane, hardware qualification,
Auto admission, visual approval or publication authority.

The Gallery recorder requests the completed task detail once because session
entries can include the graph while omitting the worker's resource decision.
It checks the task and attempt identity before using that detail. An archived
full detail can be replayed against the original output and execution events.
If a compact Studio media record omitted the submitted graph, the recorder can
recover it from that run's server-side media record. The task, attempt, media
hashes, output identity, saved form, canvas and observed inputs must agree.
When a projected video stage omits its export role, the recorder can recover
the completed task's final `Video.Export`. It requires one output bound to the
same task, attempt, template, session, workflow tab and input hash. The output
and its single media entry must identify the same managed MP4.

One file-backed comparison is available for native text-to-image component
loading. Its reviewed anchors are in `scripts/resource-component-anchors.json`.
To add an anchor, compare both complete, independently hashed local inventories
with the immutable upstream tree. Verify each LFS size and SHA-256 against its
pointer. For an ordinary Git blob, verify its Git object ID before computing
its SHA-256. Record the original baseline model-set hash and the SHA-256 of the
name-sorted JSON array of `[relativePath, size, sha256]` rows for that baseline.
This binds the original subset even if a candidate supplies two altered lists.
The current comparison checks the native five-action graph and its loader on
both machines. It permits differences confined to root illustrations and a
standalone root safetensors file because this loader selects only named
component subfolders from `model_index.json`. Source or component overrides,
alternate indexes and additional model inputs require independent review.

Some older single-model acquisitions fingerprinted the SHA-256 of each file.
For those baselines, a maintainer can hash every file in the installed snapshot
used by the candidate and attach its name-sorted inventory to the task as
`resourceArtifactSnapshot`. The reader verifies the pinned revision, byte totals,
candidate task and model set, and reconstructs the original full-inventory digest.
This comparison requires every original file, including non-weight files.

For a family resource comparison, a single reference image, source video or
control video may move between machines. The reader checks the full input
digests and sizes, the native Load node's literal filename and the typed wires
carrying that media through its encoder to the sampler. The rest of the
workload must agree on both sides. Each receipt keeps its original path and
workload hash. Exact Auto route bindings still require their original workload.

For a masked edit, the source and mask may move. Each file must match its
original bytes and feed its designated input on the same image encoder.
A modular sampler consumes that encoder's image latents and mask-bearing
route state. The generic Diffusers sampler consumes its encoded inputs and
shares the same loaded pipeline. Both files and their consumers must occur
on the executed path. Swapping the files or detaching either wire fails the
comparison.

For the retained DDIM, DDPM, Consistency and PixArt Sigma PAG image templates,
the family report can also replay the original canonical execution evidence.
It joins the reviewed template settings and decoded image to the pinned task
descriptor and checks its executed Expert settings and terminal GPU memory and
time measurements. The manual candidate ID is derived from those controls.
This contributes one matching family configuration per observation. The
independent exact-route and physical-platform qualifications keep their own
evidence requirements.

For image and video upscaling, the family report can check a separate repetition
against the reviewed graph, original input and exact approved output bytes.
The managed-weight digest and per-frame device and precision observations come
from the new task. Its elapsed time and GPU peak stay attached to that task.
The private observation index is `upscaler-resource-observations.v1.json` in
the release evidence directory.

The retained Whisper Tiny and Wav2Vec2 speech-to-text runs record the dtype and
device at the executed loader, GPU peak and elapsed time. Their resident,
unquantized family recipes also depend on the reviewed process-source hashes.
Both loaders pass the explicit dtype to Transformers and move the whole model
to the recognizer device. The pinned Hub configurations for
`openai/whisper-tiny@169d4a4341b33bc18d8881c4b69c2e104e1cc0af` and
`facebook/wav2vec2-base-960h@22aad52d435eb6dbaf354bdad9b0da84ce7d6156`
have no quantization configuration. The report identifies this source-backed
evidence separately and preserves the original null Auto candidate ID. It
replays the private WAV and transcript evidence locally.

For Marigold depth estimation, the report reopens the original input-bound
graph and checks the loader's effective precision and placement alongside the
decoded depth output. For SmolLM2 text generation, the historical loader moved
the whole model to the device and recorded its precision and quantizer in the
structured text result. Both paths verify the original graph, backend node
definitions, output, elapsed time and GPU peak against the reviewed recipe.

The historical AudioLDM2 and CogVideoX loaders recorded placement timings
without individual loader-field observations. For these three audio and video
recipes, replay checks source files from both ends of the run against the
reviewed Git revision. It also follows the loaded pipeline through the sampler
to the exported media, including the source clip for video-to-video. The
AudioLDM2 sampler recorded 200 effective steps. Its generic steps field showed
8, so use the recorded sampler value when comparing workloads.

For saved runs that combine multiple inputs or models, the family report also
checks each conditioning or motion adapter and its immutable revision, the
connected sampler and the approved export. This distinguishes Canny and Depth
even where Diffusers shares an execution class. For joint audio/video, animated
video and Wan first/last-frame examples, the report binds the original source
inventory to the executed loader. Some revisions recorded a single loading
interval. Those require proof the owner was loaded afresh and that its selected
placement hook had to succeed before the sampler could run. The report keeps
the original duration and GPU peak. Layered-image and video adjustments must
match the original decoded media and the approved derivative. A matching family
configuration credits only the observed precision, placement and quantizer.
Resource contracts distinguish the legacy catalog family from the selected
backend execution class. `resourceRecipes.executionModelType` comes from the
template's declared selection; an absent selection preserves the legacy type.
Receipts retain the original runtime `modelType` and add a separate
`resourceFamily` for family coverage. Different catalog families never merge
merely because they use the same execution class. Old receipts without that
field retain their original family identity; no alias is inferred from a run.

Current health reports use a resource fingerprint, while completed tasks retain
a separate execution fingerprint. Hardware registration compares the resource
domain to health, then binds the unchanged execution identity and normalized
runtime to original provenance and the worker's exact source inventory. It does
not replace an execution hash with a resource hash. Retained live-proof artifact
directories must include the original `run-terminal.json`, `backend-health.json`
and `run-provenance.json` alongside `status.json`; the completed task must own
that provenance. The full provenance validator still applies. A status marker
or an old output file alone cannot establish qualification.

The ACE-Step RTX 4080 cold-load check applies to both the catalog display alias
and the actual backend pipeline class. Changing that identity spelling does
not remove its required timing evidence or its 120-second limit.

For ordinary direct-audio graphs without a legacy Studio binding, the proof
reader can recover a manual resource identity from one executed loader, its
connected disabled-quantization recipe and the exact Generate/Export chain.
Source-backed and loudness-match/join chains must retain their required input
connections and execution order. The audio contract, immutable model revision,
resource controls and saved manual policy must agree. This identity names the
actual backend pipeline, not a display alias from the form. It does not recover
missing consumed controls, establish input bytes or grant model, hardware,
Automatic memory, listening or publication qualification. Unsupported or
ambiguous compositions remain held; canonical field-accounting coverage is a
separate contract.

The ordinary Audio Load and Export nodes can retain `ui_audio` preview values
after execution and reopening. Their declared `filename`/`file` preview sources
are presentation metadata, with bounded literal media references. The proof
reader preserves those references and retains the same resource identity;
connected preview suppliers, unknown keys, structured values and unsupported
preview sources remain rejected. This does not supply missing input-byte or
consumed-control evidence, and never rewrites the original submitted graph.

Choose a user or organization namespace where you have write permission. The
recommended repository name is `<namespace>/modiff-template-gallery`. The
repository must remain public for unauthenticated open-source use.

Before running an upload, review the rights for every included file. The
application is Apache-2.0, but that does not automatically license generated
outputs, input fixtures, model-derived examples, or third-party marks. The
Dataset card declares `license: other`,
`license_name: modiff-template-gallery-mixed-asset-terms`, and `license_link: LICENSE`.
The complete terms already exist in `docs/template-gallery-dataset-license.txt`;
they defer to each exact file's rights record and grant no blanket asset license.
[Hugging Face's repository-license contract](https://huggingface.co/docs/hub/en/repositories-licenses)
requires a descriptive name and actual terms for `license: other`, and the
uploader checks both before any Hub mutation. These existing Dataset terms do
not approve new media. Choose each file's license only after reviewing its source,
model and adapter terms, attribution, consent, and redistribution rights.

Publication also requires `config/template-asset-rights.v1.json`. It is a
SHA-bound, one-record-per-file ledger and is uploaded alongside the byte
manifest. Generate its fail-closed skeleton after the byte inventory is final:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py rights-template --write
```

Every new or changed byte starts with `publishDecision: "hold"`. For approval,
record the creator/rightsholder, creation method, source URL and revision,
source license, model terms, AI-generation flag, likeness/consent status,
marks, attribution, asset license, reviewer, and review date. Change the
decision to `approved` only after a human review. The uploader requires exact
path and SHA coverage and refuses stale, missing, or duplicate records before
authenticating or changing a Hub repository. Complete publication also refuses
held records; provisional publication includes only the approved subset and
retains every hold.

The commands below use the backend environment because it already contains
`huggingface_hub` and `hf_xet`. Authenticate with a write-scoped token. Never
put the token in Git, a command argument, `.env`, or documentation.

If the backend environment was removed for a lightweight handoff, create a
temporary uploader environment outside both repositories and use its `python`
and `hf` executables in place of the `../MoDiff/.venv/bin/...` paths below:

```bash
modiff_asset_env=$(mktemp -d)
uv venv --python 3.12 "$modiff_asset_env"
uv pip install --python "$modiff_asset_env/bin/python" \
  'huggingface_hub>=1.23.0,<2.0' hf_xet
"$modiff_asset_env/bin/hf" auth login
```

Keep that shell open through upload, verification, and activation. The
temporary environment contains tools only, not Gallery media or credentials
stored in either repository. Let the operating system clear the temporary
directory after the cutover, or remove the exact printed directory once it is
no longer needed.

Linux:

```bash
cd /path/to/MoDiff/MoDiff-client
../MoDiff/.venv/bin/hf auth login
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py inventory --write
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py verify
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py rights-template --write
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py upload \
  --repo-id <namespace>/modiff-template-gallery \
  --create \
  --public \
  --confirm-redistribution-rights
```

Windows PowerShell:

```powershell
Set-Location C:\path\to\MoDiff\MoDiff-client
..\MoDiff\.venv\Scripts\hf.exe auth login
..\MoDiff\.venv\Scripts\python.exe scripts\template-gallery-assets.py inventory --write
..\MoDiff\.venv\Scripts\python.exe scripts\template-gallery-assets.py verify
..\MoDiff\.venv\Scripts\python.exe scripts\template-gallery-assets.py rights-template --write
..\MoDiff\.venv\Scripts\python.exe scripts\template-gallery-assets.py upload `
  --repo-id <namespace>/modiff-template-gallery `
  --create `
  --public `
  --confirm-redistribution-rights
```

The upload command refuses incomplete manifests or incomplete Dataset license
metadata and requires explicit public and redistribution-rights
acknowledgements. It uploads through `huggingface_hub`/Xet, then anonymously
downloads that exact commit and verifies the remote manifest, rights ledger,
public visibility, and every managed byte before it reports success or prints
the final 40-character commit SHA. It does not activate the Dataset
automatically. On updates it replaces both MoDiff-managed prefixes
(`template-gallery/**` and `_modiff/**`) and the root Dataset `LICENSE`, so
revoked, renamed, or superseded terms do not remain in the new revision. It
does not delete `README.md`, `.gitattributes`, or unrelated Dataset files.

While upstream permissions are pending, `upload-provisional` may publish only
the ledger's approved records. It writes a blocked manifest, lists every
withheld path in the Dataset card, verifies the public bytes anonymously, and
has no activation option.

The provisional command validates the complete checked-in inventory and rights
ledger, then stages only approved files. Withheld local files may be absent;
their descriptors and holds remain unchanged. Every approved file must still
have exact local bytes and a safe regular-file path. Staging and byte verification
finish before credential access or a Hub mutation. Complete-set verification,
upload, activation and pruning retain their stricter complete-set requirements.

For example:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py upload-provisional \
  --repo-id <namespace>/modiff-template-gallery \
  --public \
  --confirm-redistribution-rights
```

Open the printed manifest URL in a private browser window where you are not
signed into Hugging Face. It must return JSON. The upload already performed a
full anonymous byte verification. For a complete publication, repeat it before
activation. For a provisional publication, first follow the
[reviewed approved-subset source update](#reviewed-approved-subset-source-updates)
procedure, which validates against the candidate descriptor:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py verify-remote \
  --repo-id <namespace>/modiff-template-gallery \
  --revision <40-character-commit-sha> \
  --full
```

Full verification also rejects any stale or unexpected file under the two
MoDiff-managed prefixes.

For a complete publication only, activate that exact commit:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py activate \
  --repo-id <namespace>/modiff-template-gallery \
  --revision <40-character-commit-sha>
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py verify-remote
```

On Windows, use `..\MoDiff\.venv\Scripts\python.exe` for these commands.

Activation again downloads the public manifest and rights ledger without
credentials, compares them byte-for-byte with the checked contracts, verifies
public visibility and every managed asset byte, and only then updates
`templateAssetSource.json`.

## Current publication state

The checked complete manifest declares 522 files with no undeclared missing paths. Its
rights ledger marks 518 approved and holds four ACE Chinese New Year / Ghibli media
files while written permission is pending. The current source descriptor pins
the public approved subset and names those four unavailable paths. These are
contract counts, not a claim that every file is materialized in each checkout.
Recompute them after an asset change.

Use `upload-provisional` while holds remain and review any new source pin using
the approved-subset procedure below. Keep each held path and digest unchanged
until its own permission evidence is recorded. Complete-set `upload` and
`activate` require a fully approved set.

The strict inventory classifies runtime and maintainer references separately.
The scanner covers runtime TypeScript/JavaScript/JSON, generated source,
the public Gallery manifest, maintainer scripts, and JSON/YAML/TOML configs. It
recognizes `/template-gallery/...`, `public/template-gallery/...`, and bare
`template-gallery/...` references. Adding a concrete reference in a durable but
unclassified source fails inventory rather than silently omitting that asset.

The current inventory reports zero unreferenced migration candidates. Re-run
inventory before acting because references can change; an unreferenced file is
never included in the Dataset merely because it exists locally.

## Validate the remote application on Linux before pruning

After activation, validate both the complete local source set and the remote-mode
application while the local bytes are still available:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py verify-remote --full
npm run test:template-assets:local
npm run gallery:assets:verify
npm run test:asset-storage
npm run check
npm run typecheck
npm run lint
npm run release:assets:gate
```

A remote build must not contain `dist/template-gallery`. It should contain only
the small shell assets under `dist/assets` plus the application bundles. Open
the Gallery and confirm browser requests use this form, including the immutable
commit rather than `main`:

```text
https://huggingface.co/datasets/<namespace>/modiff-template-gallery/resolve/<commit>/template-gallery/<file>
```

Check image, audio, video, before/after, and template-default-input workflows.
The source-release build exercises immutable Hub URLs. A normal user install
downloads and verifies this same snapshot during setup, bundles it under the
backend's `web/template-gallery`, and serves all Gallery media and default
inputs from local disk during use.

`npm run test:asset-storage` and the ordinary unit/check suite validate the
checked manifest and work in a lightweight remote-mode checkout without local
Gallery bytes. Maintainers with a complete downloaded snapshot should also run
`npm run test:template-assets:local` and `npm run gallery:assets:verify`; those
two gates intentionally hash the local files and are not clean-checkout gates.

## Installed local copy

The normal backend installer automatically materializes the exact pinned
snapshot, forces a local-mode client build, and mirrors the complete payload to
`web/template-gallery`. If the checked source is still in migration-time local
mode, it verifies the complete expected asset set before building. If it is in
Hugging Face mode, it downloads anonymously first. Installation fails closed
on a missing file or hash mismatch.

An already running remote-mode app can materialize or repair the same reviewed
payload from **Setup → Template Gallery assets**. That path remains entirely
app-owned: it validates the immutable manifest, checks the full download and
staging reservation against active model reservations and the 64 GiB safety
margin, downloads the exact Dataset snapshot, verifies every file, and
atomically promotes the local tree without deleting model-cache entries.
Restart MoDiff after active downloads finish so `/template-gallery/*` is
registered. The maintainer commands below are for offline recovery and Dataset
lifecycle work, not the normal in-app action.

The commands below are the manual recovery equivalent.

An offline installation can materialize the exact pinned snapshot. The command
uses the Hugging Face cache, rejects symlink/junction redirects, copies through
verified sibling temporary files, installs each file atomically, refuses to
overwrite mismatched files unless `--replace` is explicit, and verifies every
byte after materialization:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py download
VITE_MODIFF_TEMPLATE_ASSET_MODE=local npm run build
```

PowerShell:

```powershell
..\MoDiff\.venv\Scripts\python.exe scripts\template-gallery-assets.py download
$env:VITE_MODIFF_TEMPLATE_ASSET_MODE = "local"
npm run build
Remove-Item Env:VITE_MODIFF_TEMPLATE_ASSET_MODE
```

Local mode intentionally embeds the downloaded Gallery into `dist`; the normal
installer uses that mode after verification. `VITE_MODIFF_TEMPLATE_ASSET_REPO`,
`VITE_MODIFF_TEMPLATE_ASSET_REVISION`, and
`VITE_MODIFF_TEMPLATE_ASSET_SET_ID` are emergency build-time overrides, but a
release should use the reviewed checked-in source configuration.

## Remove Gallery bytes from Git and the Linux working copy

The checked-in ignore rules already exclude `public/template-gallery/**` while
retaining the two small source-of-truth metadata files:

```gitignore
public/template-gallery/**
!public/template-gallery/manifest.json
!public/template-gallery/runtime-inputs/
public/template-gallery/runtime-inputs/**
!public/template-gallery/runtime-inputs/default-input-bindings.json
```

Only after upload, unauthenticated full-snapshot verification, activation, and
the Linux validation above have all succeeded, run the opt-in local prune:

```bash
../MoDiff/.venv/bin/python scripts/template-gallery-assets.py prune-local \
  --confirm-delete-local-assets
```

`prune-local` refuses to run unless the checked source mode is `huggingface`,
the revision is an immutable 40-character commit, and its asset-set identity
matches the checked manifest. Before deleting anything, it verifies the public
repository, remote manifest, rights ledger, and every snapshot byte without a
token, and preflights every local candidate. It refuses traversal, symlinks,
non-files, or locally modified bytes. It unlinks only exact paths in
`config/template-assets.v1.json`, preserves the Gallery manifest and runtime
default-input bindings, leaves all unlisted files alone, and removes only empty
ancestor directories created by those unlinks. The confirmation flag is
mandatory; there is no recursive Gallery deletion.

Record deletions of previously tracked assets and force-add the retained
metadata:

```bash
git add -u public/template-gallery
git add -f public/template-gallery/manifest.json \
  public/template-gallery/runtime-inputs/default-input-bindings.json
git add .gitignore config/template-assets.v1.json \
  config/template-asset-rights.v1.json src/studio/templateAssetSource.json \
  docs/template-gallery-dataset-card.md \
  docs/template-gallery-dataset-license.txt
```

Review `git status` before any commit. The current strict inventory has zero
unreferenced migration candidates; 24 earlier candidates have already been
archived outside these repositories. Re-run inventory before a future cutover
because references can change. The prune command never deletes an unlisted
file, even if it appears unused.

The backend currently contains an older tracked Gallery snapshot as well. A
remote-mode production build must replace the backend web shell and record the
whole snapshot removal atomically. Build after local pruning, mirror the
contents of the remote-mode `dist` directory, and verify that no Gallery was
copied:

```bash
npm run build
rsync -a --delete --exclude '/user/' dist/ ../MoDiff/web/
test ! -e ../MoDiff/web/template-gallery
git -C ../MoDiff add -u web
git -C ../MoDiff add web
```

Do not prune individual files from the backend's old Gallery manifest. The
exact Windows mirror equivalent is documented in [Build and
deployment](deployment.md). The ignore rules in both repositories prevent a
later local/offline snapshot from being added accidentally.

Removing tracked files cleans future repository trees, not existing Git
history. If the requirement is that old Gallery blobs become unreachable from
GitHub history, use a separately reviewed `git filter-repo` migration and
force-push both repositories only after making backups and coordinating every
clone. Do not mix that destructive history rewrite into the ordinary storage
cutover commit.

Do not commit Gallery files from frontend `dist`, backend `web`, a GitHub source
tree, or Git LFS. A source release stays lightweight; installation downloads
the verified Dataset once and places the runtime copy in backend `web`.

## Lightweight Linux-to-Windows handoff

The handoff order is deliberate: publish, verify anonymously, activate,
validate on Linux, prune exact local assets, build and mirror the remote client,
then archive and SCP. Do not prune first and do not include local environments
or generated frontend output in the transfer.

From the parent directory containing the two adjacent repositories, first
confirm that the Gallery prune is complete and that neither Git remote embeds a
credential:

```bash
cd /path/to/MoDiff-parent
find MoDiff-client/public/template-gallery -type f -print
git -C MoDiff remote -v
git -C MoDiff-client remote -v
```

The Gallery command must list only `manifest.json` and
`runtime-inputs/default-input-bindings.json`. The remote URLs must not contain
a username/password or access token. Then create a source archive from exactly
the tracked and non-ignored untracked working-tree files, plus both `.git`
directories. This preserves uncommitted edits and deletions without copying
ignored environments, models, outputs, journals, custom modules, local config,
`.env` files, reports, caches, or Gallery bytes:

```bash
modiff_archive=../modiff-source.tar
modiff_backend_list=$(mktemp)
modiff_client_list=$(mktemp)
test ! -e "$modiff_archive"
test ! -e "$modiff_archive.gz"

git -C MoDiff ls-files -z --cached --others --exclude-standard |
  while IFS= read -r -d '' modiff_path; do
    if [ -e "MoDiff/$modiff_path" ] || [ -L "MoDiff/$modiff_path" ]; then
      printf '%s\0' "$modiff_path"
    fi
  done >"$modiff_backend_list"

git -C MoDiff-client ls-files -z --cached --others --exclude-standard |
  while IFS= read -r -d '' modiff_path; do
    if [ -e "MoDiff-client/$modiff_path" ] || [ -L "MoDiff-client/$modiff_path" ]; then
      printf '%s\0' "$modiff_path"
    fi
  done >"$modiff_client_list"

tar -C MoDiff --null --verbatim-files-from \
  --files-from="$modiff_backend_list" --transform='s,^,MoDiff/,' \
  -cf "$modiff_archive"
tar -C . -rf "$modiff_archive" MoDiff/.git
tar -C MoDiff-client --null --verbatim-files-from \
  --files-from="$modiff_client_list" --transform='s,^,MoDiff-client/,' \
  -rf "$modiff_archive"
tar -C . -rf "$modiff_archive" MoDiff-client/.git

gzip -9 "$modiff_archive"
unlink "$modiff_backend_list"
unlink "$modiff_client_list"
sha256sum "$modiff_archive.gz"
du -sh MoDiff MoDiff-client "$modiff_archive.gz"
```

If the first check lists anything else, stop and review that file rather than
broadening the prune. Copy the printed SHA-256 value somewhere separate. On
Windows PowerShell:

```powershell
scp <linux-user>@<linux-host>:/path/to/modiff-source.tar.gz "$HOME\Downloads\modiff-source.tar.gz"
Get-FileHash "$HOME\Downloads\modiff-source.tar.gz" -Algorithm SHA256
New-Item -ItemType Directory -Force C:\src\modiff-handoff | Out-Null
tar -xzf "$HOME\Downloads\modiff-source.tar.gz" -C C:\src\modiff-handoff
Set-Location C:\src\modiff-handoff\MoDiff-client
.\install-dev.ps1 -BackendPath ..\MoDiff -Accelerator auto
npm run test:asset-storage
npm run check
npm run release:assets:gate
Set-Location ..\MoDiff
.\.venv\Scripts\python.exe -m pytest
Set-Location ..\MoDiff-client
.\run-dev.ps1
```

The Windows hash must equal the Linux hash before extraction. The ordinary
remote-mode checks are expected to pass without Gallery binaries; do not run
the two local-snapshot hash gates unless you intentionally restore the assets
with `download`. After the integrated application test succeeds, review
`git status` independently in both repositories before pushing.

## Updating an asset set

1. Download the currently pinned set if local bytes are absent.
2. Add or replace reviewed files and update Gallery qualification metadata.
3. Run `inventory --write`, `verify`, and the normal Gallery qualification
   gates.
4. Refresh the per-file rights skeleton. New or changed bytes remain held until
   their specific human review; do not use a blanket attestation.
5. Upload without `--create` to the same public Dataset, using
   `upload-provisional` while any holds remain, and verify the returned revision
   anonymously.
6. Use complete-set activation or the reviewed approved-subset source update,
   as applicable, then run the required frontend acceptance checks.
7. Commit the new storage manifest and pinned source configuration together.

Never mutate a released source configuration to `main`, a tag, or a pull-request
ref. Rollback means restoring the previous checked-in commit SHA and asset-set
identity.

## Reviewed approved-subset source updates

`upload-provisional` remains non-activating. When a release deliberately retains
held previews, maintainers may review an immutable source-descriptor update,
as the existing approved-subset runtime contract supports. This is separate
from the complete-set `activate` command.

After human rights approval of every newly included byte and the uploader's
anonymous verification, review the exact returned Dataset revision and subset
manifest against the complete local manifest and rights ledger. Update only
`repoId`, the immutable `revision`, and the corresponding source identities in
`src/studio/templateAssetSource.json`: `assetSetId` is the verified subset;
`completeAssetSetId` is the complete checked authoring manifest; and the sorted
`unavailableAssets` list must exactly match the verified remote `missingAssets`.
Preserve the existing path roots and Dataset type. Never infer these values
from directory contents or clear a hold to make the sets match.

Preserve the previous descriptor bytes before preparing this change. The edited
descriptor is a release candidate; do not build or deploy it until verification
succeeds. If verification fails, restore those exact descriptor bytes and
retain the failure evidence.

Run `verify-remote --full` against that reviewed descriptor before its commit.
It validates the exact complete manifest or approved-subset projection and
rights ledger, then anonymously verifies every included byte and rejects
unexpected managed files. Run the ordinary asset storage/release checks and
Setup's Gallery materialization check for the same pinned source. Rollback is
the previous descriptor and identities. Keep held assets excluded; do not use
complete-set `activate` or `prune-local` for a subset.

This source update does not approve media rights, template quality, model
execution, Auto, or Gallery eligibility. New inputs and previews still require
the normal per-file human rights and template evidence reviews.

The reviewed Marigold depth preview, SmolLM2 rain-gauge reply, Spandrel
Real-ESRGAN 2× comparison, Whisper Tiny transcription and LCM dawn edit use
`modiff.gallery.retained-template-provenance.v1`.
This format is limited to immutable reviewed associations. It binds the active catalog recipe,
observed source and runtime, the approved publication bytes, and the exact
quality review. The original standalone task identifiers and private captures
remain in the private archive. SmolLM2's JSON retains its own encoded and
decoded identities alongside the archived transport hash. Marigold records the
source-size visual preview of a synthetic ramp. Spandrel binds the original
64 × 48 source and 128 × 96 delivery to its pinned weight file. The comparison
is a technical preview of the 2× route and measures no fine-detail recovery.
Whisper publishes the exact JSON delivered by the transcription node. Its
retained association verifies the original audio input hash, native transcript
transport and exact JSON. The original recording remains private. The LCM
comparison retains both original WebPs and binds the source and the saved
prompt. Its accepted review records the substantial changes to the ridge and
shoreline and the stronger dawn light.

Their original canonical workflow rows remain attached to the standalone task
skeletons. Release qualification links each row to its verified Gallery
template. The retained receipt keeps the absent native resource candidate and
declared observation limits. It grants no broader platform or Auto qualification.

A retained video can carry a separately reviewed delivery adjustment. Preserve
the native output and reproduce the adjustment from that output before review.
Record the adjustment and both encoded identities in the pinned association.
Exposure correction preserves the native silent stream's geometry and cadence.
Audio gain preserves the exact decoded video, sample rate and channel count.
The edited streams must differ from their native counterparts. The normal
media checks, quality review and exact-file rights apply to the delivery file.

`npm run gallery:verify` verifies locally materialized bytes against the active
source descriptor. For an immutable Hugging Face subset, it requires the exact
complete storage manifest and rights ledger, verifies every included file's
byte identity, and reports `withheldAssets` and `withheldExamples` separately
from `verifiedExamples`. An exclusion must be an explicit rights hold with an
exact path and hash; held bytes found locally remain withheld. All available
media, provenance, quality review, and current template checks remain required,
including the metadata checks for withheld examples. Local-source mode still
requires the complete Gallery. This check does not approve held content,
replace anonymous `verify-remote --full`, or establish new execution or quality
evidence.

## Decoded-video identity across reviewed FFmpeg producers

Historical `sha256:decoded-video-framemd5` identities hash FFmpeg's complete
frame-checksum output, including its software banner. The reviewed Linux
`Lavf61.1.100` and Windows `Lavf61.7.100` producers can emit identical stream
metadata, timestamps and per-frame checksums with different software comments.
The verifier retains the actual raw digest and accepts a historical digest only
when changing that single banner to a reviewed producer reproduces it exactly.
It reports each use in `decodedHashCompatibilityMatches`. All remaining checksum
bytes, published-file SHA-256, audio PCM, provenance and review checks stay strict.
For AV identity, only a matching historical video identity and the actual decoded
audio identity can reproduce the recorded AV hash. No media, manifest hash or
approval record is rewritten. This compatibility does not qualify a changed
template recipe; stale creator locks and other release failures remain blocking.

## Live generation batching

The maintainer-only Gallery runner may reuse a loaded pipeline only for consecutive templates with the same normalized Studio `modelType`. The first template, every model boundary, and every failed template resets the reuse chain and invokes accelerator cleanup. Template inputs come from an explicit checked-in input map; the runner never acquires or repairs a model during execution. Use `npm run gallery:run -- --help` for the current options rather than retaining dated host-specific command batches in documentation.

## Retained whole-workflow Auto observations

### Reviewed native media and qualitative acceptance

The maintainer provenance reader also recognizes completed first-attempt Expert
image/video graphs with explicit Encode Inputs, Denoise and Decode stages, and
modular audio semantic-generation/denoise/decode graphs. It requires exact
task, session, output, workflow, source, immutable model and captured resource
joins. Connected controls must identify their actual source port. Additional
terminal shot exports are allowed only as declared siblings of the selected
film. A backend adapter's implicit model dependency requires a source-bound,
immutable dependency audit; an extra model name alone is insufficient.

This recovers an executed resource identity, not hardware qualification or a
claim that every requested field was independently captured. In particular,
lyrics missing from native consumption telemetry remain unverified. Historical
forms, receipt flags and model versions are preserved unchanged.

A reviewed asset may retain qualitative human acceptance with null numerical
scores when a valid `maintainerAcceptance` binds the exact review. This does
not waive technical proof, hard failures, playback requirements or explicitly
rejected output identities. Accepted visual limitations remain in the review.

A video-to-video showcase may declare `expectedOutput.sourceTiming` with the
genuine input's byte hash, frame count and cadence. Only matching before-source
and complete output timing permit a short source clip through the Gallery
duration floor. Ordinary video checks keep their existing minimums. A short
card derivative may repeat that clip; the full accepted output remains intact.
Audio delivery-rate checks use the native stream rate, separately from the
48 kHz PCM normalization used for comparison hashes. These are Gallery curation
rules; they add no duration or time limit to user workflow execution.

A normal graph Run can have a verified whole-workflow Auto receipt without a
primary Studio candidate ID. For a completed, fresh, unquantized native modular
text-to-image graph, the provenance reader can recover an observed resource
identity from the original task's backend-resolved fields and consumed node
receipts. It checks the exact request/output/task/attempt/session/workflow joins,
worker graph hash, immutable literal model owner, controls and backend task
declaration. Missing, conflicting, connected, reused, deferred, patched or
unsupported evidence stays held. Client form intent alone supplies no identity.

The `observed-workflow-auto-resource-v1` identity records that executed recipe;
it does not assert a registered primary Auto recipe, hardware qualification or
publication approval. Node IDs, prompts and seeds do not manufacture distinct
resource recipes; model pins, effective settings and geometry remain bound.
Original tasks retain their original candidate fields, source and capture time.
Native BF16 ordinary Expert graphs can recover a manual loading identity only
from a completed first attempt with exact task/session/workflow/form joins,
complete consumed owner controls, a freshly activated adapter state matched to
every declared ordered adapter, and the complete immutable installed model set.
The text-to-image graph has one connected owner with an optional ordered
LoRA chain, Guider and Spandrel upscale, and one or two Preview leaves.
A fresh single-reference Kontext edit can also establish its manual setting.
The reader verifies the exact source file digest, the image loader's decoded
dimensions and color mode, the connected VAE and image encoder, and the
encoder's latent connection to the denoiser. The owner must select the
image-conditioned workflow and report the same offload settings as the form.
The manual
recipe names the concrete captured loader class; a historical Studio chooser alias
stays unchanged in the original form. Missing, reordered or contradictory adapter
applications fail closed. The selected output must retain every ancestor; an unused base
Preview is the only permitted missing capture. A graph alone, reused owner or
partial capture cannot supply this identity. Missing form weight format and
ancillary profile identifiers remain absent; the explicit native loader format
is recorded separately. Uncaptured upscale controls remain graph evidence and
must not be presented as native per-control telemetry. The existing FP8r Expert
reader keeps its separate durable-authoring checks.
The text-to-image observation also retains an optional `EncodePrompt`
`max_sequence_length` control. It must be a positive safe integer, recorded as
an unconnected literal in the graph and native consumed-input capture, and
equal the requested form's `maxSequenceLength`. Missing or omitted captures,
coercible values, conflicting controls and other encoder fields remain held.
This evidence check does not replace the backend's model-specific token limits
or infer an unexposed encoder control. A missing negative-prompt port is allowed
only when the form is empty and the native capture has no such field or omission.
A legacy text form model label requires matching active durable ModelsLoader
authoring and literal pipeline binding; the observed identity retains that label
separately from the consumed loader class.
Fresh plain and single-adapter Auto text graphs can also retain decoder width
and height connected to the denoiser outputs. Both native values, source node
and ports, backend-resolved dimensions and any retained inline defaults must
agree. The observation records `decoderGeometryRoute: denoiser_dimensions`;
final validation checks the canonical decoder, denoiser, output and locked
dimensions even if someone removes the marker and recomputes metadata hashes.
This does not relax historical missing-port, adapter or image-edit checks.
Do not rerun a model merely to add this maintainer metadata, rewrite a raw task,
refresh a stale public template lock, or infer missing consumed defaults. The
existing source/model/input/media validators and human review still apply.

A separate `observed-workflow-auto-lora-resource-v1` vocabulary covers one
literal pinned Hub `ModularDiffusers.Lora` descriptor connected to the ordinary
modular text-to-image owner, optionally with the existing Guider. It requires the
original complete, freshly activated native adapter application and the existing
strict ordered-adapter proof, including installed base/adapter identities,
artifact pin/hash, name and numeric scale. The resource projection retains the
validated adapter material; per-application IDs stay in execution evidence and
do not manufacture a different resource recipe. The final provenance validator
joins that projection back to the strict native proof even if someone recomputes
its hash. Legacy plain-graph identities are unchanged.

Multiple adapters, predecessor chains, scheduler overrides, connected descriptor
controls, missing/ambiguous pins, unavailable/truncated state and reused owners
remain outside this observed-reader scope. This reader runs only in maintainer
evidence tooling: it does not add an Auto recipe, execute a supplier, alter saved
graphs/receipts, acquire weights or grant hardware, quality or publication
qualification. A missing original task candidate remains missing; the derived
observation records the actual retained execution separately.

The `observed-workflow-auto-audio-resource-v1` vocabulary covers a fresh,
unquantized direct-audio text-to-audio graph or its ordinary Load → Generate →
MatchLoudness → Join → Export continuation. It requires a completed first attempt,
one immutable installed model, the exact five/eight-node graph and typed audio
contract, matching request/task/output/session/workflow/form snapshots, the worker
graph hash, complete native consumed controls and backend-resolved Auto fields.
Automatic attention, the exact loader/recipe/disabled quantization settings and
every claimed creative input must agree; a form selection alone is insufficient.

The resource projection distinguishes the requested source duration from the
full generated continuation target and final delivered duration. Prompt, lyrics,
seed and node labels remain in execution evidence rather than manufacturing new
resource recipes. Rehashed observations must still match the canonical controls,
installed model pin, sample rate and output duration. Original tasks keep their
absent primary candidate ID. Repaint, variation, patched/deferred/reused owners,
quantization and unsupported graphs stay outside this reader's scope. A valid
observation closes only this execution-identity gap: source/input/media checks,
human listening, current-template review and publication decisions remain
separate. It adds no runtime, Auto admission, hardware qualification or download.

The separate `observed-workflow-auto-video-resource-v1` vocabulary currently
covers the eight-leaf native LTX text-to-video path with its pinned 2× Spandrel
delivery. It requires a completed first attempt, matching original graph,
task/session/workflow/form, native consumed controls, backend-resolved placement,
both immutable installed owners and measured delivered geometry. Reused owners,
adapters, external inputs, additional controls, compilation, quantization and
unsupported paths remain held. The shared requested encoder length is retained
separately from the native LTX cap of 128; at guidance one the authored empty
negative prompt is captured as null. Neither value is rewritten in the receipt.
Rehashed projections must still match the canonical graph, model set and final
frame geometry. This maintainer-only observation adds no admission, execution,
quality approval, resource fit or hardware qualification.

The maintainer-only `observed-native-auto-video-stages-v1` reader records the
explicit multi-shot LTX and pinned Wan 1.3B stage paths, including VACE's encoded
render and retained-shot assembly. It joins the completed first-attempt task,
output, native consumed inputs, original graph hash, immutable models and actual
backend-resolved Auto placement. It retains the complete runtime preparation
observation instead of describing prepared or scheduled work as an empty plan.
Its derived resource identity binds the canonical graph, complete model set,
input artifacts and backend source. Resource controls, native stage bindings
and the upscaler's installed pin must
also match the canonical graph; recomputing an observation hash cannot replace
those controls or turn this record into hardware or full-field qualification.
Existing closed LTX observation identities are preferred and remain unchanged.
This reader does not execute, admit or
qualify a model; full field accounting, input/media verification, output quality,
independent memory evidence and publication approval remain separate checks.

If a synchronized output omits the client's API graph snapshot, this reader can
instead retain the exact separately captured loopback `POST /graph` body. The
request must match the supplied API graph, completed task/session/run identities,
native consumed inputs and backend Auto preparation. The observation explicitly
records that the output snapshot was absent, preserves the original request and
its byte hash, and rechecks its canonical graph when validating a saved proof.
Missing capture, contradictory snapshots, altered requests and non-native paths
remain rejected. Neither the output nor the original request is backfilled.
For the pinned Wan video-to-video route, the encoded normalized source supplies
the frame count; the sampler's unused form literal is not reported as consumed.
Its captured source length and dimensions must match the connected normalization
stage, and active strength must be captured. Source pixel hashes and unrecorded
normalization details still require separate media verification.

The Windows NF4 comparison ties each saved Studio graph to the native task and its
input and output files. The modular loader must find the expected number of packed,
double-quantized four-bit layers in both the transformer and text encoder, and identify
the live model CPU offload hook on each component. A provider probe or a selected
quantization option alone cannot qualify this configuration.

For a text-only comparison, retain the original graph and its empty input list.
For an edit, preserve each input file with its role and verify its hash through
the actual source or mask connection on the image encoder. For a layered result,
verify the backend's ordered collection, each exported file and each decoded
layer against the original geometry. Preserve the ordered pixel hashes. When the
old run recorded a revision fingerprint, also check every filename, size and
content hash against the reviewed file selection for that original model set.

For private resource comparisons of the registered FLUX.2-dev image and Qwen
layered portrait, keep the submitted graph, native acknowledgment, execution
events, terminal task and original output together. The resource reader joins
the submitted graph to that output for proof construction. It repeats the join
when reading the saved evidence. Every original executable field and wire must
match after restoring the two loader offload fields. Each model stage must have
recomputed and the denoiser must have reported its final step. The report also
binds peak accelerator allocation, elapsed time and every exported image to the
completed task. A completed configuration shows that the loader consumed the
specified policy. FLUX.2-dev group-disk also requires loader-time observations
of block-level disk hooks on the transformer and text encoder, and leaf-level CPU
hooks on the VAE. Qwen layered portrait resident requires the loader to observe
all three components on the selected device. Per-layer transfer timings require
a separate trace.

The native Qwen inpaint comparison also verifies the two file-loader receipts
against the original source image and mask. The prompt encoder receives the
source, the image encoder receives both files, and the sampler and decoder
receive the connected conditioning state. The loader must observe the text
encoder, transformer and VAE on the selected GPU for a resident comparison.

Cross-machine FLUX.2-dev comparison uses the original app's complete install and
35-file selection, the immutable Hub revision, and verified bodies of the current
files. The Qwen portrait instead has a digest covering every original file body.
Both comparisons retain the original and current cache identities.

An original template run can also supply the resource measurement for the settings it executed.
When a newer run becomes the template's latest reference, the checker can recover that earlier
measurement by matching the task and the full provenance SHA-256 to a registered template run.
It verifies the earlier capture time, current recipe locks, workflow graph and model identity.
Subsequent comparisons keep their separate reference and completed task.

For an independently registered resource reference, use its exact
`--resource-reference-sha256` with `--resource-snapshot-inventory` when the installed
model-set fingerprint changes across machines. The Krea selection binds the
reference task, template, proof lock and all 26 pinned publisher files. The
runner checks the current install before submission and stores the verified
inventory with the comparison. An unreviewed reference cannot use this mapping.

When the registered reference records the digest of every original file, the
runner can compare a complete physical inventory directly. It verifies the
repository, immutable revision, file names, sizes and hashes before submission
and again against the checkpoint observed by the completed task. Missing files
or changed bytes reject the comparison. Shared cache blobs can account for a
difference between the sum of file sizes and the space used on disk.

Release artifact declarations split an executed multi-model revision lock into
its individual immutable repository pins. A generator/upscaler pair must never
be emitted as one repository name; existing pins are retained and deduplicated,
and malformed or conflicting locks fail the contract check.

The `observed-workflow-auto-image-resource-v1` vocabulary covers one fresh,
unquantized one-reference edit or two-reference modular image-conditioned graph: one literal pinned
ModelsLoader, Image.Load, ImageEncode, EncodePrompt, Denoise, DecodeLatents and
Preview. Every source file must have ordered native hashes and complete RGB
geometry captures. ImageEncode must use that loader's VAE; its latents and the
same loader's text, denoiser and decoder components must reach the sole output.
Task, attempt, session, workflow, form, worker graph hash, resolved Auto controls
and consumed controls must agree. Reused, deferred, patched, quantized,
adapter-bearing and unsupported graphs remain held.

The reader also covers the eight-leaf single-reference native-state route with
an explicit Guider. Its original `edit_image` task remains recorded. ImageEncode
and Denoise must consume the same Guider, Denoise must consume ImageEncode's
route state, and DecodeLatents must consume Denoise's route state. The literal
ClassifierFreeGuidance configuration and all eight captured scalar controls
must agree; an empty, unconnected layers slot stays empty. Masks, crops and
other route variants remain outside this reader's scope.

Historical image-conditioned captures can explicitly report `graphTasks.task:
null`. That null remains recorded as `reportedGraphTask`; it is not rewritten as
a backend task declaration. The observed operation comes from the saved
edit or multi-reference mode, literal `image_conditioned` workflow and complete connected
path. A legacy form model label is retained separately from the actual executed
loader class and immutable installed model. Neither a label nor an Auto hint
alone establishes execution evidence.

For a single-reference edit, an explicit ordinary owner loading override can
differ from the requested form policy. The observation retains both requested
offload fields; the effective policy still requires literal graph controls,
backend-resolved Auto fields and native consumed-input agreement. The final
validator checks the requested fields against the locked template and the
effective fields against the canonical graph. This does not qualify the
requested policy or another device. The two-reference policy checks are unchanged.

An upscale comparison can retain the genuine internally generated base export
as an `upscaleSourceComparison` artifact. Verify its original task/output join,
durable path, bytes and hash before binding it to the before panel. This records
the comparison export; it is neither an external reference nor a claim that the
upscaler reopened that encoded file. Obtain exact-file publication rights for
both the base export and final image.

The separate `observed-workflow-auto-legacy-resource-v1` vocabulary covers a
fresh, unquantized modular text-to-image owner with an optional Guider when the
original loader contract exposed neither `weight_format` nor
`weight_loading_mode`. Both fields must also be absent from the graph, native
trace and resolved Auto fields; the form must have no weight-format selection.
The recovered complete source inventory must match the worker attestation, and
the retained node contract must confirm the missing ports. The observation binds
both source and contract fingerprints and leaves the loading mode absent.
Reused owners, adapters and image-conditioned graphs remain outside this
historical vocabulary. Final validation joins the actual controls, connected
path, current recipe, sole immutable model and full image geometry. This closes
an execution-identity gap without claiming an unrecorded loading policy,
independent memory monitoring or hardware qualification.
When the old decoder consumes dimensions from the denoiser, both connected
native values and source ports must agree with the graph and output geometry.
Any retained inline defaults stay recorded. An optional Guider requires all eight
native scalar controls and the same connected owner at prompt encoding and
denoising; unsupported guidance configurations remain held.

The `observed-retained-expert-text-resource-v1` vocabulary separately covers a
retained, first-attempt Expert text-to-image task with six executable leaves:
one modular owner, explicit ClassifierFreeGuidance, prompt encoding, denoising,
decoding and CPU Preview. It requires BF16, group-CPU offload, no quantization or
adapters, and an immutable Hub revision. The old loader contract, graph and native
capture must all lack `weight_format` and `weight_loading_mode`; the missing
controls remain absent. A legacy form model label and a blank original loader
workflow ID stay separate from the durable modular pipeline and executed task.

Pass `retainedNativeEvidence` to `createRunProvenance` only with the original
receipt, requests, responses, derived call record, raw JSONL journal and observer
metadata, each as `{ text, sha256 }`. Each UTF-8 record is bounded to 16 MiB and
their total to 48 MiB. Invalid records produce no fallback resource identity;
this option cannot be combined with `canonicalAccountingProof`. The reader joins
the sole submitted graph and successful response to the task/session, complete
source inventory, six native captures, three actual official calls and returns,
every scheduler step, applied component policies and decoded image geometry.
The original scheduler's first started index is null; its returned indices
must be 1 through the full step count. Journal events from other tasks supply no
proof. Observer metadata must predate execution; the retained library metadata
must identify the official Diffusers upstream and immutable commit.

The bounded observation retains the six raw-record hashes and whether the output
originally had an API graph snapshot. A separately captured request can witness a
missing snapshot; it never inserts one into the original output. Final validation
rejoins the canonical graph, locked settings, source/contract fingerprints, sole
pinned model and single image. A hash of the originally executed creative and
VAE controls also rejects matching edits to both graph and public settings.
Prompt/seed changes alter the execution-plan hash,
while the resource identity describes the same resource recipe. This historical
reader supplies no independent memory monitoring, original-time installed file
inventory, reconstructed loading controls, residency or hardware-fit claim. All
ordinary model-byte, media, quality, rights and publication checks still apply.

The separate `observed-retained-direct-image-resource-v1` reader handles a
retained first-attempt direct image task: one `LoadPipeline`, connected
`DiffusersExecutionRecipe` and `PipelineQuantizationConfigV2`, generic `Inpaint`
or `ControlGenerate`, one or two image loaders, and CPU Preview. An optional
`OutpaintCanvas` must have its own original observed call and return. The route
requires BF16, an immutable Hub revision, no quantization or applied adapters,
and a consumed model-CPU or group-CPU recipe. Auto and Expert remain distinct.
This is a maintainer evidence vocabulary; it adds no runtime, execution route,
Auto admission, package activation or hardware qualification.

For this route, `retainedNativeEvidence` has eight `{ text, sha256 }` records:
`receipt`, `requests`, `responses`, `derived`, `journal`, `observer`, `comparison`
and `inputs`. The first six are preserved originals. `comparison` is the original
image comparison contract, including its positional source roles. `inputs` is a
current, independently verified pixel inventory: `{ schemaVersion: 1, sources }`.
Each source records `role`, `contentHash`, `byteSize`, `originalContractRole`,
`decodedRgbaSha256` and `[width, height]` as `size`. Construct this inventory from
the actual current encoded files and decoded RGBA pixels. Its semantic roles
must match `inputArtifacts`; the original contract's positional roles remain
separate. A current file hash cannot supply a missing original PIL pixel hash.
The journal limit is 64 MiB, the current input inventory limit is 1 MiB, other
records are limited to 16 MiB each, and the total is limited to 112 MiB.

The reader joins every original scheduler step and sole official call/return to
the submitted graph, task/session/attempt, native consumed controls, complete
source inventory, sole current model identity, exact source bytes and original
PIL pixel hashes. Prepared outpaint additionally joins the actual source pixels,
utility controls and source body, prepared canvas/mask and model call. Scalar
and one-item-array file selections, original alpha policies, legacy form model
labels, and current operation names are preserved. True CFG and embedded guidance
stay separate; an unsupported negative-prompt field remains unused. The consumed
connected recipe stays separate from the loader's inactive offload fallback.

For a resource comparison using an archived single-image instruction edit, the
reader checks the original upload, hashes the source image and follows its wire
into the executed Edit stage. The saved SDXL InstructPix2Pix and Joy Image Edit
Plus single-image captures use this format. A multi-reference capture requires
independent evidence for every reference and its order.

Final validation binds the observation back to the canonical graph parameters,
locked controls, template/task, source/contract fingerprints, model pin, input
roles/bytes and single output geometry. Invalid records never fall through to
a manual identity, and this route also excludes `canonicalAccountingProof`.
Original null candidate IDs remain null. The recorded direct component hook
markers are unobserved; consumed recipe controls do not prove native hook
placement, residency, independent memory monitoring or fit. A separately reviewed
implementation-file hash and immutable official library commit remain distinct
from the call observer's decorator-file hash. All normal model-file, media,
quality, rights and publication gates remain required.

The final validator joins the observed identity back to the original canonical
controls, single installed model, freshly applied empty adapter state, ordered
input paths/hashes and measured output. Rehashing a changed observation cannot
substitute another model, input order, control tuple or output. Source dimensions
remain native capture evidence; no new pixel identity is inferred from file
hashes. Existing source, input-byte, media, quality, rights and publication checks
still apply. The original primary candidate and template identifiers remain
absent where originally absent. This maintainer-only reader does not execute a
model, admit a resource recipe, qualify hardware, alter saved graphs or authorize
publication. Other image, video, repaint and variation routes need their own
evidence review.

`observed-native-modular-image-resource-v1` separately joins original completed
single-reference edits, ordered two-reference edits with one native stitch,
and three-layer image decompositions. It checks the original graph, immutable
model bodies, source and contract fingerprints, native captured controls,
ordered input identities and actual output bytes. Legacy form pipeline labels
remain separate from the actual modular owner. Fields absent from native
capture stay declared-only; unavailable adapter observations remain unavailable.
This maintainer-only reader neither executes models nor establishes full field
accounting, resource admission or hardware qualification.

For an approved retained layer sheet, `template-gallery-retained-layer-sheet.py`
can verify original lossless PNG exports by reproducing each native WebP byte
stream at its recorded quality setting, then reproduce the approved sheet.
Its derivative records both native and lossless identities, the recomposition
error, processor hash and font metadata. An optional operator-supplied font is
not redistributed. The original creation-time review caption is preserved;
the separate accepted quality record supplies the current review decision.
This reproduction does not claim the new processor created the original run.

The compact generated input map preserves explicit binding IDs, asset IDs and
filenames in optional packed metadata. Default identities retain their previous
encoding. Changing a reference body must not silently rename another input or
lose a versioned material-strip filename during JSON-to-TypeScript generation.

`observed-retained-modular-image-resource-v1` covers a retained single- or
two-reference modular edit with eight native leaves, or nine with one applied
adapter. It joins the four original official encode/image/denoise/decode calls,
every scheduler step, complete native captures, immutable base and adapter
identities, source/contract fingerprints, ordered current input bytes and
original consumed PIL pixel hashes. Its eight bounded evidence records use the
same names and size limits as the direct image reader described above.

An adapter additionally needs its original load and activation, actual weight
body, transformer object binding, and the active scale on every consuming
forward and layer within the denoise interval. Configured names and generated
runtime names remain distinct. Native CPU and accelerator Preview devices are
preserved. Absent historical loading controls remain absent. The original graph
task may be null, and generic form strength/sequence fields are recorded as
unused when the original calls did not consume them.

The identifier binds the complete observation, rejects contradictory or unknown
authority fields, and the final validator joins it back to canonical controls,
model pins, adapter descriptor, input roles and output dimensions. Invalid raw
records cannot fall through to a manual or Expert identity. This read-only
historical vocabulary supplies no original-time installed inventory, independent
memory monitoring, resource admission, residency or hardware qualification, and
does not authorize publication.

The separate `observed-workflow-auto-masked-image-resource-v1` reader binds a
fresh nine-leaf native inpaint: source and mask loaders, model owner, Guider,
prompt/image encoding, denoise, decode and Preview. Its deliberately narrow
whole-compatible route keeps the actual group-CPU graph policy separate from
the saved form's requested loading. It joins both native encoded-body hashes,
source/mask dimensions and modes, consumed controls, resolved Auto fields,
single immutable model and output geometry. `whole_v1` is supported by the
original graph and Auto resolution; it is not presented as an independently
observed official-call argument. The generic sequence-length form field remains
explicitly unused. Reordered semantic roles, extra suppliers, missing captures
and changed source/mask bodies fail closed. This receipt reader supplies no
runtime, resource admission, quality approval or hardware qualification.

The native video reader also handles a ten-leaf source-video remaster with
`Video.Load` and `VideoConditioning.Normalize`. Supply a separate bounded
`videoNormalizationEvidence` to `createRunProvenance`: the exact encoded source
hash/size, original geometry/frame rate/count, declared cover crop and sampled
geometry/count, ordered RGB pixel descriptors, native normalized-pixel digest,
the complete backend source fingerprint and the four preparation/capture file
hashes, plus the local decoder distribution versions and executable hash. Build
it by decoding the exact source with the recorded decoder and replaying only the
attested pure preparation functions. Its digest must equal the original
Encode Inputs connected pixel capture. A current encoded-file hash is not
invented for `Video.Load`, whose native receipt does not contain one.

The final validator binds this evidence back to the encoded input, connected
normalizer, full source inventory, original normalized frame sequence, generator
and upscaler. Active `denoise_strength` stays separate from the generic inactive
`strength` and independent conditioning scale. Source timing, cover cropping and
uniform frame sampling remain visible limitations; neither a playback review nor
photorealism follows from a matching pixel digest. Retained or canonical
accounting records cannot substitute for this fresh native evidence.

Accepted native recipes can declare bounded numeric-array encoding presets in
`workflowBlockSettings.encodingInputs`. Fresh graphs use the existing JSON text
utility inside **Encode Inputs**, wired to declared compatible encoder fields.
The template lock includes these presets. This changes neither saved drafts nor
the backend execution path. Redux's accepted 80/20 recipe binds the JSON literal
to both original native consumer arrays; missing supplier controls remain absent.

The retained `executed-expert-audiovisual-graph-v1` evidence reader covers the
reviewed two-owner LTX/ACE composition, with immutable pins and original native
loader/generator captures. It preserves missing historical preparation mode,
audio graph-task and fitting-control captures as limitations. It supplies neither
Auto admission nor hardware qualification. Unknown owners, extra suppliers,
contradictory modes or altered captures fail closed.

Quality checks take duration and caption applicability from the authoritative
template declaration. Moonflower's accepted nine-scene recipe is 45 seconds with
an empty, disabled lyric overlay; caption synchronisation is explicitly not
applicable. Enabling lyrics retains the listening and cue-alignment requirements.
Its accepted quiet garden motion uses the existing localized-subject profile:
3% adjacent-frame coverage, 75% cumulative coverage, 80% active and 65% strong
motion windows, with at most 50% low-motion frames. The previous 8% adjacent-frame
expectation is retained in the pre-registration declaration. Petal changes and
limited motion remain accepted visual limitations, not flawless geometry claims.

For integrated FLUX Canny and Depth image edits, a resource comparison locks the source and guide separately to the original `Image.Load` outputs, their distinct sampler sockets and their byte hashes. The resource reader checks the editor's actual input decodes, effective controls, immutable checkpoint and terminal preview. Both families use the same underlying Diffusers editor class. Their checkpoint and workflow identifiers distinguish them. A disk-group comparison also records the fresh loader's transformer and second text-encoder scratch files on disk during the measured task.

### Retained picture and editable sound

Subway Musician opens the approved performance, isolated guitar and station ambience as three pinned inputs. The default edit fits the guitar to the picture, mixes the station track at its recorded level and copies the video stream into the export. Adjust the level on **Mix sound layer** to change the station and vehicle sound independently. **Open original Wan and ACE-Step workflow** opens the generation recipe. The Gallery continues to display the previously published master.

The Templates browser lists the stabilized Amber Glass replacement. Existing saved graphs still use their original node and input identifiers.

### Private template runs

The release checker can associate a private export with its exact authoring recipe. It verifies the input files, the graph exported from the canvas, the executed graph, the completed native task, the reviewed output bytes and the current recipe settings. The public review index contains hashes. Run records and media stay in the private qualification workspace. A missing workspace leaves the template open on that machine. An editable sound mix provides template evidence only. Model workflow and hardware qualification use their own receipts.
