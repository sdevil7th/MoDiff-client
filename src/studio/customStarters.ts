import type { Definition } from './customWorkspace';

export type Samples = Record<string, unknown>;
export function initialSamples(node?: Definition) {
  const samples: Samples = {};
  for (const [key, field] of Object.entries(node?.params ?? {})) {
    if (field.display === 'output' || field.display?.startsWith('ui_')) continue;
    if (field.default !== undefined) samples[key] = field.default;
    else if (field.required !== false && field.display === 'input' && field.type === 'string')
      samples[key] = key === 'first' ? 'ocean mist' : 'morning light';
  }
  return samples;
}

/** Each template is an ordinary local source. No Python runs in the browser. */
const prefix = 'from modiff.NodeBase import NodeBase\n\n';
function starter(label: string, category: string, fields: string, implementation: string, role = 'data') {
  const name = label.replace(/ /gu, '');
  const content =
    prefix +
    'MODIFF_RUNTIME_ROLE = "' +
    role +
    '"\n\n\nclass ' +
    name +
    '(NodeBase):\n    label = "' +
    label +
    '"\n    category = "' +
    category +
    '"\n' +
    (name === 'PromptStyle' ? '    searchTerms = ["art direction", "prompt prefix"]\n' : '') +
    '    resizable = True\n    params = {\n' +
    fields
      .trim()
      .split('\n')
      .map((line) => '        ' + line)
      .join('\n') +
    '\n    }\n\n    def execute(self, ' +
    implementation.trim() +
    '\n';
  return { label, name, content };
}
export const starters = [
  starter(
    'Prompt Style',
    'Text',
    '"incoming": {"label": "Source text", "type": "string", "display": "input", "required": False},\n' +
      '"fallback": {"label": "Text when unwired", "type": "string", "display": "textarea",\n    "default": "a lighthouse at night", "fallbackFor": "incoming"},\n' +
      '"style": {"label": "Style", "type": "string", "default": "Ink painting"},\n' +
      '"result": {"label": "Styled prompt", "type": "string", "display": "output"},',
    'fallback, style, incoming=None):\n        text = incoming if incoming is not None else fallback\n        return {"result": ", ".join(s.strip() for s in (style, text) if s.strip())}',
  ),
  starter(
    'Image Contrast',
    'Image',
    '"image": {"label":"Source", "type":"image", "display":"input"},\n"factor": {"type":"float", "default":1.5, "min":0, "max":4},\n"result": {"label":"Picture", "type":"image", "display":"output"},',
    'image, factor):\n        from PIL import ImageEnhance\n        return {"result": ImageEnhance.Contrast(image).enhance(factor)}',
  ),
  starter(
    'Region Mask',
    'Image',
    '"image": {"type":"image", "display":"input"},\n"threshold": {"type":"int", "default":128, "min":0, "max":255},\n"mask": {"label":"Bright regions", "type":"image", "display":"output"},',
    'image, threshold):\n        gray = image.convert("L")\n        return {"mask": gray.point(lambda x: 255 if x >= threshold else 0)}',
  ),
  starter(
    'Audio Gain',
    'Audio',
    '"audio": {"type":"audio", "display":"input"},\n"gain": {"type":"float", "default":0.5, "min":0, "max":4},\n"result": {"label":"Adjusted audio", "type":"audio", "display":"output"},',
    'audio, gain):\n        import numpy as np\n        from modules.Audio.main import _bounded_audio_object\n        track = _bounded_audio_object(audio, label="Audio Gain")\n        samples = np.clip(track["samples"] * gain, -1, 1)\n        return {"result": {**track, "samples": samples, "sample_layout":"frames_first"}}',
  ),
  starter(
    'Clip Range',
    'Video',
    '"video": {"label":"Decoded frames", "type":"video", "display":"input"},\n"start": {"label":"First frame", "type":"int", "default":2, "min":0},\n"count": {"label":"Frames", "type":"int", "default":8, "min":1},\n"clip": {"type":"video", "display":"output"},',
    'video, start, count):\n        if not isinstance(video, list) or start >= len(video):\n            raise ValueError("Connect a decoded frame list and select a valid first frame.")\n        return {"clip": video[start:start + count]}',
  ),
  starter(
    'Scale Value',
    'Numbers',
    '"number": {"type":"float", "default":12.0},\n"factor": {"type":"float", "default":2.0},\n"result": {"type":"float", "display":"output"},',
    'number, factor):\n        return {"result": number * factor}',
  ),
  starter(
    'Read JSON Field',
    'Data',
    '"document": {"type":"string", "display":"textarea", "default":\'{"city":"Pune"}\'},\n"key": {"type":"string", "default":"city"},\n"result": {"type":"string", "display":"output"},',
    'document, key):\n        import json\n        values = json.loads(document)\n        if not isinstance(values, dict) or key not in values:\n            raise ValueError("Enter an object with a matching key.")\n        return {"result": str(values[key])}',
  ),
  starter(
    'Join Prompts',
    'Text',
    '"first": {"type":"string", "display":"input"},\n"second": {"type":"string", "display":"input"},\n"result": {"type":"string", "display":"output"},\n"length": {"type":"int", "display":"output"},',
    'first, second):\n        joined = first + ", " + second\n        return {"result": joined, "length": len(joined)}',
  ),
  starter(
    'Component Input',
    'Model tools',
    '"vae": {"label":"VAE from Model Setup", "type":"diffusers_auto_model", "display":"input",\n        "signalCompatibility":{"role":"vae"}},\n"summary": {"label":"VAE source", "type":"string", "display":"output"},',
    'vae):\n        return {"summary": vae.get("repo_id") or vae["model_id"]}',
    'connected_components',
  ),
  { label: 'Modular Prompt', name: 'ModularPrompt', content: '' },
];
