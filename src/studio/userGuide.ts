import type { StageMatch } from './visualNodeCatalog';
import { stageActionHelp } from '../workflow/stageActionHelp.ts';
import { spanishGuides, spanishStages } from './userGuide.es.ts';
import { spanishAction } from './guideActions.es.ts';

export type GuideLanguage = 'en' | 'es';

export function guideLanguage(preference: unknown, browserLanguage = ''): GuideLanguage {
  if (preference === 'es' || preference === 'en') return preference;
  return /^es(?:-|$)/i.test(browserLanguage) ? 'es' : 'en';
}

export type GuideTopic = {
  id: string;
  language?: GuideLanguage;
  group: string;
  title: string;
  summary: string;
  steps: [heading: string, detail: string, language?: GuideLanguage][];
  tip?: string;
  path?: string[];
  terms?: string[];
  actionAliases?: string[][];
  matchedAction?: string;
  /** Zero-based position in the original catalog choices, before search moves the matching step. */
  matchedActionIndex?: number;
};

export const guideTopics: GuideTopic[] = [
  {
    group: 'Start here',
    id: 'first',
    title: 'Your first workflow',
    summary:
      'Make a smaller copy of a photo. Each card is a node with one job. The connected cards form a workflow. You need a local picture and a connection to the MoDiff server. No model download is needed.',
    path: ['Media Input', 'Process Image', 'Preview'],
    steps: [
      [
        'Start with three cards or a blank canvas',
        'Choose Open example to get the cards already connected in a new tab. Supply your photo and set the size before Run. To build it yourself, choose New, then Empty workflow in Workflows.',
      ],
      [
        'Add a picture',
        'On an empty canvas, open the Node library on the left. Search for Load Image and click Media Input. Choose a picture you own and wait for its thumbnail.',
      ],
      [
        'Connect the picture',
        'Search for Resize and add Process Image with that action. Drag from the small square beside Image at the bottom right of Media Input to Image at the bottom left of Process Image. A wire should join the two cards.',
      ],
      [
        'Make it half the size',
        'For a 1200 × 600 photo, set Resize Width to 600 and Resize Height to 300. For another size, halve both numbers to keep the same proportions.',
      ],
      [
        'See the result',
        'If you built the cards yourself, drag Processed Image to empty canvas space and choose Preview Image. Press Run once. Preview should show the same scene at the new size.',
      ],
      [
        'Keep your work',
        'Use Save to name the workflow. Reopen it from the Workflow library under My workflows. For an image file, connect the resized output to Export with Save Image and run again.',
      ],
    ],
    tip: 'If the wire will not connect, check the labels by the squares. For this exercise use the Image output. A file name or an image encoded for a model carries different information.',
  },
  {
    group: 'Start here',
    id: 'setup',
    title: 'Set up models and packages',
    summary:
      'Use the checklist for the workflow you plan to run. Opening a template or reviewing requirements installs nothing.',
    path: ['Workspace', 'Setup', 'Workflow setup checklist'],
    steps: [
      [
        'Check the environment',
        'Open Setup in the right workspace. Choose Whole workflow or a particular stage. A verified base already includes Diffusers, Transformers and PEFT with the normal locked backend install. The client uses npm. Repair an incomplete base in the backend environment for your device.',
      ],
      [
        'Review model files',
        'Under Model artifacts, check the model name and exact revision. Review the license and download size before installing. Some repositories require access from the model owner and a Hugging Face account. Keep credentials out of prompts and workflow files.',
      ],
      [
        'Check optional features',
        'Extra feature packages lists any optional runtime the selected task needs. Install and activate only the required package. Finish other runs and save your work before a worker restart. Refresh the checklist after reconnection.',
      ],
      [
        'Prepare for offline work',
        'Read System prerequisites for device and media tools. Complete the downloads ahead of time, including any secondary adapters or encoders. Test one local input while connected. Web imports still need the network.',
      ],
      [
        'Check storage',
        'In Models, open Local files and choose Check storage. Review partial downloads and dependencies before removing files. Other saved workflows may use a checkpoint even if its use is absent from recent results.',
      ],
    ],
    terms: ['uv', 'npm ci', 'install', 'dependencies', 'Hub', 'repair', 'disk space', 'optional runtime'],
  },
  {
    group: 'Start here',
    id: 'memory',
    title: 'Memory and run modes',
    summary:
      'The memory button chooses where a workflow runs. The arrow beside Run controls when it runs. Both have an Auto option.',
    steps: [
      [
        'Start with automatic memory',
        'Choose Auto on the memory button. Open Workflow resources to check the connected models, available memory and any blockers. A model can be installed and still need a different device or more space in memory.',
      ],
      [
        'Choose the right device',
        'Apple Silicon uses Metal (MPS) and shares memory with the CPU. NVIDIA uses CUDA. Supported AMD Linux setups use ROCm. Some Intel devices offer XPU. Device availability varies by task, precision and installed packages. Check the actual worker in Setup.',
      ],
      [
        'Use Custom for explicit settings',
        'Custom keeps your choices on each node. In Model Setup, offload means moving parts of a model to CPU memory or disk to free space on the GPU. This can slow a run. On Metal the model must fit in shared memory. CPU and disk offload are unavailable there.',
      ],
      [
        'Run once or repeat',
        'Choose Run for a single submission. Queue adds a snapshot if the worker is busy. In the Run mode menu, Auto repeats after parameter edits and Loop repeats continuously. Use Stop to end repeated work and check Queue before starting again.',
      ],
    ],
    tip: 'On a 16 GiB Apple Silicon Mac, try Unconditional image with google/ddpm-cifar10-32. It generates a small 32 × 32 picture without a prompt. SDXL Auto requires at least 32 GiB of unified memory and enough free working space.',
    terms: ['hardware', 'GPU', 'VRAM', 'RAM', 'CPU', 'Mac mini', 'Expert', 'Automatic', 'OOM'],
  },
  {
    group: 'Create',
    id: 'images',
    title: 'Prompts, images and templates',
    summary:
      'Describe a picture, generate it and try one change. This glossary explains the settings as you use them. Each model offers different controls.',
    path: ['New', 'Workflows', 'Text to image'],
    steps: [
      [
        'Choose a starting point',
        'Choose Text to image or search Browse templates by task or model. A template is a workflow someone has already set up. Its preview shows a previous result. Check Setup for what you need to run it.',
      ],
      [
        'Pick a compatible model',
        'Check the model and task in Model Setup. Keep the suggested size and step count for the first run. When switching models, check which inputs and wires would change before you apply.',
      ],
      [
        'Write a concrete prompt',
        'A prompt describes what to make. Try “A green ceramic cup on a wooden table, window light from the left, photographed from above.” If the model supports a negative prompt, use it to name things to avoid, such as lettering.',
      ],
      [
        'Conditioning gives the model clues',
        'Conditioning is information that guides the result. The prompt describes the cup. A compatible outline can also guide its shape. If you only need a description, start with the prompt alone.',
      ],
      [
        'Seed controls the starting pattern',
        'Seed is a number that sets the starting noise. Keep it fixed, change “green” to “blue” and compare the pictures in Gallery. Change only the seed for a fresh variation. Results can still differ across devices.',
      ],
      [
        'Steps control how long the model refines the picture',
        'During denoising the model refines a noisy starting image. Use Steps to choose how many updates to try. More steps usually take longer. Models trained for a few steps can look worse if you add more.',
      ],
      [
        'Guidance and CFG',
        'CFG (classifier-free guidance) compares a prediction using your prompt with one using empty text or a negative prompt. If the cup comes out the wrong colour, try raising CFG a little. Lower it if colours look harsh. Some models use a separate Guidance Scale.',
      ],
      [
        'Strength controls how much a source may change',
        'In Image to image, lower Strength to keep more of the photo. Raise it for a bigger change. Some editing models follow instructions directly and have no strength control.',
      ],
    ],
    tip: 'For a new look based on a source, try Image to image and describe the finished scene. For a specific instruction such as “replace the mug with a vase”, choose Image edit.',
    terms: [
      'text to image',
      'seed',
      'guidance',
      'strength',
      'generate',
      'starter',
      'example',
      'glossary',
      'steps',
      'sampling steps',
      'CFG',
      'classifier-free guidance',
      'guidance scale',
      'conditioning',
      'denoising',
      'negative prompt',
    ],
  },
  {
    group: 'Create',
    id: 'magic-prompt',
    title: 'Rewrite with Magic Prompt',
    summary:
      'Preview a longer description before generating or editing a picture. The optional Ideogram 4.6 tool runs locally and needs a separate setup for private evaluation.',
    path: ['Generate Image', 'Magic Prompt', 'Preview'],
    steps: [
      [
        'Check availability',
        'The backend needs the matching BF16 model, enhancer files and a trusted Magic Prompt extension on CUDA or ROCm. The backend guide examples/ideogram_magic_prompt/README.md explains setup. Review the terms and Python code before enabling it.',
      ],
      [
        'Start with a short instruction',
        'Type directly in Generate Image or Edit Image. Try “A red canoe on a misty lake at dawn” or “Turn the canoe blue and keep the reflection.” Connect Model Setup directly. For edits, connect local images from Media Input in reference order.',
      ],
      [
        'Preview the suggestion',
        'Choose Magic Prompt beside Compose the scene or Direct the edit. Choose Use Custom memory if asked, check the device and select Preview. This runs the prompt model only. It can take a few minutes.',
      ],
      [
        'Check before applying',
        'Compare Original prompt and Suggested prompt. Expand Full caption when available. Check quoted text, colours and objects. Regenerate changes only the suggestion seed. Choose Apply prompt to use the text, or Cancel to keep your original.',
      ],
      [
        'Compare the pictures',
        'Choose Run. For a comparison, choose Restore original and run with the same image seed, size, steps and source files. Restore original stays available after saving and reopening until you manually change the applied text.',
      ],
    ],
    tip: 'If the button is missing, check that the extension is enabled on this backend and the prompt has no incoming wire. The saved workflow can contain both prompts. Review it before sharing.',
    terms: ['Magic Prompt', 'Ideogram', 'prompt enhancer', 'rewrite prompt', 'restore original'],
  },
  {
    group: 'Create',
    id: 'continue-editing',
    title: 'Continue editing from version history',
    summary:
      'Pick an earlier image as the starting point for a change. You can reuse this workflow or open a new edit.',
    path: ['Preview', 'Continue editing', 'Version history'],
    steps: [
      [
        'Open the result',
        'On an image Preview, choose Continue editing. To return to a saved result, use Gallery → Restore workflow first. Opening the same template from scratch starts a separate history.',
      ],
      [
        'Pick a version',
        'In Version history, select a thumbnail and check the larger picture. You can choose an earlier result or a single image from a batch. The image file must still be on this server.',
      ],
      [
        'Reuse the current setup',
        'When Edit in offers This workflow, choose Use as source. It replaces the first source image and keeps your settings and the order of the other references. Undo restores the previous source.',
      ],
      [
        'Or try another editor',
        'Choose a compatible model under Edit in and select Open new edit. Your original tab stays open. Use this option if the workflow has no single source to replace.',
      ],
      [
        'Review the next change',
        'Check the prompt, masks and required guides against the chosen picture. Selecting a version does not start generation. Choose Run when ready.',
      ],
    ],
    tip: 'Keep the saved media on the backend. A workflow file alone cannot restore a deleted image.',
    terms: ['Continue editing', 'Version history', 'earlier version', 'Use as source', 'Open new edit'],
  },
  {
    group: 'Create',
    id: 'source-guides',
    title: 'Draw a sketch or trace a photo',
    summary:
      'Create a guide for a model that follows outlines. The same Media Input card can also supply the original picture.',
    path: ['Media Input', 'Edit image and guides', 'Create an outline'],
    steps: [
      [
        'Start with a blank sketch',
        'On an empty image source, open Source options → Draw sketch. Use Draw or paint to place the main shapes. Choose Apply to source. Your drawing comes out of Image. On a populated source, check which image you are replacing before you apply.',
      ],
      [
        'Or trace a photograph',
        'Load a photo in Media Input. Open Edit image and guides → Create an outline. Drag the divider to compare the lines with your photo. Adjust Edge detail until the important shapes are clear.',
      ],
      [
        'Match the guide to the model',
        'Use Outline settings for smoothing or Invert outline colours. Check whether the control model expects light lines on dark or the reverse. Choose Apply to source to save the editable guide.',
      ],
      [
        'Connect the right output',
        'For a traced photo, connect Structure guide to a compatible control image input. Image still carries the photo. For a sketch drawn directly as the source, connect Image instead. Check the receiving input label before running.',
      ],
    ],
    tip: 'Try Templates → Control & guidance → Edge-Guided Architecture. The supplied drawing already feeds Control Image from Image. If you trace a new photo, switch that wire to Structure guide.',
    terms: ['Draw sketch', 'Create outline', 'Structure guide', 'line art', 'edge detection', 'Control Image'],
  },
  {
    group: 'Create',
    id: 'mask',
    title: 'Select and edit part of a picture',
    summary:
      'A mask marks where to edit. To change the colour of a canoe and keep the lake as it is, select only the canoe.',
    path: ['Media Input', 'Edit image and guides', 'Select a region'],
    steps: [
      [
        'Pick by colour or edge',
        'Choose Magic Select and click inside the subject. Raise Colour tolerance to include more shades. In Edge-aware mode, raise Edge sensitivity to stop at smaller colour changes. These settings adjust the last click.',
      ],
      [
        'Combine several picks',
        'Add is the default. Click another area to include it, use Subtract for mistakes or Replace to start over. Reset region clears the current region’s selection. Undo brings it back.',
      ],
      [
        'Or identify a whole object',
        'Smart Object runs on the local CPU and may need extra model files. Click inside the subject or enter a short description in Find by name. Mark unwanted areas with Exclude point. Choose Find object, check the outline and choose Use selection or Discard.',
      ],
      [
        'Decide what may change',
        'Choose Inspect exact mask. White marks the area to edit and black protects the rest. If the water is white, use Brush to correct the boundary.',
      ],
      [
        'Use the selection in an existing workflow',
        'Inpainting fills a selected area. Choose Apply to source. For Inpaint Image, connect Image to Source and Edit mask to Mask. The separate Alpha mask shows the original transparency. It can be entirely white on a photo.',
      ],
      [
        'Or open a new edit',
        'Under Edit with a model, choose Automatic to edit inside the mask, or Protect selection to change the surroundings. Choose a model, enter an instruction and select Open edit workflow. Check the new tab before Run. Save as PNG to preserve the protected pixels.',
      ],
    ],
    tip: 'To give objects different instructions, use Region prompts. Each pass takes the previous result. Later overlapping edits can replace earlier ones. Keep a copy of the source workflow to revise the shapes.',
    terms: [
      'mask',
      'masking',
      'Magic Select',
      'Smart Object',
      'Reset region',
      'remove object',
      'background',
      'inpaint',
      'alpha mask',
      'edit mask',
      'transparency',
      'color',
      'subject',
    ],
  },
  {
    group: 'Create',
    id: 'references',
    title: 'Guides, references and outpainting',
    summary:
      'Use a control guide for the shape and position of objects. Use a reference image for their appearance. Check which kinds of guidance the model accepts in Setup.',
    steps: [
      [
        'Keep the shape of the canoe',
        'In Image conditioning, choose a model that follows outlines. In Control Map, choose Canny Edge Detection and supply the photo. Connect its Image output to Control Image. For SDXL with a Canny ControlNet, set Output Mode to RGB. A pose or depth guide needs its own compatible model.',
      ],
      [
        'Use more than one image',
        'Choose Edit with image references. If the model accepts two pictures, supply the canoe first and a fabric sample second. Try “Paint the canoe in image 1 with the pattern from image 2.” Keep the pictures in that order.',
      ],
      [
        'Guide appearance with an adapter',
        'For a watercolour look, try a painting as a reference. In a compatible modular workflow, choose Adapter Stack → IP-Adapter Embeddings. Connect Loaded denoiser from Model Setup to Denoise Model so the image input appears. Add the painting and adjust the scale in small steps.',
      ],
      [
        'Extend a picture',
        'Choose Outpaint, load the source and set the new margins. Inspect the enlarged canvas and mask. Describe what continues into each border. Review every edge for empty areas, seams and changes to the original.',
      ],
    ],
    tip: 'A control guide suggests structure. A mask defines a region. For strict preservation, check the final composite against the source.',
    terms: [
      'ControlNet',
      'canny',
      'edges',
      'depth',
      'sketch',
      'pose',
      'canvas expansion',
      'image references',
      'control guide',
    ],
  },
  {
    group: 'Create',
    id: 'video',
    title: 'Make and edit video',
    summary: 'Plan a short shot first. Check motion and timing before spending time on a longer render.',
    steps: [
      [
        'Choose the starting media',
        'Choose Text to video for a written scene or Image to video for an opening picture. For two anchors, use Video from first and last frames and connect each image to the named input. Describe movement and camera direction.',
      ],
      [
        'Edit on the timeline',
        'For a simple cut, connect Load Video to Trim clip in Process Video and send the result to Preview Video. To edit the source directly, open Edit clip and set a range. Choose Preview edit before Apply to source. Cancel keeps the previous version.',
      ],
      [
        'Track a moving subject',
        'In Edit clip, choose Track a region → Mark an object to track. Pause on a clear frame. Draw a box or choose Magic Select under Correction shape. Check the outline. Under Between anchors choose Follow motion and set Track direction.',
      ],
      [
        'Check the moving mask',
        'Use Preview edit to inspect the mask in motion. At a cut or a lost match, draw a correction or choose Mark absent here. Choose Apply to source and connect Edit mask video to a compatible video inpainting workflow.',
      ],
      [
        'Assemble and deliver',
        'Use Storyboard to prepare shots. Connect completed clips in order with Assemble Clips. Check frame rate, transition length and the final audio track. For a file with sound choose Export Video with Audio. Play the first and last few seconds.',
      ],
    ],
    tip: 'Camera movement and Subject path save timing and positions to Shot plan. These tools preview the intended motion. The clip itself stays unchanged.',
    terms: ['tracking', 'Track a region', 'Follow motion', 'fps', 'animation', 'keyframes', 'MP4', 'camera', 'masks'],
  },
  {
    group: 'Create',
    id: 'audio',
    title: 'Audio, music and transcription',
    summary: 'Prepare sound, generate a variation or turn speech into text. Preview the source and result separately.',
    steps: [
      [
        'Prepare a recording',
        'Connect Load Audio to Trim audio in Process Audio and send the result to Preview Audio. To edit the source directly, open Edit audio and drag across the waveform. Silence range keeps the timing. Delete range closes the gap and shifts later cues.',
      ],
      [
        'Mark the rhythm',
        'Choose Beats and cues. Use Place beat at a known time or Tap rhythm as you listen. Find onsets in this window suggests possible beats. Use Audition cue clicks, correct the cue positions and choose Apply to source.',
      ],
      [
        'Mix or match sound',
        'Choose Process Audio for trim, loudness or mixing. Check the timeline offset, duration and level of each layer. Preview the combined sound and listen for clipping at the loudest point.',
      ],
      [
        'Generate or continue',
        'Choose a text-to-audio workflow for a new sound or an audio continuation for an existing clip. Describe instruments, mood and pace. For repainting, verify the chosen time range and listen across both boundaries.',
      ],
      [
        'Transcribe speech',
        'Search for Transcribe Audio. Connect a supported speech recognition model and the recording. Check the language and any available timestamp settings. Review names and timings in Data Viewer before exporting the text.',
      ],
    ],
    tip: 'For a reusable file, connect Export Audio to the finished sound. Check the saved duration, channels and sample rate in a player.',
    terms: ['speech to text', 'Beats and cues', 'Tap rhythm', 'WAV', 'soundtrack', 'song', 'record', 'microphone'],
  },
  {
    group: 'Create',
    id: 'text',
    title: 'Text, data, depth and 3D',
    summary: 'Use the same canvas for non-image results and intermediate data.',
    steps: [
      [
        'Write or describe',
        'For a language model choose Generate Text. For a caption, choose a model that accepts an image or video as well as a question. Inspect the returned text with Data Viewer before reusing it as a prompt.',
      ],
      [
        'Build a small data flow',
        'Choose Select Line in Process Text/Data. Enter Sunrise, Noon and Sunset on separate lines. Connect the result to Data Viewer. With index 0, Run should show Sunrise. Change the index to 1 and run again for Noon.',
      ],
      [
        'Measure depth',
        'Connect an image to a compatible Predict Map workflow. A grayscale preview shows near and far areas. Use the numerical depth output where available for measurements and check which units the selected model provides.',
      ],
      [
        'Inspect a 3D subject',
        'Choose a text or image to 3D workflow that your backend offers. Preview several angles in the rendered turntable. Check which files the workflow exports before expecting an editable mesh.',
      ],
    ],
    terms: ['caption', 'JSON', 'LLM', 'analysis', 'tensor', 'Shap-E'],
  },
  {
    group: 'Workflow tools',
    id: 'nodes',
    title: 'Nodes, wires and Blocks',
    summary:
      'A node is a card that does one job. Follow the wires from the source to Preview to see how a picture changes. A Block groups cards you want to use together.',
    steps: [
      [
        'Find an action',
        'A stage describes the job, such as Process Image. An action says how to do it, such as Resize or Crop. In the Node library, use Show task stages to browse or search for an action. Pick it with the stage arrow, then click or drag the card onto the canvas.',
      ],
      [
        'Make a connection',
        'The small squares along the bottom are sockets. Drag from an output on the right of one card to a matching input on the left of another. Drop on empty space to see compatible choices. Open Help on the card to check what each input needs.',
      ],
      [
        'Find a setting on your canvas',
        'Keep the card and field visible. If several cards use the same action, select one before opening the guide. In Node reference, choose that action, select a setting or socket and use Show on canvas to highlight it.',
      ],
      [
        'Follow a connected setting',
        'If you connect a number to a width setting, the wire supplies the width. Disconnect it to use the value saved on that card again. Only settings with an input socket can receive a wire.',
      ],
      [
        'Find where a prompt goes',
        'Encode Inputs turns words or pictures into numbers a model can use. In a workflow with this stage, try changing “green cup” to “blue cup” in Prompt. Keep the wires to Generate Image in place. Some models handle encoding inside the generation card.',
      ],
      [
        'Turn latents into a picture',
        'Latents represent a picture as a compact grid of numbers. A VAE converts between pixels and latents. Generate Image usually decodes the result for you. If you send latents directly to Preview, connect a compatible VAE from the same model when the input appears.',
      ],
      [
        'Inspect a group',
        'Expand a Block to see its cards. Dragging a card moves it on the canvas. To move it into or out of a Block, hold Ctrl on Windows or Linux, or Command on Mac, while dragging. Check the wires and use Undo if needed.',
      ],
      [
        'Reuse a thumbnail maker',
        'Connect two Process Image cards, Crop then Resize. Select both and choose Create Block. In Configure Interface, expose the first image input and the final image output. Choose Save as new Block. Insert it from Saved Blocks and connect another photo. Run Block still needs that outside source.',
      ],
    ],
    tip: 'In Node reference, look up Load Image. Select Image under Outputs, then Process Image under Connect to. This lets you inspect both ends of a wire without changing your canvas. Use Inspect node on the canvas for the actual settings.',
    terms: [
      'connections',
      'ports',
      'sockets',
      'drag and drop',
      'nest',
      'group',
      'Show task stages',
      'glossary',
      'latent',
      'latents',
      'latent space',
      'VAE',
      'decoder',
      'encoder',
      'Encode Inputs',
      'How to read a node',
      'Try a connection',
      'Show on canvas',
    ],
  },
  {
    group: 'Workflow tools',
    id: 'adapters',
    title: 'Adapters and runtime settings',
    summary:
      'An adapter adds a skill or style to a compatible model. Try one change at a time with the same picture, prompt and seed so you can see its effect.',
    steps: [
      [
        'Try one LoRA',
        'A LoRA is a small add-on trained for a base model. To try a watercolour style on a compatible modular model, choose Adapter Stack → Lora. Select a matching file and connect the output to LoRA adapters on Model Setup. Compare with the original. Lower Scale if the effect dominates.',
      ],
      [
        'Combine styles',
        'To add a pencil outline, connect the first Lora output to Previous LoRAs on a second Lora card. Send the second output to Model Setup. Check both files support the same base model. Adjust one scale at a time and keep both files available after saving.',
      ],
      [
        'Choose a scheduler only when needed',
        'A scheduler sets the noise levels the model works through as it refines a picture. Keep the default unless a recipe calls for a specific one. In compatible workflows, use Runtime Settings → Configure Scheduler. Compare with the same seed and step count.',
      ],
      [
        'Check attention',
        'Attention helps the model relate parts of the input to each other. In Model Setup → Runtime settings → Attention, keep the default to start. Check this device tests a small calculation. Choose Verify on next run to see which method your model actually uses in Run details.',
      ],
      [
        'Evaluate quantization',
        'Quantization stores model numbers using fewer bits to save memory. It can affect detail. Check the exact file format, device and required packages in Setup. Compare the pictures and measured memory after a fresh run.',
      ],
    ],
    tip: 'A result reused from cache describes its original sampling run. Compare elapsed time only for runs with matching inputs, precision and model placement.',
    terms: [
      'LoRA',
      'attention',
      'FlashAttention',
      'scheduler',
      'GGUF',
      'NF4',
      'FP8',
      'offload',
      'glossary',
      'schedulers',
      'adapter stack',
      'quantization',
    ],
  },
  {
    group: 'Workflow tools',
    id: 'files',
    title: 'Save, restore and export',
    summary: 'Save a workflow to keep editing. Export media to send someone a finished result.',
    steps: [
      [
        'Keep a named copy',
        'Use Save to write to My workflows. Choose Save as before making a variation. Open the Workflow library to return to a saved file. Browser tabs can be lost if you clear site storage.',
      ],
      [
        'Find a result',
        'Open a completed run from Queue or Session activity. Open Gallery for saved outputs. Use Result details to inspect settings and Restore workflow to reopen a result that has a workflow snapshot.',
      ],
      [
        'Deliver the file',
        'Use the Download menu in Gallery for an available file. To choose a format in the graph, connect a matching Export stage, configure it and run. Check the delivered media outside the preview.',
      ],
      [
        'Move a project',
        'Top-bar Export offers Workflow package and Latest output package. Review prompts, paths and media references before sharing. On the other computer, import the package, reconnect missing inputs and check Setup for model revisions and dependencies.',
      ],
    ],
    tip: 'A workflow package can still depend on local files, approved code and model weights. Test a copy before removing the originals.',
    terms: ['backup', 'JSON', 'history', 'reopen', 'sharing', 'privacy', 'service package'],
  },
  {
    group: 'Workflow tools',
    id: 'custom',
    title: 'Create a custom node',
    summary:
      'Start with a small example and a disposable workflow. Python code runs with the permissions of the backend account.',
    path: ['Node library', '+ Custom', 'Create'],
    steps: [
      [
        'Create or import',
        'Choose a starter such as Prompt Style. For existing code, open Import and review the file or repository. Check the selected backend, dependencies and source before enabling anything.',
      ],
      [
        'Read the interface',
        'Check every input and output name in the preview. Supply example values for the required ports. A preview or imported workflow alone cannot approve Python.',
      ],
      [
        'Test with care',
        'Enable and test executes the reviewed code through the queue. Inspect the sample output or the failing field. Correct the draft and review it again before testing. Connect the successful node and save the workflow.',
      ],
      [
        'Update safely',
        'Use Manage to check affected workflows before Reload. A changed port can block reload. Restore a compatible version, or migrate the connected workflows deliberately. Disable unused code and review changes separately on each backend.',
      ],
    ],
    tip: 'Treat a test as real code execution. Do not enable unfamiliar source just to make a shared workflow run.',
    terms: ['extension', 'plugin', 'developer', 'Git', 'trusted code', 'reload'],
  },
  {
    group: 'Reference',
    id: 'keyboard',
    title: 'Keyboard and navigation',
    summary:
      'Use Command instead of Ctrl on macOS. For workflow shortcuts, close dialogs and move focus out of text fields first.',
    steps: [
      [
        'Ctrl+K',
        'Open the command palette. Type a command, use the arrow keys and press Enter. Search for help to return to this guide. Escape closes the dialog.',
      ],
      ['Ctrl+S and Ctrl+Shift+S', 'Save the active workflow or open Save as. Use the Save menu for a JSON copy.'],
      ['Ctrl+Z and Ctrl+Shift+Z', 'Undo and redo edits on the canvas. Delete or Backspace removes the selected item.'],
      ['Alt+Shift+Left or Right', 'With a workflow tab focused, move it one position. On Mac use Option for Alt.'],
      [
        'Tab and Shift+Tab',
        'Move focus through controls. Use Jump to workflow canvas at the start of the page. On a desktop, focus a side panel separator and use Left or Right to resize it.',
      ],
    ],
    tip: 'On narrow screens choose More toolbar actions for file and memory controls. Open a library or the workspace one at a time to keep room for the canvas.',
    terms: ['shortcuts', 'accessibility', 'small screen', 'hotkeys', 'command palette', 'mobile'],
  },
  {
    group: 'Reference',
    id: 'trouble',
    title: 'Troubleshooting',
    summary: 'Find the first blocker and check the affected task before changing settings or trying again.',
    steps: [
      [
        'Disconnected or no workflows',
        'Check that the local backend is running and open the address printed by the launcher. Reconnect and refresh capabilities. If a job was running, check Queue and its task history before resubmitting.',
      ],
      [
        'Run is blocked',
        'Open the issue in Studio. Check required inputs, disabled stages and model choices. Review each proposed Fix and apply only changes you intend. Open Setup to inspect model files and runtime requirements for this exact workflow.',
      ],
      [
        'Out of memory',
        'Check Workflow resources. Save a copy before reducing size, frame count or batch size. Try a smaller supported model if the device falls below the required memory tier. Disk space and free GPU memory are separate limits.',
      ],
      [
        'A run stopped or failed',
        'Open the task in Queue and read the reported stage and error. Wait for cancellation or recovery to finish. Confirm the worker is ready and there is no pending copy before retrying. Earlier results remain in Gallery.',
      ],
      [
        'Blank or unexpected image',
        'Check that Preview receives the final result and inspect the saved file. Verify the mask, source and decoder. If a half-precision run on Metal produces black pixels, try a supported float32 configuration with enough memory.',
      ],
    ],
    tip: 'For a support request, include the task, device, relevant settings and exact error. Remove tokens, personal paths, prompts and private media from logs and screenshots.',
    terms: ['error', 'crash', 'reconnect', 'black image', 'empty', 'issues', 'missing', 'failure', 'OOM', 'cancel'],
  },
];

