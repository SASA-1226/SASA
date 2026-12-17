import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Film,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Wand2,
  X,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';
import { dataUrlToRawBase64, fileToAttachment } from '../lib/storage';
import { svgDataUrlToPngDataUrl } from '../lib/freeMediaSynth';

interface ImageStudioProps {
  initialPrompt?: string;
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onSendToVideo: (dataUrl: string, prompt: string) => void;
}

const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1 مربع', w: 1024, h: 1024 },
  { id: '16:9', label: '16:9 عريض', w: 1280, h: 720 },
  { id: '9:16', label: '9:16 طولي', w: 720, h: 1280 },
  { id: '4:3', label: '4:3 كلاسيكي', w: 1024, h: 768 },
  { id: '3:4', label: '3:4 بورتريه', w: 768, h: 1024 },
];

const SAMPLE_PROMPTS = [
  'تصميم معماري مستقبلي لمتحف عربي حديث من الحجر الجيري والزجاج عند غروب الشمس، إضاءة دافئة وتفاصيل دقيقة',
  'أيقونة وشعار هندسي حديث لتطبيق ذكاء اصطناعي باللون الأزرق الملكي والفضي على خلفية داكنة أنيقة',
  'مشهد صحراء ذهبية تحت سماء مرصعة بالنجوم وهلال مضيء بأسلوب رسم فيكتور فني متدرج الألوان',
  'مخطط توضيحي احترافي لبنية الشبكات العصبية والذكاء الاصطناعي بألوان واضحة وتفاصيل متناسقة',
];

