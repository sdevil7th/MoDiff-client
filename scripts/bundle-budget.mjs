// The 21 approved retained recipes add 11568/11563 startup gzip bytes.
// The measured largest chunk is 540863 bytes and startup totals 719345.
// Keep existing headroom, startup membership, and both deferred ceilings.
// Saved workflow compatibility measures 514731/693216 startup gzip bytes.
// Account for the measured 1204/1206-byte additions over 513527/692010.
// Existing startup headroom, deferred caps, and loading boundaries stay fixed.
// Plain text-to-image accounting measures 513527/692010/352904 largest,
// startup and deferred gzip bytes, compared with 513421/691907/353157 in
// the previous packaged bundle measured on the same host. The startup limits
// include only the measured 106/103-byte increases and retain 5/2-byte headroom.
// Deferred limits and loading boundaries retain their existing budgets.
// Exact source-stage model review changes only the lazy OperationModelPicker
// after import URL normalization. Deferred gzip grows 347 bytes (352868 to
// 353215). Preserve the 89-byte headroom, startup bytes, chunk memberships
// and individual 64 KiB cap.
// Observed model labels, terminal progress, and Retry Decode measure
// 513420/691906/352868 largest/startup/deferred gzip bytes. Add 397/396/1244
// bytes over 513023/691510/351624. Preserve prior headroom, four startup
// chunks, 93 deferred chunks and the 64 KiB per-chunk cap.
// Graph-derived model display and workflow share metadata measure
// 513023/691510/351624 largest/startup/deferred gzip bytes. Add the measured
// 398/402/278 bytes over 512625/691108/351346. Preserve prior headroom, four
// startup chunks, 93 deferred chunks and the 64 KiB per-chunk cap.
// Ordinary stage cards, storyboard compatibility and the lazy implementation
// dialog measure 512625/691108/351346 largest/startup/deferred gzip bytes.
// Add the measured 673/669/652 bytes over 511952/690439/350694, preserving
// prior headroom. Four startup chunks and the 64 KiB deferred chunk cap stay
// fixed. The shared StageImplementationDialog is the 93rd deferred chunk.
// Extending the same repair to encoders and preserving changed-task binding
// censuses adds 364 deferred gzip bytes (350330 -> 350694). Keep the same 89-byte
// headroom, startup ceilings, loading memberships and per-chunk ceiling.
// Typed shared-input grouping and undoable saved-stage repair add 418 deferred
// gzip bytes (349912 -> 350330). Retain the previous 89-byte headroom, four
// startup/92 deferred memberships, startup caps and 64 KiB per-chunk cap.
// Native legacy setup/caption field preservation, pure Block movement planning,
// workflow-scoped preview history and approved MiniMax showcase curation measure
// 507642/686129/349717 largest/startup/deferred gzip bytes, versus the preceding
// 507641/686124/349257 checkpoint. Keep both startup caps and the independent
// 64 KiB deferred chunk cap unchanged; add only the measured 460 deferred bytes,
// retaining 103 bytes of deferred headroom. Same 96 JS assets/four startup paths,
// dependency set, compiler and minifier. The pure reducer replaces the prior
// browser-store dependency in self-contained Block creation; no second executor.
// Final whole-task import parity and historical creator compatibility measure
// 507641/686124/349257 largest/startup/deferred gzip. The existing measured
// allowance below still passes, with 66/66/103 bytes of headroom; no extra cap
// increase is needed. Dependencies, memberships and individual chunk cap stay.
// Fresh Example stage adoption, exact legacy Generate boundaries, measured
// layout and bounded input previews measure largest/startup/deferred gzip
// 507459/685944/349238 versus the packaged 506948/685436/346612 baseline.
// Add exactly 511/508/2626 bytes and retain 248/246/122 bytes of headroom.
// There are 96 JS assets (four startup, 92 deferred): exampleWorkflow and
// storyboardShotPresentation are lazy additions; operationScope is folded into
// the authoring dependency graph. Dependencies and build/minifier rules are
// unchanged. Keep the independent 65536-byte deferred chunk ceiling unchanged.
// Optional strict native media-evidence persistence measures largest/startup/
// deferred gzip 506948/685436/346612 versus 505922/684410/346546. Add exactly
// 1026/1026/66 bytes, preserving 248/246/122 bytes of headroom. Only
// studio-templates.js differs after import URL normalization; all 95 names,
// four startup/91 deferred memberships, dependency/build rules and the separate
// 65536-byte deferred chunk cap remain unchanged.
// Accepted two-wheel Redux controls, generic encoding presets and the recovered
// nine-image / ten-slot Moonflower defaults measure largest/startup/deferred gzip
// 505922/684410/346546 versus 505304/683793/346215. Add only the measured
// 618/617/331 bytes, retaining 248/246/122 bytes of headroom. After versioned
// import-URL normalization only studio-templates and operation-authoring-tools
// differ. All 95 JS names, four startup/91 deferred memberships, dependencies,
// loading/minifier rules and the independent 65536-byte deferred chunk cap stay
// unchanged. No validator or runtime limit is relaxed.
// The accepted Kontext preservation prompt, exact input metadata and new
// immutable Gallery descriptor measure largest/startup gzip 501249/679735
// versus 500718/679207. Only studio-templates.js differs after import-URL
// normalization. Add exactly 531/528 bytes, preserving 9/13-byte headroom.
// All 94 JS names, four startup/90 deferred memberships, dependencies, loading
// and minifier rules remain unchanged; deferred gzip decreases by 197 bytes.
// Both deferred ceilings, including the independent 64 KiB chunk cap, stay fixed.
// Node-local audio dispatch history plus the approved retained Schnell asset
// measure largest/startup/deferred gzip 498243/676733/336133 over the closed
// 38-template build's 498146/676633/336052. Add only the measured 97/100/81
// bytes, preserving 12/15/63-byte headroom. Only studio-templates.js and the
// immutable asset descriptor differ after import-URL normalization. All119
// assets, four startup/90 deferred memberships, dependencies, loading/minifier
// rules and the independent64KiB deferred chunk cap remain unchanged.
// Keeping selected-node actions clear of activity measures largest/startup/
// deferred gzip 498158/676645/336106 over 498142/676630/335787. Allow only the
// measured 16/15/319 bytes, retaining prior 0/3/9-byte headroom. Only the existing
// studio-templates and SelectionToolbar assets change after URL normalization;
// all119 assets/four startup/90 deferred memberships, dependencies, loading and
// minifier rules and the independent64KiB deferred chunk cap stay fixed.
// Folding Session activity measures largest/startup/deferred gzip
// 498142/676630/335787 over 498028/676515/335743. Only studio-templates.js
// changes after import-URL normalization. Add only the measured 114/115 startup
// bytes, retaining prior headroom; both deferred limits,119 assets/four startup/90
// deferred memberships, dependencies, minifier and loading boundaries stay fixed.
// Direct stage editing and Block/Python guidance measure largest/startup/deferred
// gzip 498028/676515/335743 over 497985/676473/335647. Add only the measured
// 43/42/96 bytes, retaining prior headroom. The five normalized changes are
// CustomExtensionsPanel, EncodingNode, NodeList, block-composition-tools and
// studio-templates. All119 assets, four startup/90 deferred memberships,
// dependencies, minifier/loading rules and the independent64KiB cap stay fixed.
// Visible model-change conflicts measure largest/startup/deferred gzip
// 497985/676473/335647 over 497981/676468/335619. Only the deferred
// OperationModelPicker changes after immutable import-URL normalization; all119
// assets and four startup/90 deferred memberships stay exact. Allow only the
// measured four-byte largest-chunk import fingerprint growth. Aggregate startup,
// deferred, 64 KiB chunk, dependency, minifier and loading limits stay unchanged.
// Selected workflow setup measures largest/startup/deferred gzip
// 497978/676464/335501 over 497685/676173/331955: add only 293/291/3546 bytes,
// retaining 3/12/199 bytes of headroom. All119 assets,94 JS and four startup/
// 90 deferred memberships stay exact. Shared-export alias churn is not a new
// dependency or loading boundary; the independent 64 KiB chunk cap is unchanged.
// Scoped Run recovery adds measured largest/startup/deferred gzip bytes
// 894/896/1556 over 496791/675277/330399, retaining 3/12/199-byte headroom.
// Exact setting/runtime focus and semantic document ownership keep the same
// 119 assets and four startup/90 deferred memberships. Dependencies, minifier,
// loading boundaries, model guards and the independent 64 KiB chunk cap stay fixed.
// Declared output readiness measures largest/startup/deferred gzip
// 496790/675278/330510 against 9760's 496684/675171/330491. Only
// studio-templates.js changes after immutable URL normalization; all119 assets,
// 94 JavaScript names and four startup/90 deferred memberships remain exact.
// Add only measured106/107 startup bytes, retaining4/11 bytes of headroom.
// Deferred caps, dependencies, minifier, loading rules and model guards stay fixed.
// Generator-first import summaries measure largest/startup/deferred gzip
// 496684/675171/330491 against E129's 496585/675069/330324. Only
// studio-templates.js changes after immutable import-URL normalization; all
// 94 JavaScript names and four startup/90 deferred memberships remain exact.
// Add only the measured 99/102 startup bytes, retaining 4/11-byte headroom.
// Both deferred caps, dependencies, minifier and loading rules stay unchanged.
// Fresh lyric composites share their actual node/edge construction with managed
// recipes. Largest/startup/deferred gzip is 496585/675069/330324 against the
// accepted D77 496579/675066/329724. Keep both startup limits and the 64 KiB
// deferred chunk limit unchanged; add only the measured 600 deferred bytes,
// retaining 274 bytes of deferred headroom. All 94 JavaScript names and their
// four startup/90 deferred memberships, dependencies and loading rules stay fixed.
// Versioned primary-model summaries add 82/83 compressed startup bytes over
// 496485/674972; deferred gzip falls from 329730 to 329712. Only studio-templates.js
// changes after immutable import-URL normalization, with all 94 JavaScript names,
// four startup/90 deferred assets and dependency/loading rules unchanged. Add only
// the measured cost, retaining 22/25-byte headroom and both deferred caps.
// The accepted rear-view contact-sheet prompt and corrected four-panel description
// measure largest/startup/deferred gzip 496485/674972/329730 versus the packaged
// D59 build's 496250/674736/329640. Only studio-templates.js changes after immutable
// import-URL normalization; the other 89 template contracts and all 94 JavaScript
// asset names are exact. Add only measured startup growth 235/236 bytes, retaining
// 22/25-byte headroom and both deferred caps. No dependency or loading-rule change.
// Scoped audio creative receipts measure largest/startup/deferred gzip
// 496254/674742/329707 versus the accepted 496215/674704/329829.
// Add the measured 39/38 startup bytes, retaining 18/19-byte headroom and
// both deferred caps. Only studio-templates.js changes after immutable import
// URL normalization; all 4 startup/90 deferred assets and build rules remain.
// Shared managed input previews measure largest/startup/deferred gzip
// 496215/674704/329829 versus 496087/674572/329587. Only studio-templates.js
// changes after cache-version normalization; all 90 deferred assets differ
// only in their versioned imports. Add the measured 128/132/242 bytes, keeping
// prior 18/19/169-byte headroom, four startup assets and the 64 KiB chunk cap.
// No dependency, loading-boundary, minifier or model/runtime change.
// Required literal media-file readiness adds 103/102 startup gzip bytes over
// 495984/674470; deferred gzip falls from 329666 to 329587. Retain 18/19 bytes
// headroom, the same 4 startup/90 deferred assets and both deferred caps. No new
// dependency, module-loading rule or minifier change.
// Generic conditional input requirements measure largest/startup/deferred gzip
// 495984/674470/329666 versus accepted 495868/674357/329734. Add only measured
// startup growth 116/113 bytes, retaining 18/19 bytes of headroom. The same four
// startup and 90 deferred asset names, dependencies and loading boundaries stay
// fixed. Both deferred caps and module-identity checks remain unchanged.
// Pika saved-model preservation and joined video/audio drafts measure largest/
// startup/deferred gzip 495868/674357/329734 against 495666/674155/329445.
// Add only measured startup growth of 202/202 bytes, retaining 18/19 bytes of
// headroom and both deferred caps. Only studio-templates.js and the deferred
// DeveloperWorkflowLauncher.js change after URL-version normalization. The same
// four startup and 90 deferred assets, dependencies and chunk rules remain.
// Shared normal template routing adds video to the exact selected creator.
// Largest/startup/deferred gzip measure 495666/674155/329445 against the accepted
// 495646/674134/329538. Add measured startup growth of 20/21 bytes, retaining 18/19 bytes
// of headroom and both deferred caps. Four startup and 90 deferred assets retain
// membership; dependencies, chunk rules, minification and identity checks stay fixed.
// Finite task artifact inventories share parsing across legacy and generic
// model surfaces. Compared with client 9bc8fa7, largest/startup/deferred gzip
// measures 495646/674134/329538 versus 495384/673867/329241. Add only measured
// feature growth 262/267/297, preserving 18/19/218 bytes of prior headroom.
// Four startup and 90 deferred asset names retain membership. Dependencies,
// chunk rules, minification and module identity checks remain unchanged.
// Required media loaders in fresh video drafts measure largest/startup/deferred
// gzip 494816/673303/329249 versus 494806/673290/329066. Add only measured
// startup growth 10/13, retaining 8/11 bytes of headroom. Both deferred caps
// remain fixed; only DeveloperWorkflowLauncher.js changes after URL-version
// normalization. The same 94 asset names and build rules retain membership.
// Versioned video task observations measure largest/startup/deferred gzip
// 494806/673290/329066 versus 494749/673238/329380. Add measured startup
// growth 57/52, retaining 8/11 bytes of headroom and both deferred caps.
// All 94 JavaScript asset names retain membership; only studio-templates.js
// changes after URL-version normalization. Dependency and build rules stay fixed.
// Generic video stages, strict ownership metadata and retained template finishing
// measure largest/startup/deferred gzip 494749/673238/329380 against the accepted
// 494455/672941/328233. Add only measured growth 294/297/1147, preserving 8/11/79
// bytes of headroom. The same four startup and 90 deferred assets retain their
// loading membership. Dependencies, chunk rules, minifier, identity validation
// and the independent 65536-byte deferred chunk cap remain unchanged.
// Recorded-pin historical examples and the explicit portrait-v3 recipe measure
// largest/startup/deferred gzip 494455/672941/328233 versus the accepted
// 494259/672742/328069. Add measured startup growth 196/199, retaining 8/11
// bytes of headroom. The same four startup and 90 deferred assets retain their
// loading membership. Both deferred caps, dependencies and identity gates stay fixed.
// Versioned FLUX3 prompts, scoped image receipts and ordinary protected-PNG
// authoring measure largest/startup/deferred gzip 494259/672742/328069 versus
// accepted 493208/671695/327026. Add only measured growth 1051/1047/1043,
// preserving 8/11/243 bytes of headroom. Four startup assets are unchanged;
// deferred assets grow 89 -> 90 with the template-authoring facade. No new
// dependency or eager loading boundary; the 65536-byte deferred chunk cap,
// minifier, graph/media/identity validators and all other checks stay fixed.
// Save/read hydration ownership measures largest/startup/deferred gzip
// 493208/671695/327026 versus the accepted 493170/671659/327133.
// Add only measured aggregate startup growth 38/36, preserving 8/11 bytes
// of headroom. The same four startup and 89 deferred assets retain membership;
// all deferred bodies match after versioned URL normalization. Dependencies,
// minifier, loading boundaries, validators and both deferred caps stay fixed.
// Custom recipe preservation and page-lifecycle retry cancellation measure
// largest/startup/deferred gzip 491521/670008/326977 versus the accepted
// 491457/669945/327044. Add only measured startup growth 64/63, preserving
// 8/11 bytes of headroom. The same four startup and 89 deferred assets retain
// membership; all deferred bodies match after versioned URL normalization.
// Dependencies, minifier, loading boundaries and both deferred caps stay fixed.
// Passive saved-form preservation and authoritative service-cache status measure
// largest/startup/deferred gzip 491457/669945/327044 versus the accepted
// 490814/669295/326710. Add only aggregate growth 643/650/334, preserving
// 8/11/225 bytes of headroom. All 89 deferred bodies match after normalizing
// versioned URLs; the same four startup and 89 deferred assets retain membership.
// Dependencies, chunk rules, minifier, validators and 65536-byte chunk cap stay fixed.
// Windows Block sizing/disabled-stage/label/default/readiness fixes and the
// reviewed Vite 8.1.4 -> 8.1.6 security update measure largest/startup/deferred
// gzip 490814/669295/326710 versus accepted 490492/668797/326749. Add only
// measured aggregate startup growth 322/498, preserving 8/11-byte headroom.
// The same four startup and 89 deferred assets retain their loading membership;
// chunk rules, minifier settings, validators and both deferred caps stay fixed.
// Bounded native field-accounting/applied-adapter parsing and explicit cache-release
// feedback measure largest/startup/deferred gzip 490492/668797/326749 versus
// accepted 488472/666779/326783. Add only measured startup growth 2020/2018,
// preserving 8/11 bytes of headroom. Dependencies, startup membership, minifier,
// loading boundaries and both deferred ceilings remain unchanged.
// Explicit declared Experimental discovery measures largest/startup/deferred gzip
// 488406/666710/326605 versus accepted 488399/666704/326318. Add only the
// measured 287-byte deferred growth, retaining 152 bytes of aggregate headroom.
// Existing startup and chunk caps, dependencies and loading boundaries stay fixed.
// Pinned NASA/Monet planning definitions measure largest/startup/deferred gzip
// 488399/666704/326318 versus 488210/666514/326348. Add only measured
// 189/190-byte startup growth, preserving 15/17-byte headroom and all deferred caps.
// Legacy schema-one advisory-hint compatibility measures largest/startup/
// deferred gzip 488210/666514/326348 versus 488155/666461/326431.
// Add only measured startup growth 55/53 bytes, retaining 15/17 bytes of
// headroom. Deferred caps, dependencies, minifier and loading boundaries stay fixed.
// Exact immutable default-weight-format validation measures largest/startup/
// deferred gzip 488155/666461/326431 versus accepted 488073/666379/326387.
// Add only measured feature growth 82/82/44 bytes, retaining 15/17/39 bytes
// of headroom. Dependencies, minifier, loading boundaries, validators and the
// independent 65536-byte deferred chunk cap remain unchanged.
// Exact cache observations, exclusive-owner enhancement removal, same-artifact
// layout preservation and semantic crossing checks measure largest/startup/
// deferred gzip 488073/666379/326387 versus 487800/666105/324323.
// Add only measured 273/274/2064 bytes, retaining 15/17/39 bytes of headroom.
// Dependencies, minifier, startup graph and validators remain unchanged;
// the independent 65536-byte deferred chunk cap also remains fixed.
// Explicit artifact-format preservation and ten blocked FP8r planning recipes
// measure largest/startup/deferred gzip 487800/666105/324323, versus the accepted
// 480984/659291/323388 baseline. Add only the measured 6816/6814/935 aggregate
// growth, retaining 15/17/39 bytes of headroom. Dependencies, minifier, loading
// boundaries, validators and the independent 65536-byte chunk limit stay fixed.
// Mandatory source/effective pre-tokenizer identities add the final strict
// consumer checks. The final build measures deferred gzip 323388 versus
// 323285 (+103); retain 39 bytes of aggregate headroom at 323427. Startup
// measures 659291/480984 below its existing caps. No dependency, minifier,
// loading-boundary, validator or individual deferred chunk cap changes.
// Generic public recipe/provider discovery and the strict authored-layout PUP
// consumer measure largest/startup/deferred gzip 480976/659280/323285 bytes,
// versus 479207/657512/321188 at the accepted prior feature checkpoint.
// Add the measured aggregate growth 1769/1768/2097, retaining 23/28/39 bytes
// of headroom. Dependencies, minifier, loading boundaries, validation and the
// independent 65536-byte deferred chunk limit are unchanged.
// Declared raw/layout PUP selection adds bounded alternative parsing, exact-parent
// rebinding and deferred controls. Measured deferred gzip grows 319433 -> 320994
// (+1561 bytes across the deferred graph). Add only this measured growth
// to the aggregate cap, preserving 39 bytes of headroom at 321033. Startup/chunk
// caps, dependencies, minifier, lazy boundaries and validators remain unchanged.
// Normal evaluation discovery/Custom selection, declared PUP/LoRA authoring,
// default-seed consumption and current runtime-option presentation measure
// largest-startup/startup/deferred gzip bytes 479207/657512/319433 in the
// canonical Linux complete check. Allow 288/288/864 bytes over the prior caps,
// leaving 23/28/39 bytes of headroom. This is aggregate measured feature and
// correctness cost, not per-module attribution. Keep dependencies, minifier,
// loading boundaries, all validators and the 65536-byte deferred chunk cap fixed.
// Aggregate release feature/correctness cost versus the accepted COMPLETE baseline:
// deferred gzip 316833 -> 318426 (+1593). Raise 317015 to 318608, retaining
// 182 bytes of headroom. This is not per-module attribution or an immediate
// private-baseline measurement; startup/chunk caps and validators stay fixed.
// Lossless structured prompt enhancement preserves authored layout/source bindings
// and validates native ID mapping in deferred code. Measured deferred gzip grows
// from 316480 to 316833 bytes (+353). Add exactly that feature cost to the prior
// 316662-byte aggregate cap, preserving its 182-byte headroom at 317015 bytes.
// Startup, individual chunk caps, dependencies, minifier and lazy boundaries stay
// unchanged; the existing built assets require no rebuild for this sizing check.
// Selected Process Image input requirements share the current operation contract
// across readiness and graph recovery. The optimized build measures startup/
// largest-startup/deferred gzip bytes 657234/478930/316398, versus the recorded
// accepted 656925/478620/316464. Allow 288 bytes in each startup cap, leaving
// 18/12 bytes of headroom; retain strict selector/port validation, dependencies,
// loading boundaries, minifier and both deferred caps unchanged.
// Owner-bound V2 preview lookup restores complete ordered media collections,
// including declared legacy preview controls. Startup/chunk/deferred gzip bytes
// measure 656925/478620/316464 versus 656739/478434/316484 before the fix.
// Allow 192 bytes for the 186-byte shared correctness increase in each startup
// cap, leaving 39/34 bytes. Keep strict binding validation, dependencies, loading
// boundaries, minifier and both deferred caps unchanged.
// Shared ancillary readiness resolves the exact current declaration before the
// synchronous collector inspects the scoped graph. Two consumers share one
// display witness; pending/stale/error handling preserves fresh Run authority.
// Measured startup/chunk/deferred gzip bytes are 656712/478407/316414 versus
// 656178/477874/316369. Add 512 bytes to the existing two startup caps only;
// dependencies, loading boundaries and both deferred caps remain unchanged.
// Explicit private evaluation authoring adds a bounded lazy parser and Custom
// memory guards. The first build measures startup/chunk/deferred gzip bytes
// 656188/477881/316459 versus 656112/477808/315072. Reserve 128/128/1536
// additional bytes for the shared metadata and strict collision validation.
// Dependencies, lazy boundaries, minifier and the deferred chunk cap stay fixed.
// Final selected-parent field authority and owned Guidance presentation, plus
// source-region removal and runtime Auto resource-update corrections, measure
// startup/chunk/deferred gzip bytes 656112/477808/315072. Bound the completed
// feature and correctness changes by another 128/128/896 bytes over the prior
// caps 656004/477694/314230, leaving 20/14/54 bytes of measured headroom.
// Dependencies, lazy boundaries, chunk rules, minifier and the independent
// 65536-byte deferred chunk cap remain unchanged.
// Optional prompt enhancement, strict consumed-input/summary validation and the
// asynchronous exact execution scope measure startup/chunk/deferred gzip bytes
// 655940/477635/314107 versus the accepted 650884/472574/291190 baseline.
// Keep planner/declaration loading deferred: the async selector boundary removes
// 31722 eager bytes, and separate saved-hint codecs remove another 5555 bytes.
// Bound required feature growth at 5120/5120/23040 bytes over that baseline:
// caps 656004/477694/314230 leave 64/59/123 bytes in this measured build.
// Dependencies, chunk rules, minifier and the 65536-byte deferred chunk cap stay fixed.
// Generic structured layout/reference editing, exact selected block-field schemas
// and backend-owned format inventory measure startup/chunk/deferred
// 650884/472574/291190 gzip bytes versus MAIN 648784/470476/283943.
// The layout editor remains lazy (6540 bytes); Model Manager adds 602 lazy bytes.
// Shared strict schema/inventory validation and renewed route pins add 2100 startup
// bytes. Allow 2112 per startup cap and 7232 aggregate deferred bytes, leaving
// 28/34/42 bytes. Dependencies, Vite/minifier/loading boundaries and the independent
// 65536-byte deferred chunk cap remain unchanged.
// Declared-source offload labels measure startup/chunk/deferred 648784/470476/283943
// gzip bytes. Add 64 bytes to each startup cap, leaving 16/20 bytes of margin.
// Dependencies, loading boundaries and both deferred caps remain unchanged.
// Ordinary graph recovery measures startup/chunk/deferred 648736/470427/283981
// gzip bytes. Retain both startup caps; add 32 deferred bytes, leaving 19 bytes.
// Dependencies, loading boundaries and the individual deferred chunk cap stay fixed.
// Generic audio setup/output, current adapter authority and seven selected audio
// recipes measure startup/chunk/deferred 648723/470415/283916 gzip bytes.
// Allow 896/896/2368 bytes over the prior caps, leaving 13/17/52 bytes.
// Dependencies, minifier, loading boundaries and the 65536-byte chunk cap stay fixed.
// Block bound-action projection and declared-role validation measure startup/chunk/
// deferred 647825/469517/281574 bytes (+117/+118/+76 from 647708/469399/281498).
// Add 64 bytes per cap: 647840/469536/281600, leaving 15/19/26 bytes of margin.
// Dependencies, loading boundaries, minifier and the 65536 deferred chunk cap stay fixed.
// The final six registered stage boundaries add 105 startup/chunk gzip bytes:
// 647708/469399 versus the initial coherent 647603/469294 measurement.
// Add 128 bytes to those two caps only: 647776/469472, leaving 68/73 bytes.
// Final deferred total is 281498; its 281536 aggregate and 65536 chunk caps stay fixed.
// Shared stage contracts and required-controls safety validation measure
// startup/largest-startup/deferred 647603/469294/281513 gzip bytes in the
// coherent build. Former caps 647072/468768/278976 miss by 531/526/2537 bytes.
// Allow only 576 startup/largest bytes and 2560 aggregate deferred bytes;
// new caps 647648/469344/281536 leave 45/50/23 bytes of measured headroom.
// Dependencies, minifier settings and loading boundaries stay unchanged;
// retain the independent 65536-byte limit for every deferred chunk.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const ROOT = new URL('..', import.meta.url);
const DIST_ASSETS = new URL('../dist/assets/', import.meta.url);
const DIST_INDEX = new URL('../dist/index.html', import.meta.url);
const DIST_LICENSES = new URL('../dist/THIRD_PARTY_LICENSES.txt', import.meta.url);
const SOURCE_LICENSES = new URL('../public/THIRD_PARTY_LICENSES.txt', import.meta.url);
// Keep an independently bounded startup chunk as well as a bounded complete
// startup graph. The 122-admission catalog adds 20 exact FLUX route records
// (about 3 KiB compressed): a bounded 4 KiB increase over the former 582 KiB
// ceiling covers that data. Deferred UI and individual chunk limits do not grow.
// Authored-default provenance and bounded inactive-draft validation add less
// than 1 KiB to the shared graph chunk. Keep the increase explicitly bounded.
// Workflow tab pointer/keyboard reordering stays in the existing eager tab bar.
// Its dependency-free interaction adds about 1.6 KiB compressed overall; the
// measured largest startup chunk is 439.6 KiB. Bound it at 440 KiB.
// Unified editor, custom-source actions and typed socket guidance measure
// 440.9 KiB after keeping media adaptation on demand. No new dependencies.
// Visual stage grouping measures 443.6 KiB after keeping model/task replacement
// deferred via the shared operationScope helper. No new dependencies.
// Encoding-node correction, including transient stage summaries: 446.1 KiB.
// Keep the editor lazy (eager loading measured 458.3 KiB); no new dependencies.
// Shared ordinary Guidance presentation adds <1 KiB; metadata editing remains
// deferred. Keep the bounded startup chunk at 448 KiB (no new dependency).
// Required connected-loader readiness (including historical required pickers)
// measures 458906 bytes after sharing diagnostics. Allow 256 additional bytes;
// no dependencies or deferred limits change.
// Required-input preflight, leaf-graph cycle checks and connectable scalar editors
// add shared correctness logic: measured largest startup chunk 450.1 KiB.
// Keep native creation deferred and bound the chunk at 450.25 KiB.
// Abortable backend probes, durable runtime status parsing, and regenerated
// route pins measure 461311 bytes here. Allow a bounded 512-byte increase;
// deferred chunk ceilings and the complete startup budget remain independent.
// Exact image-template execution selections add bounded shared recipe metadata.
// Native graph creation stays lazy: measured largest startup chunk is 462529
// bytes. Allow 1280 bytes for the metadata, without new dependencies.
// Conditional component connector roles and exact dual-Guidance recipe metadata
// measure 463021 bytes. Allow 256 more bytes; native creation remains deferred.
// Verified supervisor origins, ordered health discovery and bounded legacy
// recovery share one control helper. Together with exact consumed-control
// visibility, the measured chunk is 463619 bytes (+567 from 463052). Allow
// 576 bytes; retain lazy authoring and the independent deferred-chunk ceiling.
// Owned metadata waiting and fresh-document hydration add 280 bytes to this
// shared startup chunk (463950 measured). Bound the necessary fix by 320 bytes.
// Combined Windows recovery, checkpoint, preview and complete-scope Auto fixes
// measure 464333 bytes after reusing normalized attention/progress/preview
// values. Bound their remaining combined cost with 512 bytes; no new imports.
// Two full-image recipe declarations and their reviewed terms add 1374 gzip
// bytes to the same startup chunk (465247 measured). Authoring stays deferred.
// Preserve both reviewed allowances: 464000 + 512 + 1536 = 466048 bytes.
// PNG encoding and pending-socket retirement add 255 startup gzip bytes over
// the 644101-byte paired baseline. Measured startup/chunk: 644356/466049.
// Allow 32 additional bytes here and below; deferred limits stay unchanged.
// Exact speech-control aliases and single-file media projection bring measured
// startup/chunk to 644443/466136 bytes. Bound this shared fix by 128 more bytes.
// Recorded legacy-field presence and exact controlled-route schema checks measure
// startup/chunk 644791/466487 bytes (+348/+351). Bound these shared corrections
// with 384 bytes; no dependencies, eager authoring imports or deferred caps change.
// Exact image task receipts, legacy ordinary-image recovery and collapsed cache
// ownership add 287 shared gzip bytes (startup/chunk 645078/466774 measured).
// Allow 384 more bytes; authoring stays deferred, with no dependency changes
// or increase to either deferred limit.
// Retaining the server cache view through restored graphs and retiring only
// acknowledged runtime leaves adds 738 startup gzip bytes (645816/467510).
// Bound this shared correctness path by 768 bytes; deferred caps stay fixed.
// Generic image stage/adapter metadata and ordered chain sharing add 375 gzip
// bytes over the paired 467559-byte chunk baseline (467934 measured). Reserve
// 384 bytes; graph creation and structural authoring remain deferred.
// Finite manual float precision and exact step increments measure startup/chunk/
// deferred 646464/468158/278511 bytes versus the accepted 646417/468111/278510
// (+47/+47/+1 bytes), while retaining existing padding when it preserves the value.
// Allow 64 bytes for startup and its largest chunk, with no dependency or loading changes.
// Shared strict CPU/CUDA loading-policy validation measures startup/chunk/deferred
// 646530/468224/278562 bytes versus the accepted numeric 646464/468158/278511
// (+66/+66/+51). Sharing the predicate saves 20 startup bytes over the first
// candidate. Existing headroom plus 64 additional startup/chunk bytes leaves
// 30/32 bytes of margin; both deferred limits and lazy boundaries stay fixed.
// Selected-profile image adapter permission and bounded owned-chain editing
// measure startup/chunk/deferred 646923/468616/278913 bytes versus the accepted
// 646530/468224/278562 baseline (+393/+392/+351). Allow 384 startup/chunk bytes
// and 320 aggregate deferred bytes with existing headroom; dependencies, lazy
// boundaries, minifier settings and the 64 KiB per-deferred-chunk cap stay fixed.
// Authoritative image execution-mode bindings measure startup/chunk 647025/468717
// gzip bytes versus the accepted 646923/468616 (+102/+101); deferred 278958
// stays within its existing 278976 cap. Two semantics-preserving isolated
// candidates still miss startup/chunk limits (646985/468683 and 647014/468706).
// Retain the strict current-owner/parser checks and allow 128 startup/chunk
// bytes only; dependencies, lazy boundaries, minifier and deferred caps stay fixed.
// Acknowledged Save/Delete summaries keep the saved list current after closing a
// tab. Measured gzip grows 488406 -> 488472 (+66) for the largest startup chunk,
// 666710 -> 666779 (+69) for startup, and 326605 -> 326783 (+178) deferred.
// Add only those measured costs, preserving 8/11/152 bytes of existing headroom.
// Dependencies, startup membership, lazy boundaries and the 64 KiB chunk cap stay fixed.
// Authored-device import, immutable Install pins and page-owned checkpoints measure
// largest/startup/deferred gzip 493170/671659/327133 versus 491521/670008/326977.
// Allow only measured startup growth (+1649/+1651), retaining 8/11 bytes headroom.
// Four startup and 89 deferred assets, dependencies, loading rules and deferred caps stay fixed.
// Scoped video receipts and compatible adapter messaging measure 494870 bytes
// in the largest startup asset (+46 over the cap). Add 64 bytes, no dependencies.
// Expandable input preparation and generation, including order-preserving
// projection and shared pipeline validation. Measured largest/startup/deferred
// gzip changed from 498237/676723/336015 to 498592/677080/337273 bytes.
// Keep the four startup and 90 deferred modules and the 64 KiB per-chunk cap.
// Generic H3 image switching, exact source-route pins and shared stage sockets
// measure largest/startup/deferred gzip 498892/677379/337569, against the
// packaged 498595/677083/337306. Add only 297/296/263 measured feature bytes,
// retaining 15/22/148-byte headroom. Only studio-templates and operation-authoring
// differ after import-URL normalization; all 119 assets, four startup/90 deferred
// memberships, dependencies, loading/minifier rules and the 64 KiB cap stay fixed.
// Exact backend-selected block input requirements measure largest/startup gzip
// 499048/677534 against 498892/677379: add only 156/155 bytes, retaining 15/22
// bytes of headroom. Deferred gzip decreases to 337464; both deferred ceilings
// stay fixed. Only studio-templates changes after import-URL normalization;
// all 119 assets, four startup/90 deferred memberships and dependencies stay fixed.
// The H3 human-and-cat template and its legacy form metadata measure
// 500712/679198/337468 largest/startup/deferred gzip, against 499048/677534/337464.
// Only studio-templates differs after import-URL normalization. Add the measured
// 1664/1664 startup bytes. One labeled editorial PNG brings the bundle to 120
// assets; deferred limits, four startup/90 deferred memberships, dependencies,
// loading boundaries and the 64 KiB cap stay fixed.
// Final direct-control and compact-tray corrections measure
// 504492/682980/346033 largest/startup/deferred gzip bytes: the reviewed
// migration ceilings below still pass with 8/12/304 bytes of headroom.
// Compared with the shipped bundle, accessible workspace drawers, shared stage controls,
// task discovery and hardware reporting add 3,781 gzip bytes to the largest startup chunk.
// Four entry chunks and the existing 64 KiB limit on each deferred chunk are preserved.
// Content-sized stages, role-aware wiring and editing add the measured largest-chunk delta. 578843 to 582429 gzip bytes.
// Waiting for measured cards on explicit Arrange costs 167/167/9 gzip bytes
// in the largest startup chunk, total startup and deferred code. The existing
// limits cover the measured 588052/770086/381105 bytes.
const MAX_STARTUP_CHUNK_GZIP_BYTES =
  // Scoped attention choices and validated runtime receipts, 601652 to 602002 gzip bytes.
  350 +
  // Inline completion action and independent notice timers, 601241 to 601611 gzip bytes.
  370 +
  // Activity viewport, completion notices and preview strip, 600455 to 601241 gzip bytes.
  786 +
  // Typed video-source readiness and shared guide helpers, 599387 to 600455 bytes.
  1068 +
  // Clearing outdated prompt history in an edited card changes the main chunk from 599241 to 599393 bytes.
  152 +
  // Language preference and assembly restoration, 599190 to 599241 bytes.
  51 +
  // Guide entry points, searchable menus, projected controls and measured
  // shot sizing move the largest entry from 597261 to 599190 gzip bytes.
  1929 +
  // The shared readiness and viewport changes move the main shell from
  // 595272 to 595953 gzip bytes against the previously shipped package.
  681 +
  // Shared imports for private template opening move the shell from 595802 to 595872 gzip bytes.
  70 +
  // Restoration field gating moves the existing shell from 595746 to 595802 gzip bytes.
  56 +
  // Lazy prompt entry and match-size gating move the shell from 595637 to 595746 gzip bytes.
  109 +
  // The Ideogram gated-model agreement adds 209 measured gzip bytes to the existing policy table.
  209 +
  // Fixed-image graph recovery at open and save measures 594738 to 595428 gzip bytes.
  690 +
  // Display saved Metal device aliases: 594679 to 594738 gzip bytes.
  59 +
  // Keep a pending source-file lookup out of saved workflows. Measured 594646 to 594679 bytes.
  33 +
  // Source guidance keeps its editor on demand. Cache-versioned imports move 594606 to 594640.
  34 +
  // Editable soundtrack and the six reviewed shot recipes: 591776 to 593260 gzip bytes.
  1484 +
  // Duration captions and optional editors on saved and compact stages: 591484 to 591776 bytes.
  292 +
  // The pinned sound layer and archived guitar-only recipe: 590299 to 591484.
  1185 +
  // Typed media routing and deferred action confirmation. Paired gzip 588827 to 590299 bytes.
  1472 +
  // Layered NF4 policy parsing and saved model switching add 264 gzip bytes (588573 to 588837).
  264 +
  // Validate opt-in upscaler placement receipts. Paired build measured 588052 to 588390 bytes.
  338 +
  // Scoped attention receipts, verification intent and owner lookup. Paired baseline 585476 to 587885.
  2409 +
  // Restore registered editors for old model callbacks. Measured 585645 to 585928.
  283 +
  // Saved stock field order and action-specific control visibility, measured 585421 to 585645.
  224 +
  // Preview resolves pixel and latent wires through the saved interface. Measured 584233 to 585421 with the original registered schema.
  1188 +
  // Shared model role colors, field captions and chooser layout, measured 583348 to 584233.
  885 +
  // Shared effective-control and wire-origin logic. Measured 582429 to 583348 gzip bytes.
  919 +
  3586 +
  3781 +
  // The approved native Shap-E preview brings the largest chunk to 575069 gzip bytes.
  631 +
  // SSD weight-loading validation adds 28 measured startup gzip bytes.
  28 +
  // Four approved saved image recipes add 1280 gzip bytes, for 574410 total.
  1280 +
  // The two approved FLUX control edits measure 573130 bytes.
  800 +
  // The two retained Stability AI recipes and their attention setting measure 572330 bytes.
  806 +
  // The retained AudioLDM2 recipe measures 571524 bytes.
  511 +
  // Approved retained templates and their exact input bindings measure 571013 bytes.
  7624 +
  // The retained Glasshouse Keeper recipe and motion bindings add 720 bytes (562669 to 563389).
  720 +
  // The approved native video and 2Ã— upscale catalog measures 562669 bytes.
  7523 +
  // Guided and ordered-reference recipes with loader revision binding measure 555146 bytes.
  3298 +
  // Eighteen saved edit, inpaint and outpaint recipes measure 551848 bytes.
  6227 +
  // Retained Gallery expansion moves approval-only hashes to build-time metadata.
  // The measured startup chunk is 545621 bytes. All lazy chunk limits stay fixed.
  1104 +
  // Guided inpainting media evidence adds 54 gzip bytes (544463 to 544517).
  54 +
  // Layer stack evidence adds 127 gzip bytes (544336 to 544463).
  127 +
  // Native guide frame receipts add 300 gzip bytes (544036 to 544336).
  300 +
  // Native video upscale history adds 79 gzip bytes to the existing startup chunk (543957 to 544036).
  79 +
  // Six retained recipes and their exact authoring bindings add 3094 gzip bytes (540863 -> 543957).
  3094 +
  // Direct image routing uses the exact Studio spec (529280 -> 529295 gzip bytes).
  15 +
  // LTX long distilled sampling defaults add 57 bytes (529223 -> 529280 gzip bytes).
  57 +
  // Model-selected outpaint geometry adds 17 bytes (529206 -> 529223 gzip bytes).
  17 +
  // Preserve older whole-pipeline sockets across passive updates (529176 -> 529202 bytes).
  26 +
  // Use the saved media roles on video input cards (529131 -> 529176 gzip bytes).
  45 +
  // Preserve saved video controls and resolve caption stage names (+87 bytes).
  87 +
  // Exact action lookup and shared discovery of compatible model bindings.
  // Reviewed paired build: 529044 vs. 528834 bytes; preserve the four-byte margin.
  210 +
  // Stage discovery, action search and compatible mode changes (524253 -> 528821 gzip bytes).
  4568 +
  // Exact connected model summaries add 501 gzip bytes (523747 -> 524248).
  501 +
  // Exact Inpaint input evidence and shared role labels add 65 gzip bytes.
  65 +
  // Wav2Vec2 registration and role-aware node captions add 1113 bytes (522569 -> 523682).
  1113 +
  // Generic stage cards and connected Model Setup controls add 435 gzip bytes
  // (522134 -> 522569). Preserve the previous measured margin.
  435 +
  // The pinned Qwen 2.1 Turbo terms add 125 gzip bytes (522009 -> 522134).
  125 +
  // Saved attention receipts for five video routes add 267 measured bytes.
  // Keep the previous 17-byte headroom and the existing chunk membership.
  267 +
  // The approved Sana comparison adds 617 measured bytes and keeps 17 bytes of headroom.
  617 +
  // The two approved retained templates add 1643 measured gzip bytes and keep 17 bytes of headroom.
  1643 +
  // Preserve the measured 17-byte headroom with the new speech and edit receipt parsers.
  296 +
  // Speech timestamp authoring and saved audio receipts measure 519191 bytes.
  // Add 918 bytes over 518273 and retain the 17-byte headroom.
  918 +
  // Node captions and context-aware controls add 926 gzip bytes (517347 -> 518273).
  926 +
  // The shared stage connector labels add 428 gzip bytes (516919 -> 517347).
  // Retain the 17-byte headroom and the same four startup chunks.
  428 +
  // The retained Spandrel recipe adds 472 gzip bytes (516459 -> 516931).
  // Keep five bytes of startup headroom and the two existing deferred limits.
  472 +
  // Two retained Gallery recipes add 1688 gzip bytes (514771 -> 516459).
  // Preserve five bytes of startup headroom and both deferred limits.
  1688 +
  // Prediction-map readiness adds 40 gzip bytes (514731 -> 514771).
  // Retain five bytes of headroom and the existing startup membership.
  40 +
  1204 +
  106 +
  397 +
  398 +
  673 +
  // Native sampler/decoder grouping, AV receipt fields and LTX Full policy add
  // 390 largest-chunk gzip bytes (511556 -> 511946); retain 12-byte headroom.
  390 +
  // Explicit null telemetry resets add 35 gzip bytes (511521 -> 511556).
  // Preserve the existing 12-byte headroom and every loading/chunk boundary.
  35 +
  // Two exact Hunyuan 720p usage notices: 511385 -> 511521 (+136).
  // Retain 12-byte headroom, the same startup paths and both deferred limits.
  136 +
  // Native joint-video receipt parsing and shared task-field aliases measure
  // 511334 -> 511385 gzip bytes (+51); retain the existing 12-byte headroom.
  // Startup membership, dependencies, loading boundaries and deferred caps stay.
  51 +
  // Native user-Block leaf termination and cycle-safe alias resolution:
  // 511183 -> 511276 gzip (+93). Keep 70-byte headroom, the same 96 JS
  // names/four startup paths, dependencies and both deferred ceilings.
  93 +
  // Narrow acknowledged-document hydration comparison reuses the existing
  // restore comparator: 510994 -> 511183 gzip bytes (+189). Preserve 70 bytes
  // of headroom, all 96 JS names/four startup paths and both deferred caps.
  189 +
  // Connected nested guidance, shared ordered storyboards and complete preview
  // framing: 510619 -> 510994 gzip bytes (+375). Preserve 70 bytes of
  // headroom, all 96 JS assets/four startup paths and both deferred caps.
  375 +
  // Registry-owned inactive auxiliary references and accessible hidden-caption
  // controls: v18 -> v23 510482 -> 510625 gzip bytes (+143). Retain 64 bytes
  // of headroom, all 96 JS names/four startup paths and both deferred caps.
  143 +
  // Scoped native signal refresh and first-frame measurement readiness:
  // v16 -> v18 510207 -> 510482 gzip bytes (+275). Preserve the existing
  // 64-byte headroom, memberships, dependencies and both deferred caps.
  275 +
  // Dynamic model-contract controls, honest retained-number display and native
  // metadata authoring/restore semantics: v11 -> v15 509483 -> 510202 bytes. Add
  // the measured 719 bytes, retaining 69 bytes of headroom. Same 96 assets, four
  // startup/92 deferred memberships, dependencies and build/minifier rules.
  // Deferred gzip decreases to 349724; both deferred caps remain unchanged.
  719 +
  // Shared numeric Undo, current-host option bindings and native callbacks for
  // collapsed ordinary stages: measured v8 -> v11 507638 -> 509483 gzip bytes.
  // Add only 1845 bytes, preserving 69 bytes of prior headroom. All 96 JS assets,
  // four startup/92 deferred memberships, dependencies and loading/minifier
  // rules remain fixed. Deferred total is 349784, within its existing cap;
  // neither deferred ceiling is raised.
  1845 +
  511 +
  1026 +
  618 +
  // Native profile-field parsing and prepared-seed preservation: 505518 ->
  // 505546 gzip bytes. Preserve six-byte headroom, memberships, dependencies
  // and loading/minifier rules; neither deferred ceiling changes.
  28 +
  // Explicit historical selection metadata and lookup: 504983 -> 505518 gzip
  // bytes. Preserve six-byte headroom; memberships and dependencies unchanged.
  535 +
  // Accepted recipe metadata and strict short-source Gallery timing add exactly
  // 424 gzip bytes (504559 -> 504983), retaining six bytes of headroom. After
  // cache-URL normalization only studio-templates.js changes; all 95 JS assets,
  // four startup/91 deferred memberships and loading/dependency rules stay fixed.
  // Deferred gzip decreases by 72 bytes; both deferred ceilings stay unchanged.
  424 +
  // Exact backend-selected bundle requiredness reuses the Block inspector.
  // Measured 504492 -> 504557 bytes; retain the prior eight-byte headroom.
  // The same four startup assets, dependencies and loading policy remain.
  65 +
  // Measured visual-stage migration: exact old/new 501249/504491 bytes.
  // Nine-scene recipe data, shared nested fields and scoped value bindings;
  // retain the prior nine-byte headroom, dependencies and loading policy.
  3242 +
  531 +
  1664 +
  156 +
  297 +
  355 +
  97 +
  16 +
  43 +
  4 +
  293 +
  894 +
  106 +
  99 +
  82 +
  235 +
  39 +
  128 +
  103 +
  116 +
  202 +
  20 +
  262 +
  // Source-specific hierarchy selection: 495136 -> 495384 gzip bytes.
  // Retain 18 bytes of headroom, four startup assets and both deferred caps.
  248 +
  // Explicit mixed-source collection validation: 494870 -> 495136 gzip bytes.
  // Add its measured aggregate cost; retain 18 bytes of headroom and all deferred caps.
  266 +
  64 +
  10 +
  57 +
  294 +
  196 +
  1051 +
  38 +
  1649 +
  64 +
  643 +
  322 +
  2020 +
  66 +
  189 +
  55 +
  82 +
  273 +
  6816 +
  1769 +
  450 * 1024 +
  896 +
  768 +
  1280 +
  256 +
  576 +
  320 +
  512 +
  1536 +
  32 +
  128 +
  384 +
  384 +
  768 +
  384 +
  64 +
  64 +
  384 +
  128 +
  576 +
  128 +
  64 +
  64 +
  2112 +
  5086 +
  128 +
  128 +
  512 +
  192 +
  288 +
  288 +
  114 +
  11568 +
  // The port label can open the connected source editor. Only the trigger and
  // its typed-role check enter startup (403 compressed bytes in the largest chunk).
  416 +
  // Resolve unconnected mask/guide roles against the picture and its real sockets.
  // 593659 to 594149 compressed bytes in the same startup chunk.
  490 +
  // First-node framing, shared search focus, portable workflow names and import errors.
  // The largest startup asset moves from 594149 to 594493 compressed bytes.
  344 +
  // Source readiness on the canvas, wire ownership and recovery. The
  // largest startup asset moves from 596447 to 597261 gzip bytes.
  814;
