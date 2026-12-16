import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let mediaViewer;
let outputUtils;
let outputText;
let outputContracts;
let previewHistory;
let templateAssets;
let templateInputPreview;
let previewFrame;
let audioField;
let videoField;
let mediaDownload;
let mediaCapabilities;
let mediaImport;
let imageArtifacts;
let imageComparison;
let runtimeOptimizations;
let server;

before(async () => {
  globalThis.window = {
    location: {
      origin: 'http://127.0.0.1:5191',
    },
  };
  server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { entries: [], noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: 'custom',
  });
  mediaViewer = await server.ssrLoadModule('/src/utils/mediaViewer.ts');
  outputUtils = await server.ssrLoadModule('/src/studio/outputUtils.ts');
  outputText = await server.ssrLoadModule('/src/studio/outputText.ts');
  outputContracts = await server.ssrLoadModule('/src/studio/outputContracts.ts');
  previewHistory = await server.ssrLoadModule('/src/fields/PreviewHistoryStripContent.tsx');
  templateAssets = await server.ssrLoadModule('/src/studio/templateAssets.ts');
  templateInputPreview = await server.ssrLoadModule('/src/studio/templateInputPreview.ts');
  previewFrame = await server.ssrLoadModule('/src/ui/PreviewFrame.tsx');
  audioField = await server.ssrLoadModule('/src/fields/UIAudioField.tsx');
  videoField = await server.ssrLoadModule('/src/fields/UIVideoField.tsx');
  mediaDownload = await server.ssrLoadModule('/src/utils/mediaDownload.ts');
  mediaCapabilities = await server.ssrLoadModule('/src/studio/mediaCapabilities.ts');
  mediaImport = await server.ssrLoadModule('/src/studio/mediaImport.ts');
  imageArtifacts = await server.ssrLoadModule('/src/utils/imageArtifacts.ts');
  imageComparison = await server.ssrLoadModule('/src/studio/imageComparison.ts');
  runtimeOptimizations = await server.ssrLoadModule('/src/studio/runtimeOptimizations.ts');
});

after(async () => {
  await server?.close();
});

test('text and JSON output presentation preserves missing, primitive, structured and literal markup values', () => {
  for (const [value, expected] of [
    [undefined, ''],
    ['', ''],
    [0, '0'],
    [false, 'false'],
    [null, 'null'],
    ['हैलो <img src=x onerror="alert(1)">', 'हैलो <img src=x onerror="alert(1)">'],
    [['native text'], '[\n  "native text"\n]'],
    [{ message: 'text', values: [0, false] }, '{\n  "message": "text",\n  "values": [\n    0,\n    false\n  ]\n}'],
  ]) {
    const output = { id: 'text-output', displayType: 'text', value };
    assert.equal(outputText.outputText(output), expected);
    const opener = outputText.textOutputViewerOpener(output, 'Recorded text', 'recorded.txt');
    assert.deepEqual(opener.items, [
      { id: 'text-output', kind: 'text', label: 'Text', text: expected, downloadName: 'recorded.txt' },
    ]);
    assert.equal(mediaViewer.sanitizeMediaViewerItems(opener.items)[0].text, expected);
  }
  assert.equal(
    outputText.outputTextType({ displayType: 'text', url: '/recorded.mp4', mediaItems: [{ displayType: 'image' }] }),
    'text',
  );
  assert.equal(outputText.outputTextType({ displayType: 'json', mediaItems: [{ displayType: 'text' }] }), 'json');
  assert.equal(outputText.outputTextType({ displayType: 'unknown', mediaItems: [{ displayType: 'json' }] }), 'json');
  for (const displayType of ['image', 'image_collection', 'audio', 'video']) {
    assert.equal(outputText.outputTextType({ displayType, mediaItems: [{ displayType: 'text' }] }), undefined);
  }
});

