import { useEffect, useRef, useState } from 'react';
import { ModiffFieldShell, StudioButton } from '../../ui';
import { Choice } from './Fields';

function wav(buffer: AudioBuffer) {
  const channels = buffer.numberOfChannels,
    count = buffer.length,
    rate = buffer.sampleRate;
  const bytes = new ArrayBuffer(44 + count * channels * 2),
    view = new DataView(bytes);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, bytes.byteLength - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, bytes.byteLength - 44, true);
  const samples = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i));
  let index = 44;
  for (let i = 0; i < count; i++)
    for (const channel of samples) {
      const value = Math.max(-1, Math.min(1, channel[i]!));
      view.setInt16(index, Math.round(value * (value < 0 ? 32768 : 32767)), true);
      index += 2;
    }
  return new File([bytes], 'recording-' + crypto.randomUUID() + '.wav', { type: 'audio/wav' });
}
export function RecordAudio({ keep }: { keep: (file: File) => Promise<void> }) {
  const [status, setStatus] = useState('ready'),
    [message, setMessage] = useState(''),
    [take, setTake] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [inputId, setInputId] = useState('default');
  const [peak, setPeak] = useState(0);
  const meter = useRef<{ context: AudioContext; frame: number } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null),
    stream = useRef<MediaStream | null>(null),
    epoch = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const recording = status === 'recording';
  const live = () => {
    clearTimeout(timer.current);
    if (meter.current) {
      cancelAnimationFrame(meter.current.frame);
      void meter.current.context.close().catch(() => {});
      meter.current = null;
    }
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  };
  useEffect(() => {
    const devices = navigator.mediaDevices;
    if (!devices?.enumerateDevices) return;
    let active = true;
    const refresh = () => {
      void devices
        .enumerateDevices()
        .then((list) => {
          if (active) setInputs(list.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'));
        })
        .catch(() => {});
    };
    refresh();
    devices.addEventListener('devicechange', refresh);
    return () => {
      active = false;
      devices.removeEventListener('devicechange', refresh);
    };
  }, [recording]);
  useEffect(
    () => () => {
      epoch.current++;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      live();
    },
    [],
  );
  useEffect(() => {
    if (!take) {
      setUrl('');
      return;
    }
    const link = URL.createObjectURL(take);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [take]);
  async function record() {
    const token = ++epoch.current;
    setStatus('requesting');
    setMessage('');
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw new Error('Recording requires microphone access in a secure browser window.');
      const media = await navigator.mediaDevices.getUserMedia({
        audio: inputId === 'default' ? true : { deviceId: { exact: inputId } },
      });
      if (token !== epoch.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      const device = new MediaRecorder(media);
      recorder.current = device;
      const monitor = new AudioContext();
      meter.current = { context: monitor, frame: 0 };
      const analyser = monitor.createAnalyser();
      analyser.fftSize = 512;
      monitor.createMediaStreamSource(media).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        if (!meter.current || epoch.current !== token) return;
        if (now - last >= 100) {
          analyser.getFloatTimeDomainData(samples);
          let maximum = 0;
          for (const sample of samples) maximum = Math.max(maximum, Math.abs(sample));
          setPeak(maximum);
          last = now;
        }
        meter.current.frame = requestAnimationFrame(tick);
      };
      meter.current.frame = requestAnimationFrame(tick);
      const parts: Blob[] = [];
      device.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      device.onstop = async () => {
        if (token !== epoch.current) return;
        live();
        setStatus('preparing');
        let context: AudioContext | undefined;
        try {
          context = new AudioContext();
          const data = await new Blob(parts, { type: device.mimeType }).arrayBuffer();
          const file = wav(await context.decodeAudioData(data));
          if (token === epoch.current) {
            setTake(file);
            setStatus('ready');
          }
        } catch (e) {
          if (token === epoch.current) {
            setMessage(String(e));
            setStatus('ready');
          }
        } finally {
          await context?.close();
        }
      };
      device.onerror = () => {
        if (token !== epoch.current) return;
        epoch.current++;
        live();
        setStatus('ready');
        setMessage('Recording stopped. Check the microphone and try again.');
      };
      device.start();
      setStatus('recording');
      setMessage(media.getAudioTracks()[0]?.label ?? 'Recording');
      timer.current = setTimeout(() => {
        if (device.state === 'recording') device.stop();
      }, 300000);
    } catch (e) {
      if (token === epoch.current) {
        live();
        setMessage(String(e));
        setStatus('ready');
      }
    }
  }
  return (
    <div className="space-y-3">
      {status === 'ready' && inputs.length > 0 && (
        <Choice
          label="Microphone"
          value={inputId}
          change={setInputId}
          values={[
            ['default', 'System default'],
            ...inputs.map((d, i) => [d.deviceId, d.label || 'Microphone ' + (i + 1)] as [string, string]),
          ]}
        />
      )}
      {status === 'recording' && (
        <ModiffFieldShell label="Input level">
          <meter aria-label="Input level" min={0} max={1} value={peak} className="w-full" />
          <span>{peak > 0.0001 ? (20 * Math.log10(peak)).toFixed(0) + ' dBFS' : 'Quiet'}</span>
        </ModiffFieldShell>
      )}
      {url && <audio className="w-full" controls src={url} />}
      <div className="flex gap-2">
        {status === 'recording' ? (
          <StudioButton onClick={() => recorder.current?.stop()}>Stop recording</StudioButton>
        ) : (
          <StudioButton disabled={status !== 'ready'} onClick={() => void record()}>
            {take ? 'Retake' : 'Start recording'}
          </StudioButton>
        )}
        {take && (
          <StudioButton
            disabled={status !== 'ready'}
            tone="primary"
            onClick={() => {
              setStatus('saving');
              void keep(take).catch((e) => {
                setMessage(String(e));
                setStatus('ready');
              });
            }}
          >
            Keep take
          </StudioButton>
        )}
      </div>
      <p role="status">{message}</p>
    </div>
  );
}