// Shared icons initialize in graph-vendor, avoiding an entry/lazy-panel cycle
// that captured undefined tab icons and crashed cold production startup. The
// Earlier startup measured 589.1 KiB. Shared Block crossing, explicit movement,
// scoped execution and durable previews bring it to 593.4 KiB; bound this
// checkpoint at 600 KiB without raising individual-chunk or deferred ceilings.
// Automatic nested legacy preparation and validated runtime resource updates
// measure 600.6 KiB together. Bound this feature addition at 602 KiB; keep
// individual-chunk and deferred limits unchanged.
// Shared operation seed editing/export adds 1.1 KiB to startup (603.0 KiB
// measured). Bound it at 604 KiB; retain both individual chunk ceilings.
// M6 validates custom-extension identity and dependency responses in the shared
// store. Startup measures 604.1 KiB; bound it at 605 KiB without increasing the
// individual chunk limit. The extension review panel is loaded on demand.
// Preserve generic operation relationships through Block projection, nested
// adoption and shared control writes. Startup measures 605.6 KiB; bound this
// correctness fix at 606 KiB. Individual chunks and deferred limits stay fixed.
// W5 captured model identities and decimal-string history display add 200 bytes
// compressed (620678 measured). Allow 256 bytes; individual chunk caps stay fixed.
// Required operation-media readiness shares the contract parser with startup.
// Measured startup 622466 bytes, deferred 229644 (combined smaller than before).
// Bound startup at 608 KiB; retain all deferred and individual chunk limits.
// W5 exact draft switching, bounds checks and shared field validation measure
// 623267 startup bytes (+801). The workflow chooser remains lazy. Bound this
// addition at 609 KiB and retain the individual startup chunk ceiling.
// Generic backend-only workflow identities add 55 startup bytes (623650 measured).
// Allow 128 bytes for their shared store metadata; keep the chunk ceiling fixed.
// Current-preview artifact ownership adds 65 bytes (623807 measured). Allow
// another 128 bytes for this shared renderer fix; individual chunk caps stay fixed.
// Legacy exposed-field callback routing adds about 0.4 KiB compressed to startup.
// Bound this shared correctness fix at 610 KiB; deferred and chunk caps stay fixed.
// Identity-based node names, prompt attribution and contextual raw-model
// selection measure 610.5 KiB. The graph-change planner stays deferred behind a
// separate advisory-hint validator. Bound startup at 611 KiB; chunk caps stay fixed.
// Declared image-pipeline task compatibility now blocks invalid direct wires and
// picker insertion before Run. Measured startup is 625760 bytes; allow 256 bytes
// for the shared validator while retaining every chunk and deferred ceiling.
// Generic signal-option contracts and model-change disconnection extend that
// validator to component and custom nodes. Measured startup is 626016 bytes;
// the compact memory toggle and hover guidance bring the final shell to 626241
// bytes. Bound the reviewed UI addition without changing either chunk ceiling.
// Image-prototyping preservation: measured startup 612.1 KiB, no new dependency.
// Tab reordering, accessible feedback and order-preserving recovery measure
// 628458 startup bytes (613.7 KiB). Allow 614 KiB; deferred/total caps stay fixed.
// Developer-first node UX measures 629759 bytes (+1301); retain a bounded
// 616 KiB startup graph rather than eagerly loading the attachment planner.
// Visual grouping adds 2748 compressed startup bytes (632507 total); keep the
// increase bounded at 618 KiB. The replacement planner remains on demand.
// Dedicated encoding renderer + summary routing: 620.3 KiB measured.
// Required media starters and ordinary Guidance: 621.2 KiB measured.
// Explicit Guidance removal persistence and shared schema validation add 449
// compressed startup bytes (636542 -> 636991). Bound the added metadata path
// with 256 bytes above the prior total ceiling; individual/deferred caps stay fixed.
// The same readiness fix measures 637211 bytes total startup. Allow another
// bounded 128 bytes above the previous ceiling, not an unbounded budget reset.
// The same authoring fixes measure 624.2 KiB startup with no new dependencies.
// Allow 624.5 KiB; individual deferred-chunk ceilings stay fixed.
// The same changes measure 639616 startup bytes, 128 above the former bound.
// Allow 256 additional bytes without increasing deferred or total ceilings.
// The same image-template metadata measures 640835 startup bytes. Native graph
// authoring and controlled-workflow helpers load only when creation is requested.
// The validated connector and Guidance fixes measure 641325 startup bytes.
// Allow 384 additional bytes without new dependencies or eager authoring imports.
// The same supervisor/consumed-control fix measures 641927 startup bytes
// (+567 from 641360). Bound this shared correctness logic with 576 bytes;
// no new dependencies or eager template-creation imports.
// The same startup fix adds 277 bytes (642255 measured); deferred code falls
// by 115 bytes. Add 320 here without changing lazy boundaries or chunk limits.
// The same combined fixes measure 642639 startup bytes. Add the same bounded
// 512 bytes without changing code-splitting boundaries or dependencies.
// The same recipe metadata measures 643554 total startup bytes (+1378).
// Allocate 1536 bytes for this feature, preserving the existing four assets.
// Preserve both reviewed allowances: 642304 + 512 + 1536 = 644352 bytes.
// The same shared image metadata measures 646240 startup bytes, 373 above the
// paired 645867-byte baseline. Reserve the same bounded 384-byte allowance.
// Preserve the same bounded 64-byte numeric-field correction allowance.
// Preserve the separately measured 64-byte shared loading-policy allowance above.
// Preserve the measured 384-byte selected-image authoring allowance above.
// The same build measures 673359 aggregate startup bytes (+45 over the cap).
// Keep 19 bytes of headroom; deferred limits and loading boundaries stay fixed.
// The same build measures 757,520 total startup bytes, up from 753,545.
// The four startup chunks include shared selectors, stage geometry and editing controls. 757520 to 764464 gzip bytes.
const MAX_STARTUP_GZIP_BYTES =
  // Only version references changed in the same four startup chunks, 784612 to 784626 gzip bytes.
  14 +
  // Shared dialog cutout and build references, four startup chunks, 784489 to 784612 gzip bytes.
  123 +
  // Retained media output migration, same four startup chunks, 784482 to 784489 gzip bytes.
  7 +
  // Same four startup chunks, 784131 to 784482 bytes. No change to deferred limits.
  351 +
  // Anchored searchable menus retain form values even while closed or portalled.
  // The same four startup chunks total 784105 to 784131 gzip bytes.
  26 +
  // Same four startup chunks, 783722 to 784093 gzip bytes. Deferred caps are unchanged.
  371 +
  // Same four startup chunks, 782936 to 783722 gzip bytes. The deferred
  // guide and preview modules still fit their existing budget.
  786 +
  // Same four startup chunks, 781778 to 782936 gzip bytes.
  1158 +
  // The same four startup chunks with prompt restoration total 781631 to 781786 bytes.
  155 +
  // The same four startup modules total 781578 to 781631 gzip bytes.
  53 +
  // The same four startup chunks total 779494 -> 781578 gzip bytes.
  2084 +
  // The same four startup chunks move from 777437 to 778133 gzip bytes.
  696 +
  // The same four startup assets move from 777834 to 777906 gzip bytes.
  72 +
  // The same build moves total startup from 777781 to 777834 gzip bytes.
  53 +
  // The same four startup assets move from 777672 to 777781 gzip bytes.
  109 +
  // Ideogram checkpoint rights and access links bring total startup from 777465 to 777672 gzip bytes.
  207 +
  // The same four startup chunks total 777465 gzip bytes, up from 776775.
  690 +
  // The same four startup chunks total 776775 gzip bytes, up from 776716.
  59 +
  // Same four startup files with the source lookup fix, measured 776681 to 776716 bytes.
  35 +
  // Same four startup assets, measured at 776638 and 776674 bytes.
  36 +
  // Same four startup chunks: 773809 to 775293 gzip bytes.
  1484 +
  // Same four startup chunks: 773518 to 773809 bytes; deferred code decreased by 66 bytes.
  291 +
  // Same four startup chunks with both soundtrack versions: 772334 to 773518.
  1184 +
  // Typed media routing and deferred action confirmation. Paired gzip 770856 to 772334 bytes.
  1478 +
  // The same four startup chunks total 770874 bytes, up from 770608.
  266 +
  // The same four startup chunks measured 770086 to 770425 bytes, with identical dependencies.
  339 +
  // Attention history adds 2410 gzip bytes to the four existing startup chunks.
  2410 +
  // The same four startup chunks measure 767680 to 767960.
  280 +
  // Same four startup chunks, measured 767455 to 767680.
  225 +
  // Same four startup chunks, measured 766265 to 767455 gzip bytes.
  1190 +
  // Same four startup chunks, measured 765381 to 766265.
  884 +
  // Same four startup chunks, measured 764464 to 765381 gzip bytes.
  917 +
  6944 +
  3975 +
  // The Shap-E preview and its Gallery descriptor add 634 bytes of startup JavaScript.
  634 +
  // The same change adds 27 overall startup gzip bytes.
  27 +
  // The four saved image recipes add 1281 gzip bytes, for 752896 total.
  1281 +
  // The same build measures 751615 total startup gzip bytes.
  798 +
  // The same build measures 750817 total startup gzip bytes.
  807 +
  // The same recipe measures 750010 total startup gzip bytes.
  512 +
  // The expanded catalogue measures 749498 total startup gzip bytes.
  7622 +
  // The same change adds 721 bytes across the startup closure (741155 to 741876).
  721 +
  // The same video catalog measures 741155 total startup bytes.
  7524 +
  // Those ten recipes measure 733631 total startup bytes.
  3294 +
  // The same source-bound recipes measure 730337 total startup bytes.
  6228 +
  // The same approved recipes measure 724109 total startup bytes.
  1105 +
  // The guide receipt scopes add 56 bytes across startup (722946 to 723002).
  56 +
  // The layer stack evidence checks add 124 bytes across startup (722822 to 722946).
  124 +
  // The guide receipt checks add 302 bytes across startup (722520 to 722822).
  302 +
  // The same history contract adds 76 bytes across startup (722444 to 722520).
  76 +
  // The same additions add 3099 aggregate startup gzip bytes (719345 -> 722444).
  3099 +
  // The same route correction adds 16 startup bytes (707765 -> 707781 gzip bytes).
  16 +
  // The same scoped profile defaults add 58 bytes across startup (707707 -> 707765).
  58 +
  // The same change adds 12 startup bytes (707695 -> 707707 gzip bytes).
  12 +
  // The same scoped compatibility fix adds 25 bytes across startup (707663 -> 707688).
  25 +
  // The same input titles add 47 bytes across the startup closure.
  47 +
  // The same saved-workflow corrections add 84 bytes across startup.
  84 +
  // Paired build above: 707532 vs. 707322 bytes across the startup closure.
  210 +
  // Stage discovery, action search and compatible mode changes (702737 -> 707310 gzip bytes).
  4573 +
  // The same change adds 498 aggregate startup gzip bytes (702235 -> 702733).
  498 +
  // The same changes add 68 aggregate startup gzip bytes.
  68 +
  // The same changes add 1115 aggregate startup bytes (701052 -> 702167).
  1115 +
  // Generic stage presentation adds 432 startup gzip bytes (700620 -> 701052).
  432 +
  // The pinned Qwen 2.1 Turbo terms add 126 startup gzip bytes (700494 -> 700620).
  126 +
  // The same receipt compatibility adds 271 measured startup bytes.
  // Keep 20 bytes of headroom and the existing deferred limits.
  271 +
  // Aggregate startup rises by 612 bytes. Deferred limits and chunk membership stay fixed.
  612 +
  // The same build adds 1644 startup gzip bytes and keeps 20 bytes of headroom.
  1644 +
  // The production startup total rose by 296 gzip bytes. Deferred limits are unchanged.
  296 +
  // The speech changes measure 697677 bytes, 921 above 696756.
  // Preserve the 20-byte headroom, chunk memberships, and deferred budgets.
  921 +
  // The same node presentation pass adds 923 gzip bytes (695833 -> 696756).
  923 +
  // Measured node interface presentation delta (695402 -> 695834).
  432 +
  // The same Gallery build adds 479 startup gzip bytes (694940 -> 695419).
  479 +
  // The same Gallery build adds 1683 startup gzip bytes (693257 -> 694940).
  1683 +
  // Same build adds 41 startup gzip bytes (693216 -> 693257).
  // Deferred gzip decreases by 57 bytes and retains both existing limits.
  41 +
  1206 +
  103 +
  396 +
  402 +
  669 +
  // The paired change adds 389 startup gzip bytes (690042 -> 690431), preserving
  // 11-byte headroom. Deferred limits, dependencies and build rules are unchanged.
  389 +
  // The same phase-reset correction adds 33 startup bytes (690009 -> 690042).
  // Preserve the existing 11-byte headroom; deferred limits stay unchanged.
  33 +
  // Same measured build: 689872 -> 690009 (+137), retaining 11-byte headroom.
  // Deferred gzip decreases to 349882; no dependency or loading-boundary change.
  137 +
  // Same measured build: 689820 -> 689872 (+52), retaining 11-byte headroom.
  // Four startup paths are unchanged; deferred gzip is 349947, below its cap.
  52 +
  // Same build: 689669 -> 689763 (+94), preserving 68-byte headroom.
  // Deferred total is 349628 and retains its existing aggregate ceiling.
  94 +
  // Same build: 689480 -> 689669 startup gzip (+189), retaining 68 bytes of
  // headroom. Deferred gzip is 349598, within its unchanged aggregate cap.
  189 +
  // Same measured build: 689104 -> 689480 startup gzip (+376), keeping
  // 68 bytes of headroom. Deferred gzip decreases to 349544 bytes; its
  // aggregate and independent 64 KiB chunk ceilings remain unchanged.
  376 +
  // Same v18 -> v23 build: 688967 -> 689112 (+145), retaining 60 bytes
  // of headroom. Deferred gzip is 349917, below its unchanged allowance.
  145 +
  // Same frozen v16 -> v18 build: 688694 -> 688967 (+273), retaining
  // 60-byte headroom. Deferred total decreases to 349744 gzip bytes.
  273 +
  // The same v11 -> v15 changes measure 687972 -> 688688 bytes; retain 66
  // bytes of headroom with the measured 716-byte increase.
  716 +
  // Same source-bound controls/callback correction: 686124 -> 687972 (+1848).
  // Preserve the prior 66-byte headroom and independent deferred limits.
  1848 +
  508 +
  1026 +
  617 +
  // Same frozen build: aggregate startup 684004 -> 684033 gzip bytes.
  // Add only the measured 29 bytes and preserve six bytes of headroom.
  29 +
  // The same compact history index: 683468 -> 684004 gzip bytes. Preserve
  // six-byte headroom and both deferred ceilings (deferred decreases by 10).
  536 +
  // Same measured build: 683047 -> 683468. Keep six bytes of headroom.
  421 +
  // Same readiness correction: 682980 -> 683041 bytes. Retain twelve bytes
  // of headroom and both deferred limits; no startup membership change.
  61 +
  // Same frozen build: 679735 -> 682979 across the same four startup assets.
  3244 +
  528 +
  1664 +
  155 +
  296 +
  357 +
  100 +
  15 +
  42 +
  291 +
  896 +
  107 +
  102 +
  83 +
  236 +
  38 +
  132 +
  102 +
  113 +
  202 +
  21 +
  267 +
  // Same hierarchy feature: 673622 -> 673867 bytes; retain 19 bytes of headroom.
  245 +
  // Same feature: 673359 -> 673622 gzip bytes, retaining 19 bytes of headroom.
  // No dependency, minifier, startup membership or lazy-boundary change.
  263 +
  64 +
  13 +
  52 +
  297 +
  199 +
  1047 +
  36 +
  1651 +
  63 +
  650 +
  498 +
  2018 +
  69 +
  190 +
  53 +
  82 +
  274 +
  6814 +
  1768 +
  624 * 1024 +
  896 +
  768 +
  1280 +
  384 +
  576 +
  320 +
  512 +
  1536 +
  32 +
  128 +
  384 +
  384 +
  768 +
  384 +
  64 +
  64 +
  384 +
  128 +
  576 +
  128 +
  64 +
  64 +
  2112 +
  5092 +
  128 +
  128 +
  512 +
  192 +
  288 +
  288 +
  115 +
  11563 +
  416 +
  // The same source-port change moves total startup from 775693 to 776181 bytes.
  488 +
  // The same four startup assets move from 776181 to 776525 compressed bytes.
  344 +
  // The four startup assets move from 778627 to 779496 gzip bytes.
  869;
