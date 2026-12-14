# MoDiff Client Agent Instructions

Before node/Block/hierarchy, persistence/execution, qualification or cross-machine
integration work, read [Cluster engineering lessons and required procedure](docs/cluster-engineering-lessons.md)
completely. Treat its reproduction, preservation and proof-level checks as required,
not optional background. Keep the mirrored guide in both repositories aligned.

These rules apply to Codex, Copilot-style agents, and any AI tool editing this repo. `CONTRIBUTING.md` is the full human-facing source of truth; keep this file aligned with it.

## Non-Negotiable Rules

- The backend may execute models through official libraries maintained and published by Hugging Face. Keep all of
  them behind the existing backend graph, resource, Auto/Expert, file, and security contracts; do not add a hosted
  inference provider, second graph executor, browser-side model runtime, or client-owned workflow representation.
- Keep frontend nodes and task surfaces generic. Render the backend's declared dynamic inputs, parameters, outputs,
  readiness, and install requirements instead of selecting Python classes or maintaining model-specific parameter
  branches in the client.
- Transformers and PEFT are required backend dependencies installed during ordinary setup. Recognize a verified
  base runtime without a separate install/activate flow. Browsing templates, discovery, and Auto planning must
  never install packages. Additional optional runtimes still require explicit installation and verification.
- New UI work is Tailwind/headless-first. Do not reintroduce MUI, Emotion, notistack, styled-components, CSS modules, or another UI framework.
- Use `src/theme` for MoDiff colors, Hugging Face-inspired tokens, typography, radii, shadows, z-index values, category colors, style sanitizers, and React Flow helpers.
- Use `src/ui` primitives before writing repeated panel, status, field, image, toast, dialog, menu, tab, or toolbar styling.
- Do not add raw hex colors, `rgb()` / `rgba()`, direct `fontSize`, direct `borderRadius`, one-off `boxShadow`, or JSX `style={...}` in feature components.
- Keep `src/App.css` limited to global browser rules, React Flow internals, and behavior hooks such as `modiff-field`, `nodrag`, and `nowheel`.
- Backend-provided `style` objects must go through the MoDiff style sanitizer and stay limited to safe layout properties.

## Generic Workflow Stages

- Put source drawing, clip and sound editing on the existing media reader. Verify the ordinary canvas, the exact saved outputs, Cancel and reopening against the backend. Preserve source coordinates, media roles and timing through edits.

- For a stage whose job is already known, resolve a new connection from its actual typed output and the catalogued input contract. Ask about ambiguous types and changes to a saved operation. Keep models, algorithms, and media roles explicit. Test dragging a real wire, cancel, undo, and save/reopen.

- Review the rendered card at its minimum and normal widths with long real values. Check text inside controls, icon focus and names, label contrast, socket roles and help text. Record what was inspected visually and which interactions were tested.

- Use content-aware initial sizes for new ordinary and custom nodes. Preserve explicit manual sizes and saved layouts. Check the editable body after the header and port tray are measured, including after model metadata arrives.
- Put an enabling switch before the fields it controls. Hide settings that the active operation ignores and preserve their values and connected inputs. Keep the primary model selector labelled and distinguish edit-in-place from conversion to independent nodes.
- Base filtered model choices and category showcases on actual available recipes and their approved media. Search long single- and multi-select lists, and resolve wire suggestions against the selected model's real socket contract.

- Keep search metadata with the backend visual stage catalog. Add modes, action names, familiar aliases and typed roles to an existing stage first. Verify name and action searches, click and wire insertion, model switching and saved graph export before adding another public stage.