test('Previous strip renders declared text and JSON as escaped content rather than media', () => {
  for (const displayType of ['text', 'json']) {
    const value = '<img src=x onerror="window.__previewXss=true">';
    const markup = renderToStaticMarkup(
      createElement(previewHistory.default, {
        history: [
          {
            id: `history-${displayType}`,
            displayType,
            value,
            url: '/recorded.mp4',
            nodeId: 'preview',
            fieldKey: 'preview',
            createdAt: 1,
          },
        ],
      }),
    );
    assert.match(markup, /&lt;img src=x onerror=&quot;window\.__previewXss=true&quot;&gt;/);
    assert.doesNotMatch(markup, /<(img|video|audio)\b/);
    assert.match(markup, new RegExp(`${displayType === 'json' ? 'JSON' : 'Text'} from`));
  }
});

test('history parsing preserves explicit text and JSON null values before presentation', () => {
  for (const displayType of ['text', 'json']) {
    for (const value of [null, 0, false, '', { message: 'हैलो' }]) {
      const record = outputContracts.coerceStudioOutput({
        id: 'parsed-output',
        url: '/file?file=recorded.json',
        displayType,
        value,
      });
      assert.deepEqual(record.value, value);
      assert.equal(outputText.outputText(record), typeof value === 'string' ? value : JSON.stringify(value, null, 2));
    }
  }
  for (const displayType of ['image', 'image_collection', 'audio', 'video']) {
    const record = outputContracts.coerceStudioOutput({
      id: 'declared-media',
      url: '/recorded-media',
      displayType,
      value: null,
    });
    assert.equal(record.value, null);
    assert.equal(record.url, '/recorded-media');
  }
  assert.equal(outputContracts.coerceStudioOutput({ id: 'legacy-image', url: '/recorded.png' }).value, '/recorded.png');
});

test('Previous preserves explicit media families and ordered image collection thumbnails', () => {
  for (const displayType of ['image', 'video', 'audio', 'image_collection']) {
    const markup = renderToStaticMarkup(
      createElement(previewHistory.default, {
        history: [
          outputContracts.coerceStudioOutput({
            id: 'declared-media',
            displayType,
            url: '/file?file=recorded-media',
            value: 'Wrong item text',
            createdAt: 1,
            mediaItems: [{ index: 0, displayType: 'text', url: '/file?file=wrong-text.txt' }],
          }),
        ],
      }),
    );
    assert.doesNotMatch(markup, /Wrong item text/);
    if (displayType === 'audio') assert.match(markup, /Audio from/);
    else {
      assert.match(markup, displayType === 'video' ? /<video\b/ : /<img\b/);
      assert.match(markup, /src="\/file\?file=recorded-media"/);
      assert.doesNotMatch(markup, /wrong-text\.txt/);
    }
  }
});

test('media viewer URL sanitizer accepts media URLs and rejects executable or mismatched data URLs', () => {
  const baseUrl = 'http://127.0.0.1:8088';
  assert.equal(
    mediaViewer.sanitizeMediaViewerUrl('/cache/video/output', 'video', baseUrl),
    'http://127.0.0.1:8088/cache/video/output',
  );
  assert.equal(
    mediaViewer.sanitizeMediaViewerUrl('https://media.example/render.mp4', 'video', baseUrl),
    'https://media.example/render.mp4',
  );
  assert.equal(
    mediaViewer.sanitizeMediaViewerUrl('data:video/mp4;base64,AAAA', 'video', baseUrl),
    'data:video/mp4;base64,AAAA',
  );
  assert.equal(mediaViewer.sanitizeMediaViewerUrl('javascript:alert(1)', 'video', baseUrl), null);
  assert.equal(mediaViewer.sanitizeMediaViewerUrl('data:text/html,<script>1</script>', 'video', baseUrl), null);
  assert.equal(mediaViewer.sanitizeMediaViewerUrl('data:image/svg+xml,<svg/>', 'image', baseUrl), null);
  assert.equal(mediaViewer.sanitizeMediaViewerUrl('blob:http://127.0.0.1:8088/untrusted', 'video', baseUrl), null);
  assert.equal(mediaViewer.sanitizeMediaViewerUrl('file:///tmp/render.mp4', 'video', baseUrl), null);
});