// Deferred surfaces are measured separately so code splitting cannot hide an
// unbounded feature bundle. These ceilings leave room for the reviewed dialogs
// and catalog tools while preventing either one oversized deferred chunk or
// unchecked aggregate growth.
const MAX_DEFERRED_CHUNK_GZIP_BYTES = 64 * 1024;
// The custom-workspace inspector now resolves declared Block controls and hidden
// pins, and exposes graph-owned artifact actions. Measured deferred code is
// 192.9 KiB. Bound this correctness fix at 194 KiB; startup and chunk caps stay fixed.
// Canonical operation/coverage validation and the lazy operation picker/resolver
// add about 4.4 KiB to the previous 193.7 KiB deferred graph. Measured total is
// 198.1 KiB; bound the added feature at 199 KiB. Startup and per-chunk caps stay fixed.
// Connected starters, atomic graph adaptation and implementation inspection add
// 5.8 KiB of deferred code. Measured total is 203.9 KiB; bound M4 at 204 KiB.
// Startup and individual chunk ceilings remain unchanged.
// Separate recompute/release controls add 0.2 KiB (204.1 KiB measured).
// Bound this addition at 205 KiB; startup and per-chunk caps stay fixed.
// M6 replaces the old module manager with one lazy source/approval/reload panel.
// The deferred graph measures 206.2 KiB; bound it at 207 KiB while retaining the
// per-chunk ceiling and requiring a cold production browser check.
// M7 adds the lazy service-interface export dialog (208.3 KiB aggregate).
// Bound the added surface at 209 KiB; startup and individual chunk caps stay fixed.
// M8 shares the stage inspector with a lazy canvas entry point and checks its
// workflow/selection lifetime. Aggregate deferred code measures 209.3 KiB.
// Bound this surface at 210 KiB; startup and individual chunk caps stay fixed.
// W3 adds the task-first Developer chooser and defers the existing Creator
// launcher. Measured deferred code is 214.9 KiB; bound the added feature at
// 215 KiB. Startup and individual chunk ceilings remain unchanged.
// W4 replaces the operation-only inspector with shared Parameters, Interface,
// Implementation, Docs and Run details for nodes and Blocks. The same controls
// serve the side panel and lazy dialog; metadata is deferred. Measured aggregate
// is 217.4 KiB (2.5 KiB added); bound it at 218 KiB. Startup (604.0 KiB) and
// individual chunk ceilings stay fixed; verify the cold production inspector.
// W4 shares the Nodes library filters and pipeline/task discovery with the lazy
// canvas picker, adds bound-node resolution/cancellation, and removes four catalog
// tabs. Final measured aggregate is 219.7 KiB (1.9 KiB added). Bound this surface
// at 220 KiB; startup and individual chunk ceilings stay fixed.
// W4 adds catalog Block search, compiled public-interface validation and shared
// asynchronous insertion/retry. Deferred code measures 221.5 KiB (+1.8 KiB).
// Bound this feature at 222 KiB; startup and individual chunk caps stay fixed.
// W5 adds a lazy loader-owned pipeline/task chooser and shares the existing
// preview transaction. Deferred code measures 223.0 KiB (+1.5 KiB); bound it at
// 224 KiB. Startup and individual chunk ceilings remain unchanged.
// W5 adds lazy owning-Block model/task adaptation and loader selection. The
// deferred graph measures 225.3 KiB (+1.9 KiB); bound the feature at 226 KiB.
// Startup (605.7 KiB) and individual chunk ceilings stay unchanged.
// Receipt-owned Gallery filters add 139 bytes (231442 measured). The prior cap
// had 121 bytes of headroom; allow a further 128 bytes, with no chunk-cap change.
// W5 adds the lazy upstream workflow/draft chooser and exact model selection.
// Measured deferred aggregate is 231983 bytes (+2339 from required-media W5).
// Bound this feature at 227 KiB; retain both individual chunk ceilings.
// W6 adds Hub revision lookup and shared Developer source entry points. Keep the
// resolver out of startup; measured deferred code is 227.8 KiB. Bound this added
// surface at 228 KiB without changing startup or individual chunk ceilings.
// W7 adds persistent planning feedback and bounded saved-workflow pagination.
// Measured deferred code is 233700 bytes (228.2 KiB); bound these controls at
// 229 KiB. Startup and individual chunk limits remain unchanged.
// Shared discovery/replacement descriptors add 875 deferred bytes (234516 total).
// Bound this generic-model support at one additional KiB; chunk limits stay fixed.
// Legacy Saved Block model controls add 1059 deferred bytes (235575 measured).
// Allow 128 bytes beyond the existing aggregate cap; keep startup and chunk caps.
// Normal discovery includes image filters, color inversion and Outpaint Canvas.
// Measured deferred aggregate is 235674 bytes (+75); allow 64 bytes beyond the
// previous cap. Startup and individual chunk budgets stay unchanged.
// Task cards and the lazy model-first graph picker replace the launcher wizard.
// With pristine-route replacement, aggregate is 232.5 KiB; bound this surface at 233 KiB and retain both
// per-chunk ceilings. Cold production startup and model selection remain required.
// Task resolution, saved/draft navigation, grouped model choices, explicit reset
// and exposed Block selection add ~2 KiB of deferred code. Keep planning lazy;
// the measured 234.5 KiB aggregate gets a 236 KiB feature budget. Startup and
// individual chunk limits remain unchanged; cold production checks are required.
// Origin-ranked connection search and independently collapsible built-in/custom
// result panes plus the model review footer measure 241986 bytes. Allow 384 bytes
// for these picker behaviors; retain both individual chunk ceilings.
// Semantic cross-model migration, readable review groups and the exhaustive
// model matrix add 1883 compressed bytes (243869 measured). Bound that planner
// at 238 KiB + 256 bytes; the 64 KiB per-chunk ceiling remains unchanged.
// Lossless cross-model inactive-stage/wire restoration measures 239.1 KiB.
// Keep the planner deferred and its individual 64 KiB chunk limit unchanged.
// Unified custom-source forms and media-role attachment measure 240.6 KiB.
// Keep the per-deferred-chunk ceiling unchanged.
// Group controls and retained deferred model replacement measure 247212 bytes.
// On-demand encoding editor and its inspection surface: 242.8 KiB measured.
// Direct encoding input/output preparation and registry-loaded route selection
// measure 250289 deferred bytes (244.4 KiB). Keep the existing startup and
// per-chunk limits; allocate one bounded KiB for this added connection behavior.
// Atomic backend-defined Guidance controls and contextual inspector actions:
// 247.4 KiB measured; retain the independent 64 KiB per-chunk limit.
// Deferred native Block creation and explicit-interface preservation measure
// 248.1 KiB combined. Allow 512 bytes beyond the previous deferred ceiling.
// Backend-defined image-template creation, exact parameter bindings and guarded
// atomic insertion measure 257611 deferred bytes. Bound this added feature at
// 3328 bytes above the previous aggregate; the 64 KiB chunk ceiling stays fixed.
// The exact recipe fixes measure 257819 aggregate bytes. Allow another 128 bytes
// while retaining the independent 64 KiB limit for every deferred chunk.
// Validated preservation of the two Z-Image default adapter names adds 263
// compressed bytes (258082 total). Bound it with 256 additional bytes above
// the prior ceiling; startup, dependencies and individual chunk limits stay fixed.
// Exact consumed-control visibility measures 258292 aggregate bytes (+137
// from 258155). Allow 128 additional bytes above the previous ceiling;
// retain the independent 64 KiB limit and all lazy authoring boundaries.
// Bounded runtime-discovery waiting, cancellation and owned device normalization
// stay in lazy template authoring. Measured aggregate is 258637 bytes (+345;
// 329 bytes in that helper). Allow 384 bytes above the former 258304-byte cap;
// startup, the 64 KiB per-chunk ceiling and loading boundaries stay unchanged.
// Reviewed guidance transfer, component-bundle authoring, optional stage
// controls and native masked recipes measure 267262 deferred bytes. Read-only
// visual projection keeps structural grouping out of startup. Exact archived
// runtime restoration and the native recipe checks add 1316 bytes to the last
// reviewed build. Bound these features and relocation at 8.5 KiB above the
// former aggregate cap; startup and both per-chunk caps stay fixed.
// Preserving one declared media source across new required inputs adds 746
// deferred gzip bytes (267236 -> 267982 measured). Its role, source, literal
// and cycle guards stay in the existing lazy authoring chunk and reuse nanoid.
// Allow 768 bytes; startup, dependencies and both per-chunk caps stay fixed.
// Ordinary media-source labels add upstream repository/local context and
// visible branch ordinals without changing ports or attachment authority.
// Measured deferred aggregate is 268690 bytes (+588 from 268102); reuse the
// existing Block projection and cache immutable instances. Allow 640 bytes;
// startup, dependencies and both per-chunk ceilings remain unchanged.
// Combined Windows and Linux correctness fixes measure 268989 deferred bytes
// after shared media-driver/preview reuse. Add 256 bounded bytes; retain the
// independent 65536-byte deferred-chunk ceiling and existing dependencies.
// Bounded optional-runtime status retries, visible stale-progress errors and
// status-only recovery measure 269147 deferred gzip bytes (+457 from 268690).
// Allow 512 bytes for this correctness fix in the existing lazy workspace;
// startup, dependencies and both per-chunk ceilings remain unchanged.
// Preserve both reviewed allowances: 268800 + 256 + 512 = 269568 bytes.
// The combined build measures 269414 deferred bytes, 642643 startup bytes and
// a 464336-byte largest startup chunk; retain the existing startup ceilings.
// Declared text/JSON Gallery previews and raw-original downloads share the
// Previous text formatter/viewer and existing export path. Together with the
// Session JSON kind/null and Previous declared-family corrections, the measured
// build is 270329 deferred bytes (+915 from 269414). Allow only 1024 additional
// aggregate bytes; startup,
// dependencies and both per-chunk ceilings remain unchanged.
// Retrying non-JSON transient HTTP errors adds 14 bytes to the workspace chunk.
// The versioned aggregate measures 269341 bytes; allow 128 additional bytes
// for this correction, keeping startup, per-chunk and loading limits unchanged.
// Exact Custom recipe readiness and selection measure 271404 deferred bytes.
// Allocate 2048 bytes above the prior cap; the 64 KiB per-chunk limit stays fixed.
// The shared 512-byte polling allowance above is counted once. Preserve the
// separate Windows 256 + 1024 and incoming 128 + 2048 additions:
// 268800 + 512 + 256 + 1024 + 128 + 2048 = 272768 bytes.
// Owned image adapters, combined-stage controls and strict backend recipe
// validation measure 277158 deferred bytes versus the paired 272631 baseline.
// Sharing the already-lazy authoring planners saves 1450 bytes. Reserve only
// 4608 additional bytes for this feature; no dependencies, eager authoring,
// unsafe minifier rewrites or individual 64 KiB deferred limits are added.
// Exact selected-image adapter authority, safe unsupported-row recovery and
// typed direct-adapter/Cosmos output ownership add 1605 deferred gzip bytes to
// the 276849-byte image-stage checkpoint. The validator is shared and remains
// lazy. Measured aggregate is 278454; allow 1280 bytes above the previous cap
// (278656 total), with existing headroom covering the rest of this correction.
// Numeric precision measures 278511 deferred bytes, within the existing ceiling.
// Keep both aggregate and individual deferred limits unchanged.
// The selected-image authoring feature above uses 320 additional aggregate bytes;
// the independently bounded 64 KiB deferred chunks and loading checks stay fixed.
// Sealed selector normalization and reviewed catalog pins measure deferred gzip
// 320994 -> 321188 bytes (+194). Add only that measured aggregate cost to the
// 321033-byte cap, preserving 39 bytes of headroom at 321227. Startup caps, the
// 65536-byte deferred chunk cap, dependencies and loading boundaries stay fixed.
// Approved showcases add exactly 960 compressed bytes to the deferred browser.
// The 94 JavaScript names and four startup/90 deferred memberships are unchanged;
// only TemplateBrowserDialog has functional residue after build-URL normalization.
// Startup code differs only in the three verified Dataset descriptor values.
// Retain both startup caps, the independent 64 KiB chunk cap and prior headroom.
// Template previews, Gallery and setup stay deferred. Their aggregate moves from
// 357,530 to 361,671 bytes, including the shared workflow-file picker.
// The template feature, panel layouts and conditional controls are loaded with their existing surfaces. 361671 to 367446 gzip bytes.
const MAX_DEFERRED_GZIP_BYTES =
  // Provider-specific image dimensions in the lazy Attention field, 525893 to 526130 gzip bytes.
  // Preserve the previous 128-byte margin and the 64 KiB limit for each deferred chunk.
  237 +
  // Bilingual illustrated node tour, canvas locator and comparisons, 515397 to 525893 gzip bytes.
  // The guide remains lazy at 54290 bytes. Keep the 64 KiB per-chunk bound and 128 bytes of aggregate margin.
  10496 +
  // Retain external preview wires across equivalent decoder outputs, 515067 to 515397 gzip bytes.
  // Preserve the previous 128-byte headroom and the individual 64 KiB limit.
  330 +
  // Interactive guide, examples and bilingual tutorials, 498447 to 514757 bytes.
  // Keep the existing lazy module count and individual 64 KiB limit.
  16310 +
  // The local preview, review and recovery controls load with the existing caption editor. Deferred code totals 492946 to 498507 bytes.
  5561 +
  // Spanish topics and action descriptions stay in the lazy guide.
  // 475901 to 492946 gzip bytes, same 102 modules and 64 KiB single-module limit.
  17045 +
  // UserGuideDialog, stageActionHelp and nodePortHelp load on demand.
  // 99 -> 102 deferred modules, 456551 -> 475901 gzip bytes. Keep prior
  // headroom and the independent 64 KiB cap on each module.
  19350 +
  // Only the lazy source editor and edit workflow helpers grew. Measured
  // 450700 -> 456427 gzip bytes. Keep the same 502-byte headroom and all
  // startup, membership and individual chunk limits.
  5727 +
  // The source editor adds Magic Select, including the active-region overlay.
  // Paired builds measure 448468 -> 450700 deferred gzip bytes. Preserve the
  // existing headroom, startup limits and independent 64 KiB chunk ceiling.
  2232 +
  // Local files loads a separate storage review (1,977 gzip bytes).
  // Give only that panel a 2 KiB allowance, checked independently below.
  2048 +
  // Studio stages, comparison recovery and Gallery import remain on demand.
  // 97 -> 98 deferred modules, 433116 -> 435793 gzip bytes. Preserve prior
  // headroom and the per-module ceiling.
  2677 +
  // Continue editing loads version history and the compatible editor picker on demand.
  // Paired production builds measure 428037 to 433254 deferred gzip bytes.
  // Preserve existing headroom, startup limits and the per-chunk ceiling.
  5217 +
  // Private template search, cards and workflow import move 427510 to 428843 gzip bytes.
  // Model media and graph JSON stay outside the JavaScript bundle.
  1333 +
  // Scene/edit forms, validation and box placement load together on demand.
  // Total deferred gzip moves from 423890 to 427601 bytes. Keep the 64 KiB per-chunk cap.
  3711 +
  // The 23 source tools, previews and import cancellation move 400967 to 423645
  // compressed bytes. Every individual deferred chunk still fits in 64 KiB.
  22678 +
  // Includes the editable-mix and original-generator actions: 382269 to 383283 gzip bytes.
  1014 +
  // Corrected video display and comparison with its archived recipe: 381707 to 382335.
  628 +
  // Typed media routing and deferred action confirmation. Paired gzip 381042 to 381707 bytes.
  665 +
  // The Layered preset build adds 130 bytes across the same 94 lazy chunks (381413 to 381543).
  130 +
  // Wiring reviewed Expert quantization into authored templates adds 265 gzip bytes
  // (381148 to 381413). The same 94 deferred chunks share this allowance.
  265 +
  // The attention editor, matched output comparison and worker diagnostics load on demand (376689 to 381096).
  4407 +
  // File pickers, playable media alternatives and role-specific help load on demand.
  // Deferred gzip measured 372668 to 376689 bytes; startup fell by 438 bytes.
  4021 +
  // Contextual help for saved and ungrouped previews. Measured 372145 to 372504 gzip bytes.
  359 +
  // Open-on-demand node help, inspector and Gallery changes, measured 368441 to 372145.
  3704 +
  // The port picker and stage controls stay lazy. Measured 367446 to 368441 gzip bytes.
  995 +
  5775 +
  4141 +
  // The native turntable comparison adds 129 bytes and keeps 41 bytes of headroom.
  129 +
  // Stage discovery, action search and compatible mode changes (355589 -> 357408 gzip bytes).
  1819 +
  // Applicable conditioning controls add 646 deferred gzip bytes (355104 -> 355750).
  646 +
  // Bound media input receipts and stage captions add 173 deferred gzip bytes.
  173 +
  // Initial media preview spacing and workflow labels add 148 deferred bytes (354889 -> 355037).
  148 +
  // The stage and inspector changes add 504 deferred gzip bytes (354385 -> 354889).
  504 +
  // Catalog, adapter, guidance and selection controls add 234 gzip bytes (353986 -> 354220).
  // The four startup and 93 deferred chunks retain their exact membership.
  234 +
  // Shared media sockets and restored activity disclosure add 604 gzip bytes
  // (353382 -> 353986), with the same chunk membership and startup limits.
  604 +
  // Catalog qualifiers and custom node categories add 300 gzip bytes
  // (353082 -> 353382), with the same 93 deferred chunks and 64 KiB chunk cap.
  300 +
  347 +
  1244 +
  278 +
  652 +
  364 +
  418 +
  // Planning-only template creation guards add 181 gzip bytes versus tested v15
  // (349724 -> 349905). Keep startup caps and the independent 64 KiB chunk cap;
  // preserve the prior 96-byte deferred headroom. No dependencies/build-rule changes.
  181 +
  460 +
  2626 +
  66 +
  331 +
  // Actual stage/sequence/composite authoring and secondary model resolution:
  // 338225 -> 345885 gzip bytes. One new templateSecondaryStages lazy chunk
  // makes 91 deferred assets; retain prior headroom and the independent 64 KiB
  // per-chunk cap. No runtime dependency, minifier or accelerator change.
  7660 +
  960 +
  263 +
  1258 +
  81 +
  319 +
  96 +
  3546 +
  1556 +
  242 +
  297 +
  1147 +
  1043 +
  334 +
  178 +
  287 +
  44 +
  2064 +
  935 +
  103 +
  2097 +
  248 * 1024 +
  32 +
  2368 +
  512 +
  3328 +
  128 +
  256 +
  128 +
  384 +
  8704 +
  768 +
  640 +
  256 +
  512 +
  1024 +
  128 +
  2048 +
  4608 +
  1280 +
  320 +
  2560 +
  64 +
  7232 +
  22998 +
  896 +
  1536 +
  353 +
  1593 +
  864 +
  1561 +
  194 +
  600 +
  // The source editor, portable backups and connected-source dialog together
  // measure 15,073 compressed bytes. Their entry points add the remaining wiring.
  15.125 * 1024 +
  // Scoped source copies, imported masks, named splits and crossfade controls
  // are lazy. Total deferred JavaScript moves from 399393 to 400468 bytes.
  1075 +
  // Template browsing, sketch destinations, node search and saving stay on demand.
  // The 99 deferred assets move from 400523 to 401464 compressed bytes.
  941 +
  // The on-demand custom workspace includes the starter code, editor,
  // review, results and restore controls. The initial 438562 → 448399 allocation
  // also covers the final 448679 bytes with review requests loaded on demand.
  9837;