export const ImageStudio: React.FC<ImageStudioProps> = ({
  initialPrompt = '',
  onSaveCreation,
  onSendToVideo,
}) => {
  const [prompt, setPrompt] = useState(initialPrompt);
  const [aspectRatio, setAspectRatio] = useState('1:1');
  const [engineMode, setEngineMode] = useState<'free' | 'paid'>('free');
  const [quality, setQuality] = useState<'standard' | 'pro'>('standard');
  const [imageSize, setImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [useSearch, setUseSearch] = useState(false);
  const [referenceImage, setReferenceImage] = useState<{
    data: string;
    mimeType: string;
    previewUrl: string;
    name: string;
  } | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<
    Array<{ dataUrl: string; svgDataUrl?: string; caption?: string; isFreeVector?: boolean }>
  >([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUploadReference = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const att = await fileToAttachment(file);
      setReferenceImage({
        data: att.data,
        mimeType: att.mimeType,
        previewUrl: att.previewUrl,
        name: att.name,
      });
    } catch {
      setError('تعذر قراءة الصورة المرجعية.');
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setError(null);

    try {
      if (engineMode === 'free') {
        const res = await fetch('/api/images/svg-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: prompt.trim(),
            aspectRatio,
            referenceImage: referenceImage
              ? { data: referenceImage.data, mimeType: referenceImage.mimeType }
              : null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'تعذر توليد التصميم.');
        }

        const arMeta = ASPECT_RATIOS.find((a) => a.id === aspectRatio) || ASPECT_RATIOS[0];
        let pngDataUrl = data.dataUrl;
        try {
          pngDataUrl = await svgDataUrlToPngDataUrl(data.dataUrl, arMeta.w, arMeta.h);
        } catch {
          // fallback to svg dataUrl directly
        }

        const created = {
          dataUrl: pngDataUrl,
          svgDataUrl: data.dataUrl,
          isFreeVector: true,
        };
        setResults((prev) => [created, ...prev]);
        setActiveIndex(0);

        await onSaveCreation({
          id: crypto.randomUUID(),
          type: 'image',
          title: prompt.trim().slice(0, 48),
          prompt: prompt.trim(),
          dataUrl: pngDataUrl,
          aspectRatio,
          resolution: 'مجاني PNG/SVG',
          createdAt: Date.now(),
        });
        return;
      }

      // Paid high-detail raster mode
      const res = await fetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          aspectRatio,
          quality,
          imageSize,
          useSearch: quality === 'pro' ? useSearch : false,
          referenceImage: referenceImage
            ? { data: referenceImage.data, mimeType: referenceImage.mimeType }
            : null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر إنشاء الصورة.');
      }

      const generated = (data.images || []).map((img: { dataUrl: string }) => ({
        dataUrl: img.dataUrl,
        caption: data.caption,
        isFreeVector: false,
      }));

      setResults((prev) => [...generated, ...prev]);
      setActiveIndex(0);

      for (const item of generated) {
        await onSaveCreation({
          id: crypto.randomUUID(),
          type: 'image',
          title: prompt.trim().slice(0, 48),
          prompt: prompt.trim(),
          dataUrl: item.dataUrl,
          aspectRatio,
          resolution: quality === 'pro' ? imageSize : 'قياسي',
          createdAt: Date.now(),
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء إنشاء الصورة.');
    } finally {
      setIsGenerating(false);
    }
  };

  const activeResult = results[activeIndex];

  const handleDownload = (url: string, ext: 'png' | 'svg') => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `sasa-image-${Date.now()}.${ext}`;
    a.click();
  };

  const handleUseAsReference = (dataUrl: string) => {
    const raw = dataUrlToRawBase64(dataUrl);
    if (!raw) return;
    setReferenceImage({
      data: raw.data,
      mimeType: raw.mimeType,
      previewUrl: dataUrl,
      name: 'صورة حالية للتعديل',
    });
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 space-y-5 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721]"
        >
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              استوديو إنشاء وتعديل الصور
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              يعمل بالوضع المجاني الكامل (رسوم متجهية وتصاميم قابلة للتنزيل بصيغة PNG و SVG) مع خيار النماذج المدفوعة.
            </p>
          </div>

          {/* Engine Mode Selector */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              محرك التوليد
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
                الوضع المجاني (SVG/PNG)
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
                واقعي (مفتاح مدفوع)
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              وصف الصورة
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="مثال: تصميم شعار حديث، مشهد طبيعي عند الغروب، أو مخطط توضيحي..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
            />
          </div>

          {/* Reference Image Upload */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                صورة مرجعية للتعديل أو الاستلهام (اختياري)
              </span>
              {referenceImage && (
                <button
                  type="button"
                  onClick={() => setReferenceImage(null)}
                  className="text-xs text-red-500 hover:underline cursor-pointer"
                >
                  إزالة
                </button>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadReference}
              className="hidden"
            />
            {referenceImage ? (
              <div className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14]">
                <img
                  src={referenceImage.previewUrl}
                  alt={referenceImage.name}
                  className="w-14 h-14 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                    {referenceImage.name}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    سيتم الاعتماد على هذه الصورة
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReferenceImage(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>رفع صورة مرجعية</span>
              </button>
            )}
          </div>

          {/* Aspect Ratio */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              الأبعاد
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
              {ASPECT_RATIOS.map((ar) => (
                <button
                  key={ar.id}
                  type="button"
                  onClick={() => setAspectRatio(ar.id)}
                  className={`px-2 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    aspectRatio === ar.id
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {ar.label}
                </button>
              ))}
            </div>
          </div>

          {engineMode === 'paid' && (
            <div className="space-y-3 pt-1">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                دقة النموذج المدفوع
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => setQuality('standard')}
                  className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    quality === 'standard'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  قياسي سريع
                </button>
                <button
                  type="button"
                  onClick={() => setQuality('pro')}
                  className={`py-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    quality === 'pro'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  فائق الدقة (Pro)
                </button>
              </div>

              {quality === 'pro' && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0E14]">
                    {(['1K', '2K', '4K'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setImageSize(sz)}
                        className={`px-2.5 py-1 rounded text-xs font-mono font-medium cursor-pointer ${
                          imageSize === sz
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setUseSearch((s) => !s)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                      useSearch
                        ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>الاستناد لبحث الصور</span>
                  </button>
                </div>
              )}
            </div>
          )}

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
                <span>جاري إنشاء الصورة...</span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                <span>{referenceImage ? 'تعديل وإنشاء الصورة' : 'إنشاء الصورة'}</span>
              </>
            )}
          </button>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              أفكار سريعة للتجربة
            </div>
            <div className="space-y-1.5">
              {SAMPLE_PROMPTS.map((sample) => (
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

        {/* Preview Stage Column */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-4 md:p-6 min-h-[440px] flex flex-col justify-between">
            {activeResult ? (
              <>
                <div className="flex-1 flex items-center justify-center bg-slate-100 dark:bg-[#0B0E14] rounded-xl overflow-hidden p-2">
                  <img
                    src={activeResult.dataUrl}
                    alt={prompt}
                    referrerPolicy="no-referrer"
                    className="max-h-[520px] w-auto object-contain rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 tabular-nums">
                    <span>{aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeResult.isFreeVector
                        ? 'وضع مجاني'
                        : quality === 'pro'
                          ? imageSize
                          : 'قياسي'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleUseAsReference(activeResult.dataUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendToVideo(activeResult.dataUrl, prompt)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Film className="w-3.5 h-3.5" />
                      <span>تحريك إلى فيديو</span>
                    </button>
                    {activeResult.svgDataUrl && (
                      <button
                        type="button"
                        onClick={() => handleDownload(activeResult.svgDataUrl!, 'svg')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>SVG</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownload(activeResult.dataUrl, 'png')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل PNG</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16 px-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-4 text-slate-400">
                  {isGenerating ? (
                    <Loader2 className="w-7 h-7 animate-spin text-blue-500" />
                  ) : (
                    <ImageIcon className="w-7 h-7" />
                  )}
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isGenerating ? 'جاري رسم صورتك الآن...' : 'مساحة عرض الصور'}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-sm leading-relaxed">
                  {isGenerating
                    ? 'يقوم صاصا بتحويل وصفك إلى تصميم بصري متكامل، لحظات قليلة وتظهر النتيجة هنا.'
                    : 'اكتب وصفاً تفصيلياً واضغط على إنشاء الصورة لعرضها وتنزيلها مجاناً بصيغتي PNG و SVG.'}
                </p>
              </div>
            )}
          </div>

          {results.length > 1 && (
            <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
              {results.map((item, idx) => (
                <button
                  key={`${idx}-${item.dataUrl.slice(0, 24)}`}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition-opacity ${
                    activeIndex === idx
                      ? 'border-blue-500 opacity-100'
                      : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img
                    src={item.dataUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