test('media viewer item filtering drops invalid media before clamping the selected index', () => {
  const items = mediaViewer.sanitizeMediaViewerItems(
    [
      { id: 'bad', kind: 'video', label: 'Bad', url: 'javascript:alert(1)' },
      { id: 'video', kind: 'video', label: 'Video', url: '/file?file=render.mp4' },
      { id: 'text', kind: 'text', label: 'Text', text: '' },
      { id: 'missing-text', kind: 'text', label: 'Missing text' },
    ],
    'http://127.0.0.1:8088',
  );

  assert.deepEqual(
    items.map((item) => item.id),
    ['video', 'text'],
  );
  assert.equal(items[0].url, 'http://127.0.0.1:8088/file?file=render.mp4');
  assert.equal(mediaViewer.clampMediaViewerIndex(9, items.length), 1);
  assert.equal(mediaViewer.clampMediaViewerIndex(-4, items.length), 0);
  assert.equal(mediaViewer.clampMediaViewerIndex(Number.NaN, items.length), 0);
});

test('image artifacts reject executable, SVG data, file, and blob URL schemes', () => {
  const normalized = imageArtifacts.normalizeImageArtifacts({
    value: [
      '/cache/image/output',
      'https://media.example/render.webp',
      'data:image/png;base64,AAAA',
      'javascript:alert(1)',
      'data:image/svg+xml,<svg onload="alert(1)"/>',
      'file:///tmp/render.png',
      'blob:http://127.0.0.1:5191/untrusted',
    ],
    dataType: 'url',
    mimeType: 'image/webp',
  });

  assert.deepEqual(
    normalized.map((item) => item.url),
    ['http://127.0.0.1:5191/cache/image/output', 'https://media.example/render.webp', 'data:image/png;base64,AAAA'],
  );
});

test('Gallery and Studio URL previews keep durable file URLs and comparison order', () => {
  const urls = [
    '/file?file=%40data/studio/outputs/previous.webp',
    '/file?file=%40data/studio/outputs/current.webp',
    'https://media.example/render.png',
    'data:image/png;base64,AAAA',
  ];
  const opener = mediaViewer.imageUrlLightboxOpener(urls, 1);
  const images = imageArtifacts.normalizeImageArtifacts({
    value: opener.images,
    dataType: opener.dataType,
    mimeType: opener.mimeType || 'image/webp',
  });
  assert.equal(opener.currentIndex, 1);
  assert.deepEqual(
    images.map((item) => item.url),
    ['http://127.0.0.1:5191' + urls[0], 'http://127.0.0.1:5191' + urls[1], urls[2], urls[3]],
  );
  assert.equal(mediaViewer.imageUrlLightboxOpener([urls[0]]).currentIndex, 0);
});

test('URL previews retain scheme rejection and raw encoded node images retain base64 handling', () => {
  const opener = mediaViewer.imageUrlLightboxOpener([
    'javascript:alert(1)',
    'data:image/svg+xml,<svg/>',
    'file:///tmp/render.png',
    'blob:http://127.0.0.1:5191/untrusted',
  ]);
  assert.deepEqual(
    imageArtifacts.normalizeImageArtifacts({
      value: opener.images,
      dataType: opener.dataType,
      mimeType: 'image/webp',
    }),
    [],
  );
  assert.equal(
    imageArtifacts.normalizeImageArtifacts({
      value: 'AAAA',
      dataType: 'image',
      mimeType: 'image/png',
    })[0].url,
    'data:image/png;base64,AAAA',
  );
});

test('graph image comparison sources reject unsafe schemes before reaching image elements', () => {
  assert.equal(imageComparison.resolveGraphImageSourceUrl('javascript:alert(1)'), null);
  assert.equal(imageComparison.resolveGraphImageSourceUrl('data:image/svg+xml,<svg onload="alert(1)"/>'), null);
  assert.equal(
    imageComparison.resolveGraphImageSourceUrl('/cache/image/output'),
    'http://127.0.0.1:5191/cache/image/output',
  );
});