export function localizedGuides(language: GuideLanguage): GuideTopic[] {
  if (language !== 'es') return guideTopics;
  return guideTopics.map((topic) => {
    const translated = spanishGuides.get(topic.id);
    // Keep exact menu paths and English aliases searchable alongside Spanish.
    if (!translated) return { ...topic, language: 'en' };
    return { ...topic, ...translated, terms: [...(translated.terms ?? []), topic.title, ...(topic.terms ?? [])] };
  });
}

export function stageTopics(matches: StageMatch[], language: GuideLanguage = 'en'): GuideTopic[] {
  const spanish = language === 'es';
  return matches.map(({ stage, choices }) => {
    const localized = spanish && spanishStages.get(stage.id);
    const actions = choices.map(({ mode }) =>
      spanish ? spanishAction(mode.node, mode.settings?.operation) : undefined,
    );
    return {
      id: 'stage-' + stage.id,
      group: spanish ? 'Referencia de nodos' : 'Node reference',
      title: stage.label,
      summary: localized || stage.summary,
      language: localized ? 'es' : 'en',
      steps: choices.map(({ mode, definition }, i) => {
        const action = actions[i];
        if (action) return [mode.label, action.detail, 'es'];
        const description =
          stageActionHelp(mode.node, mode.settings?.operation) || definition.description?.trim() || stage.summary;
        return spanish ? [mode.label, description, 'en'] : [mode.label, description];
      }),
      actionAliases: choices.map(({ mode }, i) => [...(mode.terms ?? []), ...(actions[i]?.aliases ?? [])]),
      tip: spanish
        ? 'Busca la acción por su nombre en inglés en Node library. Comprueba el modelo, los conectores y los requisitos en Setup. Las acciones disponibles dependen de la tarea y de las conexiones.'
        : 'Search for the action in the Node library. Check the selected model, the named sockets and Setup before running. Available actions depend on the task and connections.',
    };
  });
}

