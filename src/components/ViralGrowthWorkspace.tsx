import React, { useState } from 'react';
import {
  Check,
  Copy,
  Flame,
  Loader2,
  MessageSquare,
  Rocket,
  Sparkles,
  Video,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';

interface ViralConcept {
  title: string;
  angle: string;
  hook3Sec: string;
  viralityTrigger: string;
  sceneBreakdown: Array<{ timeRange: string; visual: string; voiceover: string }>;
  cta: string;
  captionAndHashtags: string;
}

interface ViralResult {
  algorithmInsight: string;
  concepts: ViralConcept[];
  growthHacks: string[];
}

interface ViralGrowthWorkspaceProps {
  onSendScriptToChat: (promptText: string) => void;
}

const SAMPLE_PRODUCTS = [
  {
    label: 'براند عطور ثابتة',
    product: 'عطر صيفي فواح يدوم 24 ساعة بسعر مناسب وتوصيل مجاني في نفس اليوم',
    dialect: 'خليجي عصري',
    platform: 'TikTok & Reels',
  },
  {
    label: 'أداة ذكاء اصطناعي للمطورين',
    product: 'منصة عربية تكتب وتصلح الأكواد البرمجية وتنشئ تطبيقات كاملة في ثوانٍ',
    dialect: 'مصري شبابي',
    platform: 'TikTok & Reels',
  },
  {
    label: 'سماعة رياضية عازلة للضوضاء',
    product: 'سماعة أذن لاسلكية مقاومة للتعرق ببطارية 40 ساعة وعزل ضوضاء احترافي للچيم',
    dialect: 'مصري شبابي',
    platform: 'Instagram Reels',
  },
];

export const ViralGrowthWorkspace: React.FC<ViralGrowthWorkspaceProps> = ({
  onSendScriptToChat,
}) => {
  const [product, setProduct] = useState(SAMPLE_PRODUCTS[0].product);
  const [platform, setPlatform] = useState(SAMPLE_PRODUCTS[0].platform);
  const [dialect, setDialect] = useState(SAMPLE_PRODUCTS[0].dialect);
  const [goal, setGoal] = useState('مبيعات سريعة');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ViralResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!product.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/marketing/viral', {
        method: 'POST',
        body: JSON.stringify({ product, platform, dialect, goal }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد أفكار المحتوى الفيروسي.');
      setResult(data as ViralResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر توليد الأفكار.');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const formatConceptText = (c: ViralConcept) =>
    `${c.title} (${c.angle})\n\nخطاف أول 3 ثوانٍ:\n${c.hook3Sec}\n\nالمشاهد:\n${c.sceneBreakdown
      .map((s) => `[${s.timeRange}] الصورة: ${s.visual} | الصوت: ${s.voiceover}`)
      .join('\n')}\n\nالدعوة للإجراء (CTA): ${c.cta}\n\nالكابشن والهاشتاجات:\n${c.captionAndHashtags}`;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Header */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Flame className="w-4 h-4 text-orange-500" />
            <span>مولد استراتيجيات التسويق الفيروسي</span>
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            أفكار ريلز وإعلانات تيك توك جاهزة للتصوير وفق خوارزميات الانتشار السريع في السوق العربي.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_PRODUCTS.map((sp) => (
            <button
              key={sp.label}
              type="button"
              onClick={() => {
                setProduct(sp.product);
                setDialect(sp.dialect);
                setPlatform(sp.platform);
                setResult(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-orange-500/50 whitespace-nowrap cursor-pointer"
            >
              {sp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Controls */}
        <div className="w-full lg:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              المنتج أو الخدمة أو العرض
            </label>
            <textarea
              rows={4}
              value={product}
              onChange={(e) => setProduct(e.target.value)}
              placeholder="اكتب وصف المنتج وميزته الأقوى والجمهور المستهدف..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 leading-relaxed"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              المنصة المستهدفة
            </label>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
            >
              <option value="TikTok & Reels">TikTok و Instagram Reels</option>
              <option value="TikTok">TikTok فقط</option>
              <option value="Instagram Reels">Instagram Reels فقط</option>
              <option value="YouTube Shorts">YouTube Shorts</option>
              <option value="Snapchat Spotlight">Snapchat Spotlight</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                اللهجة والأسلوب
              </label>
              <select
                value={dialect}
                onChange={(e) => setDialect(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
              >
                <option value="مصري شبابي">مصري شبابي</option>
                <option value="خليجي عصري">خليجي عصري</option>
                <option value="شامي سلس">شامي سلس</option>
                <option value="عربية فصحى بسيطة">فصحى بسيطة</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                الهدف من الحملة
              </label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
              >
                <option value="مبيعات سريعة">مبيعات وتحويل مباشر</option>
                <option value="انتشار ووعي">مشاهدات وانتشار فيروسي</option>
                <option value="تعليقات ومشاركة">تفاعل وحفظ ومشاركة</option>
                <option value="تنزيل تطبيق">تنزيل تطبيق / تسجيل</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || !product.trim()}
            onClick={handleGenerate}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
            <span>ابتكار سيناريوهات تيك توك وريلز</span>
          </button>
        </div>

        {/* Scripts & Growth Hacks Output */}
        <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6 space-y-5 bg-white dark:bg-[#0E1117]">
          {!result && !busy && (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center">
                <Video className="w-6 h-6 text-orange-500" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                اصنع محتوى يضرب التريند
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                حدّد منتجك واللهجة المحلية، وسيكتب لك صاصا خطافات أول 3 ثوانٍ، تقسيم اللقطات، والتعليق الصوتي الجاهز للتصوير فوراً.
              </p>
            </div>
          )}

          {busy && (
            <div className="space-y-4 animate-pulse">
              <div className="h-16 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-52 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-52 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            </div>
          )}

          {result && !busy && (
            <div className="space-y-5">
              {/* Algorithm Insight */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-[#121721]">
                <div className="text-xs font-bold text-slate-900 dark:text-white mb-1 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                  <span>لماذا ستنتشر هذه الخطة خوارزمياً؟</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.algorithmInsight}
                </p>
              </div>

              {/* Viral Concepts */}
              <div className="space-y-4">
                {(result.concepts || []).map((concept, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60 dark:bg-[#0F141D]">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          0{idx + 1}. {concept.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>الزاوية: {concept.angle}</span>
                          <span aria-hidden="true">·</span>
                          <span>محفز الانتشار: {concept.viralityTrigger}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => copyText(`script-${idx}`, formatConceptText(concept))}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                        >
                          {copiedId === `script-${idx}` ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedId === `script-${idx}` ? 'تم النسخ' : 'نسخ السكربت'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onSendScriptToChat(
                              `حوّل هذا السكربت الفيروسي إلى مشهد فيديو إعلاني أو أعد صياغة صوتية احترافية له:\n${formatConceptText(concept)}`
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg sasa-accent-bg text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                        >
                          <MessageSquare className="w-3 h-3" />
                          <span>استكمال في المحادثة</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-4 space-y-4">
                      {/* 3-Sec Hook */}
                      <div className="rounded-lg border border-orange-500/25 bg-orange-500/5 px-3.5 py-2.5">
                        <div className="text-[11px] font-bold text-orange-600 dark:text-orange-400">
                          خطاف أول 3 ثوانٍ (Scroll-Stopper)
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-white">
                          {concept.hook3Sec}
                        </div>
                      </div>

                      {/* Timeline Breakdown */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                              <th className="py-1.5 text-right font-medium w-20">التوقيت</th>
                              <th className="py-1.5 text-right font-medium">المشهد البصري والحركة</th>
                              <th className="py-1.5 text-right font-medium">النص / التعليق الصوتي</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                            {(concept.sceneBreakdown || []).map((sc, sIdx) => (
                              <tr key={sIdx}>
                                <td className="py-2 align-top font-mono tabular-nums text-[11px] font-semibold sasa-accent-text whitespace-nowrap">
                                  {sc.timeRange}
                                </td>
                                <td className="py-2 align-top text-slate-600 dark:text-slate-300 pl-3">
                                  {sc.visual}
                                </td>
                                <td className="py-2 align-top text-slate-900 dark:text-white font-medium">
                                  {sc.voiceover}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* CTA & Caption */}
                      <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="text-slate-400">الدعوة للإجراء (CTA): </span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {concept.cta}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(`cap-${idx}`, concept.captionAndHashtags)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium sasa-accent-text hover:underline cursor-pointer shrink-0"
                        >
                          {copiedId === `cap-${idx}` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>نسخ الكابشن والهاشتاجات</span>
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#0B0E14] rounded-lg px-3 py-2">
                        {concept.captionAndHashtags}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Growth Loops */}
              {Array.isArray(result.growthHacks) && result.growthHacks.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 bg-slate-50/40 dark:bg-[#121721]">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    حيل نمو ومضاعفة التفاعل (Growth Hacks)
                  </h3>
                  <ul className="space-y-1.5 list-disc list-inside text-xs text-slate-600 dark:text-slate-300">
                    {result.growthHacks.map((hack, idx) => (
                      <li key={idx}>{hack}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