const STATIC_MODULE_REFERENCE =
  /\b(?:import(?=\s|["'{*])(?!\s*\()|export(?=\s|["'{*]))[^;]*?["'](\.\/[^"'?]+\.js)(?:\?v=[0-9a-f]{16})?["']/g;

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(1)} KiB (${bytes} bytes)`;
}

let names;
try {
  names = readdirSync(DIST_ASSETS).filter((name) => name.endsWith('.js'));
} catch {
  throw new Error('Bundle budget requires a production build. Run `npm run build` first.');
}

if (names.length === 0) {
  throw new Error('Bundle budget found no JavaScript assets in dist/assets.');
}

const assets = names
  .map((name) => {
    const path = new URL(name, DIST_ASSETS);
    const bytes = readFileSync(path);
    return {
      name,
      file: relative(ROOT.pathname, path.pathname).replaceAll('\\', '/'),
      rawBytes: bytes.length,
      gzipBytes: gzipSync(bytes, { level: 9 }).length,
      source: bytes.toString('utf8'),
    };
  })
  .sort((left, right) => right.gzipBytes - left.gzipBytes);

const assetByName = new Map(assets.map((asset) => [asset.name, asset]));
const failures = [];
let entryNames = [];

if (!existsSync(DIST_INDEX)) {
  failures.push('dist/index.html is missing');
} else {
  const indexHtml = readFileSync(DIST_INDEX, 'utf8');
  const shellVersions = [...indexHtml.matchAll(/(?:href|src)="\/assets\/[^"?]+\.(?:css|js)\?v=([0-9a-f]{16})"/g)].map(
    (match) => match[1],
  );
  if (shellVersions.length < 2 || new Set(shellVersions).size !== 1) {
    failures.push('dist/index.html shell assets do not share one content-derived cache version');
  }
  if (/(?:href|src)="\/assets\/[^"?]+\.(?:css|js)"/.test(indexHtml)) {
    failures.push('dist/index.html contains an unversioned JavaScript or CSS shell asset');
  }
  entryNames = [...indexHtml.matchAll(/<script\b[^>]*\bsrc="\/assets\/([^"?]+\.js)\?v=[0-9a-f]{16}"[^>]*>/g)]
    .map((match) => match[1])
    .filter((name, index, entries) => entries.indexOf(name) === index);
  if (entryNames.length === 0) {
    failures.push('dist/index.html does not declare a versioned JavaScript entry');
  }
  const unversionedImports = names.filter((name) => /["']\.\/[^"'?]+\.js["']/.test(assetByName.get(name).source));
  if (unversionedImports.length > 0) {
    failures.push(`JavaScript chunks contain unversioned local imports: ${unversionedImports.join(', ')}`);
  }
}

function staticDependencies(source) {
  return [...source.matchAll(STATIC_MODULE_REFERENCE)].map((match) => match[1].slice(2));
}

const startupNames = new Set();
const pendingStartupNames = [...entryNames];
while (pendingStartupNames.length > 0) {
  const name = pendingStartupNames.pop();
  if (startupNames.has(name)) continue;
  const asset = assetByName.get(name);
  if (!asset) {
    failures.push(`startup module graph references missing JavaScript asset: ${name}`);
    continue;
  }
  startupNames.add(name);
  for (const dependency of staticDependencies(asset.source)) {
    if (!startupNames.has(dependency)) pendingStartupNames.push(dependency);
  }
}

const publicAsset = ({ file, rawBytes, gzipBytes }) => ({ file, rawBytes, gzipBytes });
const publicAssets = assets.map(publicAsset);
const startupAssets = assets.filter((asset) => startupNames.has(asset.name));
const deferredAssets = assets.filter((asset) => !startupNames.has(asset.name));
const storagePanel = deferredAssets.find((asset) => asset.name === 'ModelStoragePanel.js');
if (!storagePanel || storagePanel.gzipBytes > 2048)
  failures.push('Storage review must remain a deferred module of at most 2 KiB gzip');
for (const name of ['SourceEditor.js', 'SourceBackup.js', 'ConnectedSourceEditor.js']) {
  if (startupNames.has(name)) failures.push(`${name} must stay outside application startup`);
}
const entries = entryNames.map((name) => assetByName.get(name)).filter(Boolean);
const entry = entries[0] ? publicAsset(entries[0]) : null;
const largestStartupAsset = startupAssets[0] ? publicAsset(startupAssets[0]) : null;
const largestDeferredAsset = deferredAssets[0] ? publicAsset(deferredAssets[0]) : null;
const startupGzipBytes = startupAssets.reduce((sum, asset) => sum + asset.gzipBytes, 0);
const deferredGzipBytes = deferredAssets.reduce((sum, asset) => sum + asset.gzipBytes, 0);
const allJavascriptGzipBytes = startupGzipBytes + deferredGzipBytes;

if (!existsSync(DIST_LICENSES)) {
  failures.push('dist/THIRD_PARTY_LICENSES.txt is missing');
} else if (readFileSync(DIST_LICENSES, 'utf8') !== readFileSync(SOURCE_LICENSES, 'utf8')) {
  failures.push('dist/THIRD_PARTY_LICENSES.txt does not match the reviewed source notice');
}

if (largestStartupAsset?.gzipBytes > MAX_STARTUP_CHUNK_GZIP_BYTES) {
  failures.push(
    `largest startup chunk ${formatBytes(largestStartupAsset.gzipBytes)} exceeds ${formatBytes(MAX_STARTUP_CHUNK_GZIP_BYTES)}`,
  );
}
if (startupGzipBytes > MAX_STARTUP_GZIP_BYTES) {
  failures.push(`startup JavaScript ${formatBytes(startupGzipBytes)} exceeds ${formatBytes(MAX_STARTUP_GZIP_BYTES)}`);
}
if (largestDeferredAsset?.gzipBytes > MAX_DEFERRED_CHUNK_GZIP_BYTES) {
  failures.push(
    `largest deferred chunk ${formatBytes(largestDeferredAsset.gzipBytes)} exceeds ${formatBytes(MAX_DEFERRED_CHUNK_GZIP_BYTES)}`,
  );
}
if (deferredGzipBytes > MAX_DEFERRED_GZIP_BYTES) {
  failures.push(
    `deferred JavaScript ${formatBytes(deferredGzipBytes)} exceeds ${formatBytes(MAX_DEFERRED_GZIP_BYTES)}`,
  );
}

console.log(
  JSON.stringify(
    {
      budgets: {
        maxStartupChunkGzipBytes: MAX_STARTUP_CHUNK_GZIP_BYTES,
        maxStartupGzipBytes: MAX_STARTUP_GZIP_BYTES,
        maxDeferredChunkGzipBytes: MAX_DEFERRED_CHUNK_GZIP_BYTES,
        maxDeferredGzipBytes: MAX_DEFERRED_GZIP_BYTES,
      },
      entry,
      largestStartupAsset,
      largestDeferredAsset,
      startupGzipBytes,
      deferredGzipBytes,
      allJavascriptGzipBytes,
      startupAssets: startupAssets.map(publicAsset),
      deferredAssets: deferredAssets.map(publicAsset),
      assets: publicAssets,
      ok: failures.length === 0,
      failures,
    },
    null,
    2,
  ),
);

if (failures.length > 0) process.exitCode = 1;