test('video field URL compaction removes invalid holes and arrow navigation respects media controls', () => {
  assert.deepEqual(
    mediaViewer.compactResolvedMediaUrls([null, '', '/one.mp4', 42, '/two.mp4'], (value) => `safe:${value}`),
    ['safe:/one.mp4', 'safe:/two.mp4'],
  );

  const mediaTarget = {
    closest: (selector) => (selector.includes('video') && selector.includes('[role="slider"]') ? {} : null),
  };
  assert.equal(mediaViewer.shouldIgnoreMediaViewerArrowTarget(mediaTarget), true);
  assert.equal(mediaViewer.shouldIgnoreMediaViewerArrowTarget({ closest: () => null }), false);
  assert.equal(mediaViewer.shouldIgnoreMediaViewerArrowTarget(null), false);
});

test('file-backed media previews encode backend paths and retain browser media URLs', () => {
  for (const kind of ['audio', 'video']) {
    for (const file of [
      '/home/media/clip #1.mp4',
      String.raw`C:\media\clip #1.mp4`,
      '@data/videos/clip.mp4',
      'clips/one.mov',
    ]) {
      assert.equal(
        outputUtils.fileBackedMediaPreviewUrl(file, kind),
        `http://127.0.0.1:5191/media/preview?file=${encodeURIComponent(file)}&media_kind=${kind}`,
      );
    }
    for (const value of [
      'https://media.example/clip.mp4',
      'blob:http://127.0.0.1:5191/media',
      'data:audio/wav;base64,AAAA',
    ]) {
      assert.equal(outputUtils.fileBackedMediaPreviewUrl(value, kind), value);
    }
    for (const route of [
      '/cache/node/file/0',
      '/file?file=%40data%2Fclip.mp4',
      '/media/preview?file=one&media_kind=audio',
    ]) {
      assert.equal(outputUtils.fileBackedMediaPreviewUrl(route, kind), `http://127.0.0.1:5191${route}`);
    }
    assert.equal(outputUtils.fileBackedMediaPreviewUrl('', kind), '');
    assert.equal(outputUtils.fileBackedMediaPreviewUrl('   ', kind), '');
    assert.match(
      outputUtils.fileBackedMediaPreviewUrl('javascript:alert(1)', kind),
      /\/media\/preview\?file=javascript%3A/,
    );
  }
  const asset = '/template-gallery/runtime-inputs/assets/example.mp4';
  assert.equal(outputUtils.fileBackedMediaPreviewUrl(asset, 'video'), templateAssets.resolveTemplateAssetUrl(asset));
});

test('template defaults preview from the configured asset source after upload or refresh', () => {
  const bundledPath = '/workspace/MoDiff-client/public/template-gallery/runtime-inputs/assets/example.webp';
  const imagePath = '/template-gallery/runtime-inputs/assets/example.webp';
  const videoPath = '/template-gallery/runtime-inputs/assets/example.mp4';
  const expectedImageUrl = templateAssets.resolveTemplateAssetUrl(imagePath);
  const expectedVideoUrl = templateAssets.resolveTemplateAssetUrl(videoPath);
  assert.equal(outputUtils.bundledPublicAssetUrl(bundledPath), expectedImageUrl);
  assert.equal(outputUtils.resolveStudioImageUrl(bundledPath), expectedImageUrl);
  assert.equal(outputUtils.resolveStudioVideoUrl(videoPath), expectedVideoUrl);
  assert.equal(outputUtils.bundledPublicAssetUrl('/workspace/MoDiff/data/images/user.webp'), null);
});