- Reuse a task- or modality-generic node for the same user-visible job across models and workflows. Put model-specific execution and schema differences in the declared backend adapter.
- When several modes from one advanced stage appear side by side, title each card for its job and preserve user-authored titles. Inspect file import, canvas drop, the Examples library and saved workflows separately. A generated layout may be fitted after measurement while authored positions and sizes must survive reopening.
- Use an ordinary node for a stage with one executable action. Expose the inputs, effective controls and outputs the user needs. Fold internal preparation or decoding into a stage only when it shares one owner and its intermediate result has no independent consumer.
- Reserve new Blocks for meaningful typed boundaries, such as storyboard shots, reusable compositions, loops or genuine nested control flow. Preserve existing saved Block interfaces and registered definition hashes.
- Keep revised captions and help for existing registered stages in the visual presentation layer. The compiler hashes some stock field metadata. Reproduce the paired catalog with `npm run catalog:block-v2:check` before shipping wording changes.
- For node layout changes, inspect the packaged card at its normal and minimum widths in a fresh workflow and a saved example. Open Help, use the affected controls, and retain before-and-after views. State which actions received a visual review and which were checked automatically.
- Keep compiler-only actions out of manual node discovery. Give public fields and sockets role-specific labels and show only controls consumed by the current operation. Test inactive saved values and existing connections when changing presentation.
- Label ports by role, including Source, Mask, Control, and First or Last Frame. Show one editor per effective setting and retain the saved fallback when a typed connection supplies the value. Choose a shared default only after it works in both the fresh workflow and the corresponding saved workflow.
- Resolve model variants that share a repository through the exact connected model and task declaration. Keep the canvas, restored workflow and saved output metadata consistent.
- Test the canvas and the ordered executable graph separately. Compare controls, typed bindings, model switching, and save/reopen. A presentation-only change preserves the executable graph and reuses the original run evidence.
- When unifying stages across model families or input types, test a real wire change and an older saved workflow in the packaged UI. Restore fixed model capabilities from the installed registry. Preserve the saved file fallback and each family’s settings across switches.
- Review the default blank-canvas picker separately from the execution registry. Start with generic stages and media processors. Keep specialist tools reachable by search, compatible wire or explicit implementation browsing. Compare the fresh template with its shipped Example and reopened execution graph. Check independent branches before folding preparation into a stage.

## Component Rules

- Feature components should describe behavior and layout, not recreate visual primitives.
- Use Headless UI through `src/ui` wrappers when focus management, keyboard behavior, or accessible dialog/menu/tab state matters.
- Use native controls when they are simpler and already accessible.
- Use explicit Lucide imports; do not add dynamic icon registries.
- Field components must use `FieldFrame`, preserve `data-key`, and keep graph behavior classes intact.
- Keep panels dense and practical. Preserve current graph, Studio, model manager, setup, gallery, and dialog behavior unless the task explicitly asks for UX changes.
- Avoid adding dependencies unless the implementation plan explains why and includes bundle/regression checks.

## State And Types

- Keep Zustand. Use typed selectors and `useShallow` when reading multiple values.
- Treat network, websocket, localStorage, and backend dynamic-node data as `unknown` until narrowed by guards.
- Preserve workflow data and active layout. Remove obsolete workspace-mode state; memory policy is independent.

## Custom extensions

- Use one workspace for Create, Import, Test and Manage. File drops, workflow
  recovery and static previews must never authorize Python. Keep one explicit
  activation bound to reviewed bytes and dependencies on the named backend.
- Exercise a starter through the shared queue, inspect a failed sample, verify
  compatible reload and blocked port changes, and round-trip saved wires and
  explicit `fallbackFor` values. Keep disposable test copies outside production.

- Intentional Add/Load/Reload authorizes hash-bound custom code in one action. Discovery and workflow import never authorize execution. Refresh registry state after success or failure; do not add a separate approval wizard.
- Render declared extension fields using the existing registry, node factory and typed suggestions. Never give a workflow import permission to install or execute new source.

## Required Checks

Run these before claiming a maintainability or UI change is complete:

```powershell
npm run check
```

Run relevant Playwright tests when behavior or layout-sensitive surfaces are touched:

```powershell
npm run check:ui
```

For a release candidate, run `npm run check:acceptance`; report any intentionally skipped live hardware or model
qualification separately instead of treating static or mocked checks as equivalent proof.
