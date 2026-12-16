import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Brush, Eraser, RotateCcw, RotateCw, Save, Trash2, X } from 'lucide-react';

import { ModiffFieldShell, SectionHeader, StudioButton, StudioChip, StudioSlider } from '../ui';
import { cx } from '../utils/classNames';
import config from '../../app.config';

function sourceUrl(value: string) {
  return /^(?:blob:|data:|https?:|\/cache\/|\/file\?)/i.test(value)
    ? value
    : config.serverAddress + '/file?file=' + encodeURIComponent(value);
}
const OPACITY_CLASSES: Record<number, string> = {
  25: 'opacity-25',
  50: 'opacity-50',
  75: 'opacity-75',
  100: 'opacity-100',
};

type MaskMode = 'brush' | 'erase';

type StudioMaskEditorProps = {
  sourceImage?: string;
  maskImage?: string;
  onSave: (maskImage: string) => void;
  onCancel: () => void;
};

export function StudioMaskEditor({ sourceImage, maskImage, onCancel, onSave }: StudioMaskEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPoint = useRef<[number, number] | null>(null);
  const [loadToken] = useState(() => ({ version: 0 }));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<MaskMode>('brush');
  const [brushSize, setBrushSize] = useState(34);
  const [overlayOpacity, setOverlayOpacity] = useState(50);
  const [history, setHistory] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  const snapshot = () => canvasRef.current?.toDataURL('image/png') ?? '';

  const pushHistory = () => {
    const current = snapshot();
    if (!current) return;
    setHistory((items) => [current, ...items].slice(0, 20));
    setRedoStack([]);
  };

  const loadMask = useCallback(
    (value: string) => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext('2d');
      if (!canvas || !context) return;
      const image = new Image();
      const token = ++loadToken.version;
      setReady(false);
      image.onload = () => {
        if (token !== loadToken.version) return;
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = 'black';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        setReady(true);
      };
      image.onerror = () => {
        if (token === loadToken.version) setError('Could not open the existing mask.');
      };
      image.src = sourceUrl(value);
    },
    [loadToken],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    setReady(false);
    setError('');
    setHistory([]);
    setRedoStack([]);
    drawingRef.current = false;
    const start = (width: number, height: number) => {
      if (!active) return;
      if (width * height > 16000000) {
        setError('The mask editor supports up to 16 megapixels.');
        return;
      }
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.fillStyle = 'black';
      context.fillRect(0, 0, width, height);
      if (maskImage) loadMask(maskImage);
      else setReady(true);
    };
    if (sourceImage || maskImage) {
      const image = new Image();
      image.onload = () => start(image.naturalWidth, image.naturalHeight);
      image.onerror = () => {
        if (active) setError('Relink the source before editing its mask.');
      };
      image.src = sourceUrl((sourceImage || maskImage)!);
    } else start(512, 512);
    return () => {
      active = false;
      loadToken.version++;
    };
  }, [sourceImage, maskImage, loadToken, loadMask]);

  const drawAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    if (lastPoint.current) {
      context.beginPath();
      context.moveTo(...lastPoint.current);
      context.lineTo(x, y);
      context.strokeStyle = mode === 'brush' ? 'white' : 'black';
      context.lineWidth = brushSize;
      context.lineCap = 'round';
      context.stroke();
    }
    lastPoint.current = [x, y];
    context.beginPath();
    context.arc(x, y, brushSize / 2, 0, Math.PI * 2);
    context.fillStyle = mode === 'brush' ? 'white' : 'black';
    context.fill();
  };

  const handlePointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!ready || !event.isPrimary || event.button !== 0) return;
    lastPoint.current = null;
    pushHistory();
    drawingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawAt(event);
  };

  const handlePointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !event.isPrimary) return;
    drawAt(event);
  };

  const handlePointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.isPrimary) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const undo = () => {
    const previous = history[0];
    if (!previous) return;
    const current = snapshot();
    setRedoStack((items) => (current ? [current, ...items].slice(0, 20) : items));
    setHistory((items) => items.slice(1));
    loadMask(previous);
  };

  const redo = () => {
    const next = redoStack[0];
    if (!next) return;
    const current = snapshot();
    setHistory((items) => (current ? [current, ...items].slice(0, 20) : items));
    setRedoStack((items) => items.slice(1));
    loadMask(next);
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    pushHistory();
    context.fillStyle = 'black';
    context.fillRect(0, 0, canvas.width, canvas.height);
  };

  const invert = () => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    pushHistory();
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < imageData.data.length; index += 4) {
      imageData.data[index] = 255 - (imageData.data[index] ?? 0);
      imageData.data[index + 1] = 255 - (imageData.data[index + 1] ?? 0);
      imageData.data[index + 2] = 255 - (imageData.data[index + 2] ?? 0);
      imageData.data[index + 3] = 255;
    }
    context.putImageData(imageData, 0, 0);
  };

  return (
    <section>
      <SectionHeader title="Mask editor" />
      <div className="grid gap-2">
        {error && <p role="alert">{error}</p>}
        <div className="relative mx-auto max-w-full overflow-hidden border border-modiff-border bg-modiff-bg">
          {sourceImage && (
            <img
              src={sourceUrl(sourceImage)}
              alt="Source overlay"
              className={cx('absolute inset-0 h-full w-full object-contain', OPACITY_CLASSES[overlayOpacity])}
            />
          )}
          <canvas
            ref={canvasRef}
            className="relative z-10 block h-auto max-h-[60vh] max-w-full touch-none mix-blend-screen"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
        </div>
        <div className="flex flex-wrap gap-1">
          <StudioChip active={mode === 'brush'} onClick={() => setMode('brush')}>
            <Brush size={13} /> Brush
          </StudioChip>
          <StudioChip active={mode === 'erase'} onClick={() => setMode('erase')}>
            <Eraser size={13} /> Erase
          </StudioChip>
          <StudioChip onClick={invert}>Invert</StudioChip>
          <StudioChip onClick={clear}>
            <Trash2 size={13} /> Clear
          </StudioChip>
          <StudioChip onClick={undo} disabled={history.length === 0}>
            <RotateCcw size={13} /> Undo
          </StudioChip>
          <StudioChip onClick={redo} disabled={redoStack.length === 0}>
            <RotateCw size={13} /> Redo
          </StudioChip>
        </div>
        <ModiffFieldShell label={`Brush size: ${brushSize}`}>
          <StudioSlider min={4} max={120} value={brushSize} onChange={setBrushSize} />
        </ModiffFieldShell>
        <div>
          <p className="mb-1 text-xs text-modiff-subtle-text">Source overlay: {overlayOpacity}%</p>
          <div className="flex flex-wrap gap-1">
            {[25, 50, 75, 100].map((value) => (
              <StudioChip key={value} active={overlayOpacity === value} onClick={() => setOverlayOpacity(value)}>
                {value}%
              </StudioChip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <StudioButton disabled={!ready} tone="primary" icon={<Save size={15} />} onClick={() => onSave(snapshot())}>
            Save mask
          </StudioButton>
          <StudioButton tone="ghost" icon={<X size={15} />} onClick={onCancel}>
            Cancel
          </StudioButton>
        </div>
      </div>
    </section>
  );
}