test('reviewed video sources use their playable derivative and keep the original for download and execution', () => {
  const urls = (source, selectedFile) =>
    templateInputPreview.videoPlaybackUrls(source, 'http://127.0.0.1:5191', selectedFile);
  const file = '@data/videos/ltx_video_video_to_video.source_video.mp4';
  const original = templateAssets.resolveTemplateAssetUrl(
    '/template-gallery/runtime-inputs/assets/233d1b3a123fceb4f3b68d2d3a9f5b4129627073b8235fe7248ae6ebdeecb554.mp4',
  );
  const playable = templateAssets.resolveTemplateAssetUrl(
    '/template-gallery/inputs/ltx_video_video_to_video.before.mp4',
  );
  assert.equal(outputUtils.fileBackedMediaPreviewUrl(file, 'video'), original);
  const localPreview = (file) =>
    'http://127.0.0.1:5191/media/preview?file=' + encodeURIComponent(file) + '&media_kind=video';
  const upload = '@data/videos/ltx_video_video_to_video.source_video_aB6-22.mp4';
  assert.deepEqual(urls(original, upload), [playable, original, localPreview(upload)]);
  assert.deepEqual(urls(original), [playable, original, localPreview(file)]);
  const mask = '@data/videos/wan_vace_outpaint_reframe.mask_video.mp4';
  const maskOriginal = outputUtils.fileBackedMediaPreviewUrl(mask, 'video');
  assert.deepEqual(urls(maskOriginal), [maskOriginal, localPreview(mask)]);
  const remote = 'https://example.com/ltx_video_video_to_video.source_video.mp4';
  assert.deepEqual(urls(remote), [remote]);
  assert.equal(outputUtils.fileBackedMediaPreviewUrl(remote, 'video'), remote);
  assert.deepEqual(urls(original, remote), [playable, original, localPreview(file)]);
});

test('embedded media frames opt out of graph drag, pan, and wheel capture', () => {
  const markup = renderToStaticMarkup(
    createElement(previewFrame.PreviewMediaFrame, { kind: 'audio' }, createElement('audio', { controls: true })),
  );
  assert.match(markup, /class="[^"]*nodrag[^"]*"/);
  assert.match(markup, /class="[^"]*nopan[^"]*"/);
  assert.match(markup, /class="[^"]*nowheel[^"]*"/);
});

test('cached audio previews are buffered into a seekable browser source', () => {
  assert.equal(mediaDownload.requiresSeekableAudioBuffer('/cache/node/audio/0?t=123'), true);
  assert.equal(mediaDownload.requiresSeekableAudioBuffer('http://127.0.0.1:8088/cache/node/audio/0?t=123'), true);
  assert.equal(mediaDownload.requiresSeekableAudioBuffer('/file?file=render.wav'), false);
  assert.equal(mediaDownload.requiresSeekableAudioBuffer('/template-gallery/render.wav'), false);
});

test('node audio controls retain a usable width and expose MoDiff-owned actions', () => {
  const markup = renderToStaticMarkup(
    createElement(audioField.default, {
      nodeId: 'audio-export',
      fieldKey: 'preview',
      value: '/file?file=render.wav',
      fieldOptions: {},
    }),
  );

  assert.match(markup, /class="[^"]*w-full min-w-0 max-w-80[^"]*"/);
  assert.match(markup, /<audio[^>]*controlsList="nodownload noplaybackrate noremoteplayback"/);
  assert.match(markup, /aria-label="Audio actions"[^>]*class="[^"]*rounded-full[^"]*"/);
});

test('video previews expose a round MoDiff actions menu and suppress the browser original-file action', () => {
  const markup = renderToStaticMarkup(
    createElement(videoField.default, {
      nodeId: 'video-export',
      fieldKey: 'preview',
      value: '/file?file=render.mp4',
      fieldOptions: {},
    }),
  );

  assert.match(markup, /aria-label="Video actions"[^>]*class="[^"]*rounded-full[^"]*"/);
  assert.match(markup, /<video[^>]*controlsList="nodownload noremoteplayback"/);
  assert.doesNotMatch(markup, /invisible[^\"]*group-hover\/video:visible/);
});

test('audio download names preserve exported filenames and reject cache route fragments', () => {
  assert.equal(
    mediaDownload.mediaDownloadName('/file?file=%2Fdata%2Faudio%2Fmix-44k.wav', 'fallback.wav'),
    'mix-44k.wav',
  );
  assert.equal(mediaDownload.mediaDownloadName('/cache/audio-export/preview/0', 'fallback.wav'), 'fallback.wav');
});

test('media imports accept popular extension fallbacks when the browser omits MIME metadata', () => {
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'mix.FLAC', type: '' }, ['audio']), 'audio');
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'camera.MOV', type: '' }, ['video']), 'video');
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'poster.AVIF', type: '' }, ['image']), 'image');
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'notes.pdf', type: '' }, ['image']), null);
  const accept = mediaImport.mediaAcceptString(['audio', 'video']);
  assert.match(accept, /audio\/\*/);
  assert.match(accept, /\.flac/);
  assert.match(accept, /video\/\*/);
  assert.match(accept, /\.mkv/);
});