function searchable(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[áéíóúü]/gu, (letter) => letter.normalize('NFD')[0]!)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function showActionFirst(topic: GuideTopic, index: number): GuideTopic {
  if (!topic.actionAliases || index < 0) return topic;
  const steps = [...topic.steps];
  const actionAliases = [...topic.actionAliases];
  steps.unshift(...steps.splice(index, 1));
  actionAliases.unshift(...actionAliases.splice(index, 1));
  return { ...topic, steps, actionAliases, matchedAction: steps[0]?.[0], matchedActionIndex: index };
}

export function matchingTopics(topics: GuideTopic[], query: string): GuideTopic[] {
  const search = searchable(query);
  if (!search) return topics;
  const compact = (name: string) => name.replace(/ /gu, '');
  const joined = compact(search);
  const exactMatch = (name: string) => compact(name) === joined;
  const prefixes = search.split(' ').map((word) => ' ' + word);
  const matches = (text: string) => prefixes.every((prefix) => (' ' + text).includes(prefix));
  // In longer prose, require the phrase. Otherwise “Magic Select” can
  // match instructions saying “Choose Magic Prompt … select Preview”.
  const mentions = (text: string) => (' ' + searchable(text)).includes(' ' + search);
  const results: { topic: GuideTopic; rank: number }[] = [];
  for (const topic of topics) {
    const title = searchable(topic.title);
    if (exactMatch(title)) {
      results.push({ topic, rank: 0 });
      continue;
    }
    const terms = topic.terms?.map(searchable) ?? [];
    const names = topic.actionAliases?.map((other, i) => [topic.steps[i]?.[0] ?? '', ...other].map(searchable));
    // Search one action or instruction at a time. Combining unrelated steps
    // would match “Magic Prompt” on a page covering Magic Select and region prompts.
    const exactName = names?.findIndex(([name]) => exactMatch(name ?? '')) ?? -1;
    const exact = exactName >= 0 ? exactName : (names?.findIndex((row) => row.some(exactMatch)) ?? -1);
    if (exact >= 0) {
      results.push({ topic: showActionFirst(topic, exact), rank: 1 });
    } else if (terms.some(exactMatch)) {
      results.push({ topic, rank: 2 });
    } else if (matches(title)) {
      results.push({ topic, rank: 3 });
    } else {
      const action =
        names?.findIndex((row) =>
          row.some((name) => matches(title + ' ' + name) || compact(name).startsWith(joined)),
        ) ?? -1;
      if (action >= 0) {
        results.push({ topic: showActionFirst(topic, action), rank: 4 });
      } else if (terms.some(matches) || matches(searchable(topic.path?.join(' ') ?? ''))) {
        results.push({ topic, rank: 5 });
      } else {
        const step = topic.steps.findIndex(([heading, detail]) => mentions(heading) || mentions(detail));
        if (step >= 0 || mentions(topic.summary) || mentions(topic.tip ?? ''))
          results.push({ topic: showActionFirst(topic, step), rank: 6 });
      }
    }
  }
  return results.sort((a, b) => a.rank - b.rank).map(({ topic }) => topic);
}
