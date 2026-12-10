import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

for (const entry of ['saved example', 'fresh starter'] as const)
  test('all seven video source tools on the VACE ' + entry, async ({ page, request }, info) => {
    test.skip(process.env.MODIFF_NODE_UX_ISOLATED !== '1', 'Writes short diagnostic media on an isolated worker');
    test.setTimeout(210000);
    const root = process.env.MODIFF_BACKEND_ROOT ?? path.resolve('../MoDiff');
    const py =
      process.env.MODIFF_BACKEND_PYTHON ??
      path.join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
    const ffmpeg = execFileSync(py, ['-c', 'import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())'], {
      encoding: 'utf8',
    }).trim();
    const media = (name: string, input: string, args: string[]) => {
      const output = info.outputPath(name);
      execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', input, ...args, output]);
      return output;
    };
    const picture = media('picture.mp4', 'testsrc2=s=160x96:r=10:d=2', ['-c:v', 'libx264', '-bf', '0']);
    const pose = media('body.mp4', 'color=blue:s=160x96:r=10:d=2', ['-c:v', 'libx264', '-bf', '0']);
    const face = media('face.mp4', 'color=green:s=64x64:r=10:d=2', ['-c:v', 'libx264', '-bf', '0']);
    const speech = media('speech.wav', 'sine=f=400:r=8000:d=0.5', ['-c:a', 'pcm_s16le']);
    const still = media('still.png', 'color=red:s=100x60', ['-frames:v', '1']);
    const example = path.join(root, 'data/graphs/studio/wan-vace-pipeline/video-inpaint.json');
    const graph = JSON.parse(readFileSync(example, 'utf8'));
    let owner = graph.edges.find(
      (edge: { targetHandle: string; target: string }) => edge.target === 'node-06' && edge.targetHandle === 'video',
    )?.source;
    expect(owner).toBe('node-05');
    await page.setViewportSize(entry === 'fresh starter' ? { width: 1280, height: 720 } : { width: 1440, height: 920 });
    await page.goto('/');
    await expect(page.getByTestId('startup-workspace-gate')).toHaveCount(0, { timeout: 120000 });
    if (entry === 'saved example') {
      const open = page.waitForEvent('filechooser');
      await page.getByTestId('task-launcher').getByRole('button', { name: 'Import workflow file' }).click();
      await (await open).setFiles(example);
    } else {
      const reply = await request.post(
        (process.env.MODIFF_LIVE_BACKEND_URL ?? 'http://127.0.0.1:8088') + '/operations/starter',
        {
          data: { pipelineClass: 'WanVACEPipeline', task: 'video_inpaint' },
        },
      );
      expect(reply.ok()).toBe(true);
      await page.getByTestId('task-launcher').getByRole('button', { name: 'Close', exact: true }).click();
      owner = await page.evaluate(
        async (raw) => {
          const { useFlowStore } = await import('/src/stores/useFlowStore.ts');
          const { useNodesStore } = await import('/src/stores/useNodeStore.ts');
          const { parseOperationStarter } = await import('/src/workflow/operationStarterRequest.ts');
          const { createWorkflowDraft } = await import('/src/workflow/workflowDraft.ts');
          const { prepareWorkflowForManualInsertion } = await import('/src/studio/manualGraphInsertion.ts');
          const registry = useNodesStore.getState();
          const starter = parseOperationStarter(raw, 'WanVACEPipeline', 'video_inpaint', registry.operationContracts);
          const draft = createWorkflowDraft(starter, registry.nodesRegistry).graph;
          const source = draft.nodes.find(
            (n) =>
              n.data.module === 'modules.Video' &&
              n.data.action === 'Load' &&
              draft.edges.some((e) => e.source === n.id && e.targetHandle === 'video'),
          );
          if (!source) throw Error('Fresh VACE starter has no connected picture source.');
          prepareWorkflowForManualInsertion();
          useFlowStore.getState().replaceGraph(draft);
          return source.id;
        },
        await reply.json(),
      );
    }
    const card = page.locator('.react-flow__node[data-id="' + owner + '"]');
    const sourceInput = card.locator('input[type=file]');
    await expect(sourceInput).toBeEnabled({ timeout: 90000 });
    await sourceInput.setInputFiles(picture);
    await card.getByRole('button', { name: 'Edit clip' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit clip' });
    const tools = dialog.getByRole('navigation', { name: 'Source guidance tools' });
    const pick = (name: string) => tools.getByRole('button', { name, exact: true }).click();
    const upload = async (label: string, file: string) => {
      const chooser = page.waitForEvent('filechooser');
      await dialog.getByRole('button', { name: label, exact: true }).click();
      await (await chooser).setFiles(file);
    };
    const player = dialog.getByLabel('Source clip', { exact: true });
    const seek = async (t: number) => {
      await player.evaluate((el: HTMLVideoElement, target) => {
        el.pause();
        el.currentTime = target;
      }, t);
      // Assigning currentTime can finish before the browser delivers timeupdate.
      // Place the next anchor only once the editor's actual playhead has moved.
      await expect
        .poll(async () => Number(await dialog.getByLabel('Time (s)', { exact: true }).inputValue()))
        .toBeCloseTo(t, 2);
    };
    await pick('Reference frames');
    await expect(dialog.getByRole('button', { name: 'Mark this frame' })).toBeEnabled({ timeout: 90000 });
    await dialog.getByRole('button', { name: 'Mark this frame' }).click();
    await seek(1);
    await dialog.getByRole('button', { name: 'Mark this frame' }).click();
    await expect(dialog.getByRole('button', { name: /Frame 2 ·/ })).toBeVisible();
    await pick('Track a region');
    const track = dialog.getByRole('button', { name: 'Mark an object to track', exact: true });
    await track.click();
    const mask = dialog.getByLabel('Clip region overlay');
    await mask.scrollIntoViewIfNeeded();
    const box = (await mask.boundingBox())!;
    const frame = (await player.boundingBox())!;
    expect(frame.width).toBeGreaterThan(400);
    expect(frame.height).toBeLessThanOrEqual(page.viewportSize()!.height * 0.42 + 1);
    expect(Math.abs(frame.width / frame.height - 160 / 96)).toBeLessThan(0.01);
    expect(Math.abs(box.x - frame.x) + Math.abs(box.y - frame.y)).toBeLessThan(1);
    expect(Math.abs(box.width - frame.width) + Math.abs(box.height - frame.height)).toBeLessThan(1);
    await page.screenshot({ path: info.outputPath('source-video-editor.png') });
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.57, { steps: 4 });
    await page.mouse.up();
    await pick('Camera movement');
    await dialog.getByRole('button', { name: 'Place movement' }).click();
    await expect(dialog.getByLabel('Camera framing on source')).toBeVisible();
    await pick('Subject path');
    const pathOverlay = dialog.getByLabel('Subject path on source');
    await pathOverlay.focus();
    await pathOverlay.press('ArrowRight');
    await seek(1.4);
    await pathOverlay.press('ArrowLeft');
    await expect(dialog.getByRole('button', { name: /Point 2 ·/ })).toBeVisible();
    await pick('Driving speech');
    await upload('Choose speech recording', speech);
    await expect(dialog.getByRole('button', { name: 'Audition with picture' })).toBeEnabled();
    await dialog.getByRole('button', { name: 'Audition with picture' }).click();
    await expect(dialog.getByRole('button', { name: 'Stop audition' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Stop audition' }).click();
    await pick('Pose and face');
    if (entry === 'saved example') {
      await upload('Choose body-pose clip', pose);
      await expect(dialog.getByRole('button', { name: 'Replace body-pose clip' })).toBeVisible();
      await upload('Choose face clip', face);
      await expect(dialog.getByRole('button', { name: 'Replace face clip' })).toBeVisible();
    } else {
      await seek(0.2);
      await dialog.getByRole('button', { name: 'Mark performer on this frame' }).click();
      const joints = dialog.getByRole('group', { name: 'Performer joints and face crop' });
      await joints.getByRole('slider', { name: 'Nose', exact: true }).press('ArrowLeft');
      await seek(1.5);
      await joints.getByRole('slider', { name: 'Face lower right' }).press('ArrowRight');
      await expect(dialog.getByRole('button', { name: /Pose 2 ·/ })).toBeVisible();
      await page.screenshot({ path: info.outputPath('manual-performer-on-clip.png') });
    }
    const apply = page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith('/media/source-edit') && r.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Apply to source' }).click();
    const res = await apply;
    expect(await res.text()).toContain('reference-00.png');
    expect(res.ok()).toBe(true);
    const record = await res.json();
    expect(Object.keys(record.outputs)).toEqual(
      expect.arrayContaining(['reference-00', 'reference-01', 'pose', 'face', 'mask', 'shot-plan']),
    );
    expect(record.referenceSamples.map((s: { time: number }) => s.time)).toEqual([0, 1]);
    expect(record.recipe.cameraKeys).toHaveLength(2);
    expect(record.recipe.videoRegions).toEqual(
      expect.arrayContaining([expect.objectContaining({ followMotion: true })]),
    );
    expect(record.recipe.subjectPath).toHaveLength(2);
    expect(record.recipe.speechGuide.file).toContain('@data/source-originals/');
    await expect(dialog).toHaveCount(0);
    await card.getByRole('button', { name: 'Edit clip' }).click();
    await pick('Reference frames');
    await expect(dialog.getByRole('button', { name: /Frame 2 ·/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await card.getByText('Source options', { exact: true }).click();
    await card.getByRole('button', { name: 'Create clip from stills' }).click();
    const seq = page.getByRole('dialog', { name: 'Create clip from stills' });
    const sc = page.waitForEvent('filechooser');
    await seq.getByRole('button', { name: 'Add still' }).click();
    await (await sc).setFiles(still);
    await expect(seq.getByLabel('Frames for still.png')).toBeVisible();
    const rendered = page.waitForResponse(
      (r) => new URL(r.url()).pathname.endsWith('/media/source-edit') && r.request().method() === 'POST',
    );
    await seq.getByRole('button', { name: 'Preview edit' }).click();
    expect((await (await rendered).json()).recipe.stills[0].frames).toBe(24);
    await seq.getByRole('button', { name: 'Cancel', exact: true }).click();
  });