test('audio-only inputs accept MP4 audio containers without misclassifying mixed pickers', () => {
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'voice-note.mp4', type: '' }, ['audio']), 'audio');
  assert.equal(mediaImport.inferImportedMediaKind({ name: 'camera.mp4', type: '' }, ['audio', 'video']), 'video');
});

test('converted downloads are offered only for backend-managed sources', () => {
  assert.equal(mediaCapabilities.canTranscodeMediaSource('http://127.0.0.1:5191/file?file=render.wav'), true);
  assert.equal(mediaCapabilities.canTranscodeMediaSource('/cache/node/audio/0'), true);
  assert.equal(mediaCapabilities.canTranscodeMediaSource('/template-gallery/render.wav'), false);
  assert.equal(mediaCapabilities.canTranscodeMediaSource('https://media.example/render.wav'), false);
});

test('media capability contracts reject malformed nested formats', () => {
  const descriptor = {
    value: 'wav',
    label: 'Wave audio',
    extension: '.wav',
    mimeType: 'audio/wav',
    sampleRates: [44100, 48000],
  };
  const payload = {
    version: 1,
    media: {
      image: {
        importExtensions: ['.png'],
        exportFormats: [{ ...descriptor, value: 'png', extension: '.png', mimeType: 'image/png' }],
      },
      video: {
        importExtensions: ['.mp4'],
        exportFormats: [{ ...descriptor, value: 'mp4', extension: '.mp4', mimeType: 'video/mp4' }],
      },
      audio: { importExtensions: ['.wav'], exportFormats: [descriptor] },
    },
  };
  assert.equal(mediaCapabilities.parseMediaCapabilities(payload).media.audio.exportFormats[0].value, 'wav');
  assert.throws(
    () =>
      mediaCapabilities.parseMediaCapabilities({
        ...payload,
        media: { ...payload.media, audio: { ...payload.media.audio, exportFormats: [null] } },
      }),
    /invalid media export format/i,
  );
  assert.throws(
    () => mediaCapabilities.parseMediaCapabilities({ ...payload, media: { image: payload.media.image } }),
    /video media capabilities/i,
  );
});

test('media export opens the native picker with its Window receiver before fetching bytes', async () => {
  const events = [];
  let written;
  const previousFetch = globalThis.fetch;
  globalThis.window.showSaveFilePicker = function () {
    assert.equal(this, globalThis.window);
    events.push('picker');
    return Promise.resolve({
      createWritable: async () => ({
        write: async (blob) => {
          events.push('write');
          written = await blob.text();
        },
        close: async () => events.push('close'),
      }),
    });
  };
  globalThis.fetch = async () => {
    events.push('fetch');
    return new Response('rendered-media', { status: 200 });
  };
  try {
    assert.equal(
      await mediaCapabilities.exportMedia('/file?file=render.wav', '../unsafe:name.wav', 'audio', null, {
        format: 'original',
      }),
      true,
    );
    assert.deepEqual(events, ['picker', 'fetch', 'write', 'close']);
    assert.equal(written, 'rendered-media');
  } finally {
    globalThis.fetch = previousFetch;
    delete globalThis.window.showSaveFilePicker;
  }
});

