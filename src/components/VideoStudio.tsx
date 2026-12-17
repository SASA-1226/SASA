import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';
import { dataUrlToRawBase64, fileToAttachment } from '../lib/storage';
import { renderSceneToWebmVideo } from '../lib/freeMediaSynth';

interface VideoStudioProps {
  seededImage?: { dataUrl: string; prompt: string } | null;
  onClearSeededImage?: () => void;
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
}

interface RefImage {
  id: string;
  data: string;
  mimeType: string;
  previewUrl: string;
  name: string;
}

const SAMPLE_VIDEO_PROMPTS = [
  'رحلة في الفضاء السحيق بين النجوم والمجرات بأسلوب موشن جرافيك سينمائي مع نصوص عربية متدرجة',
  'أجواء بحرية هادئة عند الغروب مع أمواج متناغمة وعناوين تعريفية لمشروع تقني',
  'مقدمة بصرية هندسية حديثة لعرض منتج ذكاء اصطناعي بإضاءة زرقاء وذهبية',
  'ليلة ممطرة هادئة فوق مدينة عربية حديثة مع حركة انسيابية وعبارات ملهمة',
];

export const VideoStudio: React.FC<VideoStudioProps> = ({
  seededImage,
  onClearSeededImage,
  onSaveCreation,
}) => {
  const [engineMode, setEngineMode] = useState<'free' | 'paid'>('free');
  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('16:9');
  const [duration, setDuration] = useState('6s');
  const [resolution, setResolution] = useState<'360p' | '720p' | '1080p'>('720p');
  const [referenceImages, setReferenceImages] = useState<RefImage[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<{
    videoUrl: string;
    mimeType: string;
    interactionId?: string;
    prompt: string;
  } | null>(null);
  const [followUpInstruction, setFollowUpInstruction] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (seededImage?.dataUrl) {
      const parsed = dataUrlToRawBase64(seededImage.dataUrl);
      if (parsed) {
        setReferenceImages([
          {
            id: crypto.randomUUID(),
            data: parsed.data,
            mimeType: parsed.mimeType,
            previewUrl: seededImage.dataUrl,
            name: 'صورة من استوديو الصور',
          },
        ]);
        if (seededImage.prompt && !prompt) {
          setPrompt(`تحريك المشهد بسلاسة: ${seededImage.prompt}`);
        }
      }
      onClearSeededImage?.();
    }
  }, [seededImage, onClearSeededImage, prompt]);

  const handleUploadImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const converted = await Promise.all(files.slice(0, 6).map(fileToAttachment));
      setReferenceImages((prev) =>
        [
          ...prev,
          ...converted.map((c) => ({
            id: c.id,
            data: c.data,
            mimeType: c.mimeType,
            previewUrl: c.previewUrl,
            name: c.name,
          })),
        ].slice(0, 6)
      );
    } catch {
      setError('تعذر قراءة الصور المرجعية.');
    } finally {
      e.target.value = '';
    }
  };

  const runVideoGeneration = async (
    usedPrompt: string,
    previousInteractionId?: string
  ) => {
    if (!usedPrompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setError(null);

    try {
      if (engineMode === 'free' && !previousInteractionId) {
        setStatusMessage('يقوم صاصا بتصميم سيناريو الحركة والألوان...');
        const sceneRes = await fetch('/api/videos/scene-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: usedPrompt.trim() }),
        });
        const sceneData = await sceneRes.json();
        if (!sceneRes.ok) {
          throw new Error(sceneData.error || 'تعذر تصميم مشهد الفيديو.');
        }

        const durationSec = parseInt(duration, 10) || 6;
        setStatusMessage(`جاري تصيير وتسجيل الفيديو (${durationSec} ثوانٍ)...`);
        const webmDataUrl = await renderSceneToWebmVideo(
          sceneData.scene,
          referenceImages.map((img) => img.previewUrl),
          aspectRatio,
          durationSec
        );

        setVideoResult({
          videoUrl: webmDataUrl,
          mimeType: 'video/webm',
          prompt: usedPrompt.trim(),
        });

        await onSaveCreation({
          id: crypto.randomUUID(),
          type: 'video',
          title: sceneData.scene?.title || usedPrompt.trim().slice(0, 48),
          prompt: usedPrompt.trim(),
          dataUrl: webmDataUrl,
          mimeType: 'video/webm',
          aspectRatio,
          duration: `${Math.min(12, Math.max(4, durationSec))}s`,
          resolution: '720p WebM',
          createdAt: Date.now(),
        });
        return;
      }

      setStatusMessage('جاري إنتاج الفيديو بالذكاء الاصطناعي...');
      const res = await fetch('/api/videos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: usedPrompt.trim(),
          aspectRatio,
          duration,
          resolution,
          referenceImages: previousInteractionId
            ? []
            : referenceImages.map((img) => ({
                data: img.data,
                mimeType: img.mimeType,
              })),
          previousInteractionId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر إنشاء الفيديو.');
      }

      setVideoResult({
        videoUrl: data.videoUrl,
        mimeType: data.mimeType || 'video/mp4',
        interactionId: data.interactionId,
        prompt: usedPrompt.trim(),
      });
      setFollowUpInstruction('');

      await onSaveCreation({
        id: crypto.randomUUID(),
        type: 'video',
        title: usedPrompt.trim().slice(0, 48),
        prompt: usedPrompt.trim(),
        dataUrl: data.videoUrl,
        mimeType: data.mimeType || 'video/mp4',
        aspectRatio,
        duration,
        resolution,
        interactionId: data.interactionId,
        createdAt: Date.now(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الفيديو.');
    } finally {
      setIsGenerating(false);
      setStatusMessage('');
    }
  };

  const handleDownload = (videoUrl: string, mimeType: string) => {
    const ext = mimeType.includes('webm') ? 'webm' : 'mp4';
    const a = document.createElement('a');
    a.href = videoUrl;
    a.download = `sasa-video-${Date.now()}.${ext}`;
    a.click();
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVideoGeneration(prompt);
          }}
          className="lg:col-span-5 space-y-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721]"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              استوديو صناعة الفيديو
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              يصمم فيديو موشن جرافيك أو يحرك صورك مجاناً بصيغة WebM، مع خيار النماذج المدفوعة.
            </p>
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              محرك الفيديو
            </span>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
              <button
                type="button"
                onClick={() => {
                  setEngineMode('free');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  engineMode === 'free'
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                الوضع المجاني (WebM)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEngineMode('paid');
                  setError(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  engineMode === 'paid'
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                سينمائي (مفتاح مدفوع)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              سيناريو وحركة الفيديو
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="صِف المشهد، الأجواء، والنص أو الفكرة المطلوبة..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
            />
          </div>

          {/* Reference Images */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                صور لتحريكها داخل الفيديو (حتى 6 صور)
              </span>
              {referenceImages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setReferenceImages([])}
                  className="text-xs text-red-500 hover:underline cursor-pointer"
                >
                  مسح الكل
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleUploadImages}
              className="hidden"
            />
            {referenceImages.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2.5">
                {referenceImages.map((img) => (
                  <div
                    key={img.id}
                    className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700"
                  >
                    <img
                      src={img.previewUrl}
                      alt={img.name}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReferenceImages((prev) => prev.filter((r) => r.id !== img.id))
                      }
                      className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              <span>إضافة صورة لتحريكها</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                الاتجاه
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => setAspectRatio('16:9')}
                  className={`py-2 rounded-lg text-xs font-medium cursor-pointer ${
                    aspectRatio === '16:9'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  16:9 أفقي
                </button>
                <button
                  type="button"
                  onClick={() => setAspectRatio('9:16')}
                  className={`py-2 rounded-lg text-xs font-medium cursor-pointer ${
                    aspectRatio === '9:16'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  9:16 عمودي
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                المدة والدقة
              </span>
              <div className="flex gap-1.5">
                <select
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  aria-label="المدة"
                  className="flex-1 px-2 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 focus:outline-none cursor-pointer"
                >
                  <option value="4s">4s</option>
                  <option value="6s">6s</option>
                  <option value="8s">8s</option>
                  <option value="10s">10s</option>
                  {engineMode === 'paid' && <option value="15s">15s</option>}
                </select>
                {engineMode === 'paid' && (
                  <select
                    value={resolution}
                    onChange={(e) =>
                      setResolution(e.target.value as '360p' | '720p' | '1080p')
                    }
                    aria-label="الدقة"
                    className="flex-1 px-2 py-2 rounded-xl text-xs font-mono bg-slate-100 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800 focus:outline-none cursor-pointer"
                  >
                    <option value="360p">360p</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!prompt.trim() || isGenerating}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري إنتاج الفيديو...</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" />
                <span>توليد الفيديو</span>
              </>
            )}
          </button>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              مشاهد مقترحة للتجربة
            </div>
            <div className="space-y-1.5">
              {SAMPLE_VIDEO_PROMPTS.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setPrompt(sample)}
                  className="w-full text-right text-xs text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 py-1 truncate block cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </form>

        {/* Video Stage Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-4 md:p-6 min-h-[440px] flex flex-col justify-between">
            {videoResult ? (
              <>
                <div className="flex-1 flex items-center justify-center bg-black rounded-xl overflow-hidden">
                  <video
                    key={videoResult.videoUrl}
                    src={videoResult.videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="max-h-[480px] w-full object-contain"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
                    <span>{aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{duration}</span>
                    <span aria-hidden="true">·</span>
                    <span>{videoResult.mimeType.includes('webm') ? 'WebM مجاني' : resolution}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownload(videoResult.videoUrl, videoResult.mimeType)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      تنزيل {videoResult.mimeType.includes('webm') ? 'WebM' : 'MP4'}
                    </span>
                  </button>
                </div>

                {videoResult.interactionId && (
                  <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      تعديل أو تمديد هذا الفيديو
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={followUpInstruction}
                        onChange={(e) => setFollowUpInstruction(e.target.value)}
                        placeholder="مثال: مدّد المشهد مع ابتعاد الكاميرا للخلف..."
                        className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!followUpInstruction.trim() || isGenerating}
                        onClick={() =>
                          runVideoGeneration(
                            followUpInstruction,
                            videoResult.interactionId
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>تطبيق التعديل</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-4 text-slate-400">
                  {isGenerating ? (
                    <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
                  ) : (
                    <Video className="w-7 h-7" />
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isGenerating ? statusMessage || 'جاري تصيير الفيديو...' : 'مساحة عرض الفيديو'}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isGenerating
                    ? 'يتم الآن إخراج الإطارات وتسجيل الفيديو عالي الجودة، ثوانٍ قليلة وتظهر النتيجة.'
                    : 'أدخل وصف المشهد أو أضف صورك لتحريكها في فيديو متكامل قابل للتشغيل والتنزيل مجاناً.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
