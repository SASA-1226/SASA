import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileAudio,
  Globe,
  Loader2,
  Mic,
  Music,
  Square,
  Volume2,
  ImagePlus,
  X,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';
import { fileToAttachment } from '../lib/storage';
import { synthesizeCompositionToWav } from '../lib/freeMediaSynth';

interface AudioMusicStudioProps {
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onSendTranscriptToChat: (transcript: string) => void;
}

type StudioTab = 'tts' | 'transcribe' | 'music';

const VOICES = [
  { id: 'Kore', label: 'كوري — واضح ومتزن' },
  { id: 'Puck', label: 'باك — حيوي ومشرق' },
  { id: 'Charon', label: 'شارون — عميق وهادئ' },
  { id: 'Fenrir', label: 'فنرير — قوي ورصين' },
  { id: 'Zephyr', label: 'زيفير — ناعم وسلس' },
];

export const AudioMusicStudio: React.FC<AudioMusicStudioProps> = ({
  onSaveCreation,
  onSendTranscriptToChat,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>('tts');

  // TTS state
  const [ttsText, setTtsText] = useState('');
  const [voiceName, setVoiceName] = useState('Kore');
  const [voiceStyle, setVoiceStyle] = useState('Clear, natural, warm narrator');
  const [dialogueMode, setDialogueMode] = useState(false);
  const [secondText, setSecondText] = useState('');
  const [secondVoiceName, setSecondVoiceName] = useState('Puck');
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);

  // Transcribe state
  const [audioFile, setAudioFile] = useState<{
    name: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [sourceLanguage, setSourceLanguage] = useState('auto');
  const [targetLanguage, setTargetLanguage] = useState('same');
  const [includeSpeakerLabels, setIncludeSpeakerLabels] = useState(true);
  const [includeTimestamps, setIncludeTimestamps] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState('');
  const [translationText, setTranslationText] = useState('');
  const [summaryText, setSummaryText] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  // Music state
  const [musicEngineMode, setMusicEngineMode] = useState<'free' | 'paid'>('free');
  const [musicPrompt, setMusicPrompt] = useState('');
  const [musicTier, setMusicTier] = useState<'clip' | 'pro'>('clip');
  const [musicRefImage, setMusicRefImage] = useState<{
    data: string;
    mimeType: string;
    previewUrl: string;
    name: string;
  } | null>(null);
  const [musicResult, setMusicResult] = useState<{
    audioDataUrl: string;
    lyrics: string;
  } | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audioInputRef = useRef<HTMLInputElement>(null);
  const musicImgInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const handleGenerateTTS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ttsText.trim() || isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: ttsText.trim(),
          voiceName,
          style: voiceStyle,
          dialogueMode,
          secondText: secondText.trim(),
          secondVoiceName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الصوت.');

      setTtsAudioUrl(data.audioDataUrl);
      await onSaveCreation({
        id: crypto.randomUUID(),
        type: 'audio',
        title: dialogueMode ? 'حوار صوتي ثنائي' : 'تعليق صوتي',
        prompt: ttsText.trim().slice(0, 80),
        dataUrl: data.audioDataUrl,
        mimeType: data.mimeType || 'audio/wav',
        createdAt: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الصوت.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePickAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const att = await fileToAttachment(file);
      setAudioFile({
        name: att.name,
        mimeType: file.type || 'audio/mp3',
        data: att.data,
      });
      setError(null);
    } catch {
      setError('تعذر قراءة الملف الصوتي.');
    } finally {
      e.target.value = '';
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          const idx = res.indexOf(',');
          const data = idx >= 0 ? res.slice(idx + 1) : res;
          setAudioFile({
            name: `تسجيل صوتي (${new Date().toLocaleTimeString('ar-EG')})`,
            mimeType: 'audio/webm',
            data,
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError('تعذر الوصول إلى الميكروفون. يمكنك رفع ملف صوتي بدلاً من ذلك.');
    }
  };

  const handleTranscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!audioFile || isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/audio/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioData: audioFile.data,
          mimeType: audioFile.mimeType,
          sourceLanguage,
          targetLanguage,
          includeSpeakerLabels,
          includeTimestamps,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تفريغ الملف الصوتي.');
      setTranscript(data.transcript || '');
      setDetectedLanguage(data.detectedLanguage || '');
      setTranslationText(data.translation || '');
      setSummaryText(data.summary || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء التفريغ.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePickMusicImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const att = await fileToAttachment(file);
      setMusicRefImage({
        data: att.data,
        mimeType: att.mimeType,
        previewUrl: att.previewUrl,
        name: att.name,
      });
    } catch {
      setError('تعذر قراءة الصورة.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerateMusic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!musicPrompt.trim() || isLoading) return;
    setIsLoading(true);
    setError(null);

    try {
      if (musicEngineMode === 'free') {
        const res = await fetch('/api/music/compose-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: musicPrompt.trim() }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تأليف المقطوعة.');

        const wavDataUrl = await synthesizeCompositionToWav(data.composition);
        const lyrics = data.composition?.lyrics || '';

        setMusicResult({
          audioDataUrl: wavDataUrl,
          lyrics,
        });

        await onSaveCreation({
          id: crypto.randomUUID(),
          type: 'audio',
          title: 'مقطوعة موسيقية (مجاني)',
          prompt: musicPrompt.trim().slice(0, 80),
          dataUrl: wavDataUrl,
          mimeType: 'audio/wav',
          lyrics: lyrics || undefined,
          createdAt: Date.now(),
        });
        return;
      }

      const res = await fetch('/api/music/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          tier: musicTier,
          referenceImage: musicRefImage
            ? { data: musicRefImage.data, mimeType: musicRefImage.mimeType }
            : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تأليف الموسيقى.');

      setMusicResult({
        audioDataUrl: data.audioDataUrl,
        lyrics: data.lyrics || '',
      });

      await onSaveCreation({
        id: crypto.randomUUID(),
        type: 'audio',
        title: 'مقطوعة موسيقية',
        prompt: musicPrompt.trim().slice(0, 80),
        dataUrl: data.audioDataUrl,
        mimeType: data.mimeType || 'audio/mpeg',
        lyrics: data.lyrics || undefined,
        createdAt: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء تأليف الموسيقى.');
    } finally {
      setIsLoading(false);
    }
  };

  const downloadDataUrl = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              استوديو الصوت والموسيقى
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تحويل النص إلى صوت طبيعي أو حوار بودكاست، تفريغ الصوتيات إلى نصوص، وتأليف الموسيقى.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'tts', label: 'نص إلى صوت', icon: Volume2 },
                { id: 'transcribe', label: 'تفريغ الصوت', icon: Mic },
                { id: 'music', label: 'تأليف موسيقى', icon: Music },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300 leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: TTS & PODCAST */}
        {activeTab === 'tts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleGenerateTTS}
              className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  إعدادات التعليق الصوتي
                </span>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
                  <button
                    type="button"
                    onClick={() => setDialogueMode(false)}
                    className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                      !dialogueMode
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    متحدث واحد
                  </button>
                  <button
                    type="button"
                    onClick={() => setDialogueMode(true)}
                    className={`px-3 py-1 rounded text-xs font-medium cursor-pointer ${
                      dialogueMode
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    حوار بودكاست ثنائي
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {dialogueMode ? 'صوت المتحدث الأول' : 'الصوت'}
                  </label>
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
                  >
                    {VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    نبرة الأداء
                  </label>
                  <input
                    type="text"
                    value={voiceStyle}
                    onChange={(e) => setVoiceStyle(e.target.value)}
                    placeholder="Clear, professional news anchor"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {dialogueMode ? 'نص المتحدث الأول' : 'النص المطلوب نطقه'}
                </label>
                <textarea
                  rows={4}
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  placeholder="أهلاً بكم في برنامج صاصا للذكاء الاصطناعي المتكامل..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
                />
              </div>

              {dialogueMode && (
                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      صوت المتحدث الثاني
                    </label>
                    <select
                      value={secondVoiceName}
                      onChange={(e) => setSecondVoiceName(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
                    >
                      {VOICES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      رد المتحدث الثاني
                    </label>
                    <textarea
                      rows={3}
                      value={secondText}
                      onChange={(e) => setSecondText(e.target.value)}
                      placeholder="أهلاً بك! اليوم نناقش مستقبل الذكاء الاصطناعي التوليدي..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={!ttsText.trim() || isLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري توليد الصوت...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>توليد المقطع الصوتي</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] min-h-[280px] flex flex-col justify-center items-center text-center">
              {ttsAudioUrl ? (
                <div className="w-full space-y-4">
                  <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Volume2 className="w-6 h-6" />
                  </div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    المقطع الصوتي جاهز للتشغيل
                  </div>
                  <audio controls src={ttsAudioUrl} className="w-full" />
                  <button
                    type="button"
                    onClick={() =>
                      downloadDataUrl(ttsAudioUrl, `sasa-voice-${Date.now()}.wav`)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>تنزيل WAV</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2 py-8">
                  <Volume2 className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                    أدخل النص واضغط على توليد للاستماع إلى الصوت وحفظه في معرضك.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: AUDIO TRANSCRIPTION */}
        {activeTab === 'transcribe' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleTranscribe}
              className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] space-y-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  تفريغ الصوت أو التسجيل المباشر
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  ارفع ملفاً صوتياً أو سجّل صوتك مباشرة ليحوّله صاصا إلى نص دقيق.
                </p>
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={handlePickAudioFile}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 py-3 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                >
                  <FileAudio className="w-4 h-4" />
                  <span>رفع ملف صوتي</span>
                </button>

                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    isRecording
                      ? 'bg-red-600 text-white'
                      : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>إيقاف التسجيل</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>تسجيل بالميكروفون</span>
                    </>
                  )}
                </button>
              </div>

              {audioFile && (
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] text-xs">
                  <span className="truncate text-slate-800 dark:text-slate-200 font-medium">
                    {audioFile.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAudioFile(null)}
                    className="text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    لغة الصوت المصدر
                  </label>
                  <select
                    value={sourceLanguage}
                    onChange={(e) => setSourceLanguage(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
                  >
                    <option value="auto">تلقائي — يدعم كل اللغات واللهجات</option>
                    <option value="العربية (فصحى ولهجات)">العربية (فصحى ولهجات)</option>
                    <option value="الإنجليزية">الإنجليزية (English)</option>
                    <option value="الفرنسية">الفرنسية (Français)</option>
                    <option value="الإسبانية">الإسبانية (Español)</option>
                    <option value="الألمانية">الألمانية (Deutsch)</option>
                    <option value="التركية">التركية (Türkçe)</option>
                    <option value="الإيطالية">الإيطالية (Italiano)</option>
                    <option value="الروسية">الروسية (Русский)</option>
                    <option value="الصينية">الصينية (中文)</option>
                    <option value="اليابانية">اليابانية (日本語)</option>
                    <option value="الكورية">الكورية (한국어)</option>
                    <option value="الهندية / الأردو">الهندية / الأردو</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    ترجمة فورية اختيارية إلى
                  </label>
                  <select
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
                  >
                    <option value="same">بنفس لغة الصوت فقط</option>
                    <option value="العربية">العربية</option>
                    <option value="الإنجليزية">الإنجليزية (English)</option>
                    <option value="الفرنسية">الفرنسية</option>
                    <option value="الإسبانية">الإسبانية</option>
                    <option value="الألمانية">الألمانية</option>
                    <option value="التركية">التركية</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSpeakerLabels}
                    onChange={(e) => setIncludeSpeakerLabels(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>تمييز المتحدثين</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeTimestamps}
                    onChange={(e) => setIncludeTimestamps(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>إضافة توقيت زمني [MM:SS]</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={!audioFile || isLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التفريغ المتعدد اللغات...</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>تفريغ الصوت بأي لغة</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] min-h-[280px] flex flex-col justify-between">
              {transcript ? (
                <>
                  <div className="space-y-3">
                    {detectedLanguage && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[11px] font-bold">
                        <Globe className="w-3.5 h-3.5" />
                        <span>اللغة المكتشفة: {detectedLanguage}</span>
                      </div>
                    )}
                    <div className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {transcript}
                    </div>
                    {translationText && (
                      <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-1">
                        <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          الترجمة:
                        </div>
                        <div className="text-xs text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                          {translationText}
                        </div>
                      </div>
                    )}
                    {summaryText && (
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] space-y-1">
                        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          الملخص:
                        </div>
                        <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {summaryText}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={async () => {
                        const combined = [transcript, translationText].filter(Boolean).join('\n\n--- الترجمة ---\n\n');
                        await navigator.clipboard.writeText(combined);
                        setCopiedTranscript(true);
                        setTimeout(() => setCopiedTranscript(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {copiedTranscript ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ النص</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSendTranscriptToChat(
                          `لخّص وحلّل هذا النص المفرّغ من ملف صوتي (${detectedLanguage || 'متعدد اللغات'}):\n\n${transcript}${translationText ? `\n\nالترجمة:\n${translationText}` : ''}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <span>تحليل في المحادثة</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-10">
                  <FileAudio className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
                    ارفع أي ملف صوتي بأي لغة عالمية وسيظهر التفريغ الدقيق مع الكشف التلقائي عن اللغة وإمكانية الترجمة الفورية.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: MUSIC GENERATION (LYRIA) */}
        {activeTab === 'music' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleGenerateMusic}
              className="lg:col-span-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] space-y-4"
            >
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  تأليف الموسيقى والألحان
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  يؤلف لحناً رقمياً متناغماً بصيغة WAV مجاناً بالكامل، مع خيار Lyria المدفوع.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => {
                    setMusicEngineMode('free');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                    musicEngineMode === 'free'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  تأليف مجاني (WAV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMusicEngineMode('paid');
                    setError(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                    musicEngineMode === 'paid'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Lyria (مفتاح مدفوع)
                </button>
              </div>

              <textarea
                rows={4}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                placeholder="مثال: مقطوعة هادئة بالبيانو لخلفية تعليمية أو تأملية..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
              />

              {musicEngineMode === 'paid' && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
                  <button
                    type="button"
                    onClick={() => setMusicTier('clip')}
                    className={`py-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                      musicTier === 'clip'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    مقطع 30 ثانية
                  </button>
                  <button
                    type="button"
                    onClick={() => setMusicTier('pro')}
                    className={`py-2 px-3 rounded-lg text-xs font-medium cursor-pointer ${
                      musicTier === 'pro'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    مقطوعة كاملة (Pro)
                  </button>
                </div>
              )}

              <div>
                <input
                  ref={musicImgInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePickMusicImage}
                  className="hidden"
                />
                {musicRefImage ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14]">
                    <img
                      src={musicRefImage.previewUrl}
                      alt={musicRefImage.name}
                      className="w-12 h-12 rounded-lg object-cover shrink-0"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300 truncate flex-1">
                      {musicRefImage.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMusicRefImage(null)}
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => musicImgInputRef.current?.click()}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>إرفاق صورة لإلهام اللحن (اختياري)</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={!musicPrompt.trim() || isLoading}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري تأليف المقطوعة...</span>
                  </>
                ) : (
                  <>
                    <Music className="w-4 h-4" />
                    <span>تأليف الموسيقى</span>
                  </>
                )}
              </button>
            </form>

            <div className="lg:col-span-7 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] min-h-[280px] flex flex-col justify-center">
              {musicResult ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      المقطوعة جاهزة للاستماع
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          musicResult.audioDataUrl,
                          `sasa-music-${Date.now()}.mp3`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل</span>
                    </button>
                  </div>
                  <audio controls src={musicResult.audioDataUrl} className="w-full" />
                  {musicResult.lyrics && (
                    <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto">
                      {musicResult.lyrics}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-10">
                  <Music className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    صِف المقطوعة الموسيقية التي تتخيلها وسينشئها صاصا بجودة استوديو مع حفظها في معرضك.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