test('cancelling the native picker does not start a media request', async () => {
  let fetched = false;
  const previousFetch = globalThis.fetch;
  globalThis.window.showSaveFilePicker = () => Promise.reject(new DOMException('Cancelled', 'AbortError'));
  globalThis.fetch = async () => {
    fetched = true;
    return new Response('unexpected');
  };
  try {
    assert.equal(
      await mediaCapabilities.exportMedia('/file?file=render.wav', 'render.wav', 'audio', null, {
        format: 'original',
      }),
      false,
    );
    assert.equal(fetched, false);
  } finally {
    globalThis.fetch = previousFetch;
    delete globalThis.window.showSaveFilePicker;
  }
});

test('runtime optimization contracts fail closed and documentation URLs allow only HTTP(S)', () => {
  const catalog = {
    schemaVersion: 1,
    state: { activeEnvironmentId: null, previousEnvironmentId: null, enabledCapabilities: [] },
    capabilities: [
      {
        id: 'regional_compile',
        label: 'Regional compile',
        kind: 'runtime',
        summary: 'Compile repeated regions.',
        documentation: 'https://huggingface.co/docs/diffusers/',
        compatible: true,
        disabledReason: null,
        installed: true,
        installedVersion: null,
        enabled: false,
        canInstall: false,
        canEnable: true,
        automaticEligible: true,
      },
    ],
    environments: [],
    qualification: { receiptCount: 0, qualifiedCount: 0, observedCount: 0 },
  };
  assert.equal(runtimeOptimizations.parseOptimizationCatalog(catalog).capabilities.length, 1);
  assert.throws(
    () => runtimeOptimizations.parseOptimizationCatalog({ ...catalog, capabilities: [null] }),
    /invalid runtime contract/i,
  );
  assert.throws(
    () =>
      runtimeOptimizations.parseOptimizationCatalog({
        ...catalog,
        capabilities: [{ ...catalog.capabilities[0], kind: 'package', canInstall: true, canEnable: false }],
      }),
    /invalid runtime contract/i,
  );
  assert.equal(runtimeOptimizations.safeOptimizationDocumentationUrl('javascript:alert(1)'), null);
  assert.match(
    runtimeOptimizations.safeOptimizationDocumentationUrl('https://huggingface.co/docs/diffusers/'),
    /^https:/,
  );
});

test('optimization probe feedback uses the matching receipt even when HTTP succeeded', () => {
  const parse = runtimeOptimizations.parseOptimizationMutationResponse;
  const capabilityId = 'regional_compile';
  const receipt = { id: 'probe-' + '1'.repeat(32), kind: 'compatibility_probe', capabilityId, status: 'probe_failed' };
  const message = 'Compatibility probe failed. The optimization remains unavailable to Auto.';
  const response = { error: false, message, receipt };
  assert.deepEqual(parse(response, capabilityId), { message, variant: 'error' });
  assert.equal(parse({ ...response, message: undefined }, capabilityId).variant, 'error');
  const passed = {
    ...response,
    message: 'Compatibility probe passed.',
    receipt: { ...receipt, status: 'probe_passed' },
  };
  assert.deepEqual(parse(passed, capabilityId), { message: passed.message, variant: 'success' });
  assert.deepEqual(parse({ error: false, message: 'Opt-in enabled.' }), {
    message: 'Opt-in enabled.',
    variant: 'success',
  });
  for (const invalid of [
    undefined,
    null,
    { ...receipt, status: 'unverified' },
    { ...receipt, kind: 'workload' },
    { ...receipt, capabilityId: 'channels_last' },
  ]) {
    assert.throws(() => parse({ ...response, receipt: invalid }, capabilityId), /invalid runtime contract/i);
  }
});

