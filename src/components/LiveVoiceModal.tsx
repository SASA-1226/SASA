import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Volume2,
  X,
} from 'lucide-react';

interface LiveTurnItem {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface LiveVoiceModalProps {
  open: boolean;
  onClose: (turns?: LiveTurnItem[]) => void;
}

const PRESET_VOICES = [
  { id: 'Kore', label: 'Kore (دافئ وواضح)' },
  { id: 'Zephyr', label: 'Zephyr (سلس وطبيعي)' },
  { id: 'Puck', label: 'Puck (حيوي وسريع)' },
  { id: 'Charon', label: 'Charon (عميق ورصين)' },
];

const ARABIC_DIALECTS = [
  { id: 'auto', label: 'تلقائي (يفهم كل اللهجات العربية)' },
  { id: 'egyptian', label: 'المصرية (ودي وسلس)' },
  { id: 'gulf', label: 'الخليجية (واضح ومهذب)' },
  { id: 'levantine', label: 'الشامية (دافئ وقريب)' },
];

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buf = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

export const LiveVoiceModal: React.FC<LiveVoiceModalProps> = ({ open, onClose }) => {
  const [voiceName, setVoiceName] = useState('Kore');
  const [dialect, setDialect] = useState('auto');
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [turns, setTurns] = useState<LiveTurnItem[]>([]);
  const [textInput, setTextInput] = useState('');
  const [speakingActive, setSpeakingActive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const mutedRef = useRef(false);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const clearScheduledAudio = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // ignore stopped source
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextPlayTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextPlayTimeRef.current = 0;
    }
    setSpeakingActive(false);
  }, []);

  const teardownSession = useCallback(() => {
    clearScheduledAudio();
    try {
      processorRef.current?.disconnect();
    } catch {
      // ignore
    }
    processorRef.current = null;

    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getTracks()) t.stop();
      micStreamRef.current = null;
    }

    inputCtxRef.current?.close().catch(() => {});
    inputCtxRef.current = null;
    outputCtxRef.current?.close().catch(() => {});
    outputCtxRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
  }, [clearScheduledAudio]);

  const appendTurnDelta = useCallback((role: 'user' | 'model', delta: string) => {
    const clean = delta;
    if (!clean) return;
    setTurns((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role) {
        return [
          ...prev.slice(0, -1),
          { ...last, text: `${last.text}${clean}` },
        ];
      }
      return [...prev, { id: crypto.randomUUID(), role, text: clean }];
    });
  }, []);

  const schedulePcmChunk = useCallback((base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const samples = base64Pcm16ToFloat32(base64Pcm);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, nextPlayTimeRef.current || now + 0.02);
    nextPlayTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    setSpeakingActive(true);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        setSpeakingActive(false);
      }
    };
    source.start(startAt);
  }, []);

  const startLiveCall = useCallback(async () => {
    teardownSession();
    setStatus('connecting');
    setErrorMsg(null);
    setTurns([]);

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      micStreamRef.current = micStream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextPlayTimeRef.current = outputCtx.currentTime;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(
        `${protocol}//${window.location.host}/api/live-voice?voice=${encodeURIComponent(voiceName)}&dialect=${encodeURIComponent(dialect)}`
      );
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            data?: string;
            text?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            setStatus('live');
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcmChunk(msg.data);
          } else if (msg.type === 'inputTranscript' && msg.text) {
            appendTurnDelta('user', msg.text);
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTurnDelta('model', msg.text);
          } else if (msg.type === 'interrupted') {
            clearScheduledAudio();
          } else if (msg.type === 'error') {
            setStatus('error');
            setErrorMsg(msg.message || 'تعذر متابعة المكالمة الصوتية.');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        setStatus('error');
        setErrorMsg('تعذر الاتصال بخادم الصوت التفاعلي.');
      };

      const source = inputCtx.createMediaStreamSource(micStream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        const activeWs = wsRef.current;
        if (!activeWs || activeWs.readyState !== WebSocket.OPEN || mutedRef.current) {
          return;
        }
        const pcmBase64 = float32ToBase64Pcm16(e.inputBuffer.getChannelData(0));
        activeWs.send(JSON.stringify({ type: 'audio', data: pcmBase64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err) {
      teardownSession();
      setStatus('error');
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'يرجى السماح بالوصول إلى الميكروفون لبدء المحادثة الصوتية.'
      );
    }
  }, [appendTurnDelta, clearScheduledAudio, dialect, schedulePcmChunk, teardownSession, voiceName]);

  useEffect(() => {
    if (!open) {
      teardownSession();
      setStatus('idle');
    }
  }, [open, teardownSession]);

  const handleShareScreenSnap = async () => {
    const activeWs = wsRef.current;
    if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1280, video.videoWidth || 1280);
      canvas.height = Math.round(
        (canvas.width / Math.max(1, video.videoWidth || 1280)) *
          (video.videoHeight || 720)
      );
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      for (const track of stream.getTracks()) track.stop();
      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      const base64 = jpegDataUrl.split(',')[1];
      if (base64) {
        activeWs.send(
          JSON.stringify({ type: 'video', data: base64, mimeType: 'image/jpeg' })
        );
        appendTurnDelta('user', ' [تم إرسال لقطة شاشة للتحليل]');
      }
    } catch {
      // user canceled screen picker
    }
  };

  const handleSendTextToLive = (e: React.FormEvent) => {
    e.preventDefault();
    const activeWs = wsRef.current;
    const trimmed = textInput.trim();
    if (!trimmed || !activeWs || activeWs.readyState !== WebSocket.OPEN) return;
    activeWs.send(JSON.stringify({ type: 'text', text: trimmed }));
    appendTurnDelta('user', trimmed);
    setTextInput('');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                status === 'live'
                  ? 'bg-emerald-500/15 text-emerald-500'
                  : 'bg-blue-600/15 text-blue-500'
              }`}
            >
              <Radio className={`w-4 h-4 ${status === 'live' ? 'animate-pulse' : ''}`} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                المحادثة الصوتية والمرئية المباشرة
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {status === 'live'
                  ? speakingActive
                    ? 'صاصا يتحدث الآن...'
                    : muted
                      ? 'الميكروفون مكتوم'
                      : 'متصل — تحدّث بحرية أو شارك لقطة شاشة'
                  : status === 'connecting'
                    ? 'جاري فتح القناة الصوتية الفورية...'
                    : 'اختر الصوت واضغط بدء المكالمة'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              teardownSession();
              onClose(turns);
            }}
            className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {status === 'idle' && (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-blue-600/10 text-blue-500 flex items-center justify-center">
                <Volume2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  تحدّث مع صاصا بالصوت الحقيقي لحظة بلحظة
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  يفهم اللهجات العربية (المصرية، الخليجية، الشامية، والفصحى) ويرد بصوت بشري طبيعي مع دعم تحليل لقطات الشاشة.
                </p>
              </div>
              <div className="max-w-xs mx-auto space-y-2.5 text-right">
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    نبرة الصوت
                  </span>
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100"
                  >
                    {PRESET_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                    اللهجة العربية
                  </span>
                  <select
                    value={dialect}
                    onChange={(e) => setDialect(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100"
                  >
                    {ARABIC_DIALECTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={startLiveCall}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>بدء المكالمة الصوتية</span>
              </button>
            </div>
          )}

          {status === 'connecting' && (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-500 mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                جاري الاتصال بخدمة الصوت الحي وتفعيل الميكروفون...
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300 space-y-2">
              <p>{errorMsg}</p>
              <button
                type="button"
                onClick={startLiveCall}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-semibold cursor-pointer"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {turns.length > 0 && (
            <div className="space-y-2.5">
              {turns.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    t.role === 'user'
                      ? 'bg-slate-100 dark:bg-[#1B2230] text-slate-900 dark:text-slate-100 mr-6'
                      : 'bg-blue-600/10 border border-blue-500/20 text-slate-900 dark:text-slate-100 ml-6'
                  }`}
                >
                  <span className="block text-[10px] font-semibold opacity-60 mb-1">
                    {t.role === 'user' ? 'أنت' : 'صاصا'}
                  </span>
                  {t.text}
                </div>
              ))}
            </div>
          )}
        </div>

        {status === 'live' && (
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3 bg-slate-50/70 dark:bg-[#0F141D]">
            <form onSubmit={handleSendTextToLive} className="flex items-center gap-2">
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder="أو اكتب رسالة سريعة أثناء المكالمة..."
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C28] text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!textInput.trim()}
                className="p-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 cursor-pointer"
                title="إرسال"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  muted
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                <span>{muted ? 'إلغاء الكتم' : 'كتم الصوت'}</span>
              </button>

              <button
                type="button"
                onClick={handleShareScreenSnap}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-200/80 dark:bg-slate-800 hover:bg-slate-300/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <Camera className="w-4 h-4 text-blue-500" />
                <span>لقطة شاشة للمكالمة</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  teardownSession();
                  onClose(turns);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>إنهاء وحفظ</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