test('optimization reviews accept baselines in history and show only Auto-eligible observed workloads', () => {
  const { parseOptimizationCatalog, parseOptimizationReceipts, reviewableOptimizationReceipts } = runtimeOptimizations;
  const capability = {
    id: 'regional_compile',
    kind: 'runtime',
    label: 'Regional compile',
    summary: 'Compile repeated regions.',
    documentation: 'https://huggingface.co/docs/diffusers/',
    enabled: true,
    canInstall: false,
    canEnable: true,
    automaticEligible: true,
  };
  const hub = { ...capability, id: 'hub_attention_kernels', automaticEligible: false };
  const catalog = parseOptimizationCatalog({ schemaVersion: 1, capabilities: [capability, hub] });
  const baseline = {
    id: 'baseline-' + '0'.repeat(32),
    kind: 'workload_baseline',
    status: 'observed',
    capabilityId: null,
  };
  const workload = {
    id: 'workload-' + '1'.repeat(32),
    kind: 'workload',
    status: 'observed',
    capabilityId: capability.id,
  };
  const { receipts } = parseOptimizationReceipts({
    schemaVersion: 1,
    receipts: [
      baseline,
      workload,
      { ...workload, capabilityId: hub.id },
      { ...workload, status: 'qualified' },
      { ...workload, capabilityId: 'unknown' },
    ],
  });
  assert.deepEqual(reviewableOptimizationReceipts(receipts, catalog), [workload]);
  assert.deepEqual(reviewableOptimizationReceipts(receipts, null), []);
  assert.throws(
    () => parseOptimizationReceipts({ schemaVersion: 1, receipts: [{ ...workload, capabilityId: null }] }),
    /invalid runtime contract/i,
  );
  assert.throws(
    () => parseOptimizationCatalog({ schemaVersion: 1, capabilities: [{ ...hub, automaticEligible: 'false' }] }),
    /invalid runtime contract/i,
  );
});

test('Gallery collection full-size previews retain recorded URL order and selected item identity', () => {
  const urls = [
    '/file?file=%40data%2Fstudio%2Foutputs%2Flayer0.webp',
    '/file?file=%40data%2Fstudio%2Foutputs%2Flayer1.webp',
    '/file?file=%40data%2Fstudio%2Foutputs%2Flayer2.webp',
  ];
  const opener = mediaViewer.outputImageLightboxOpener({
    url: urls[2],
    displayType: 'image_collection',
    mediaItems: urls.map((url, index) => ({ url, index: 2 - index })),
  });
  assert.deepEqual(
    opener.images,
    urls.map((url) => 'http://127.0.0.1:5191' + url),
  );
  assert.equal(opener.currentIndex, 2);
  assert.equal(opener.dataType, 'url');
  assert.equal(opener.mimeType, null);
});

test('Gallery collection selection follows canonical URL filtering without admitting unsafe schemes', () => {
  const urls = [
    'javascript:alert(1)',
    '/file?file=first.webp',
    'data:image/svg+xml,<svg onload="alert(1)"/>',
    ' /file?file=selected.webp ',
    'file:///tmp/untrusted.png',
    'blob:http://127.0.0.1:5191/untrusted',
    'data:text/html,<script>1</script>',
    'data:image/png;base64,AAAA',
  ];
  const opener = mediaViewer.outputImageLightboxOpener({
    url: ' /file?file=selected.webp ',
    displayType: 'image_collection',
    mediaItems: urls.map((url, index) => ({ url, index })),
  });
  assert.deepEqual(opener.images, [
    'http://127.0.0.1:5191/file?file=first.webp',
    'http://127.0.0.1:5191/file?file=selected.webp',
    'data:image/png;base64,AAAA',
  ]);
  assert.equal(opener.currentIndex, 1);
});

test('Gallery single images and empty collections retain the ordinary one-image fallback', () => {
  const url = '/file?file=single.webp';
  for (const output of [
    { url, displayType: 'image', mediaItems: [{ url: '/file?file=other.webp', index: 0 }] },
    { url, displayType: 'image_collection', mediaItems: [] },
    { url, displayType: 'image_collection' },
  ]) {
    assert.deepEqual(mediaViewer.outputImageLightboxOpener(output), {
      images: ['http://127.0.0.1:5191/file?file=single.webp'],
      currentIndex: 0,
      dataType: 'url',
      mimeType: null,
    });
  }
});
