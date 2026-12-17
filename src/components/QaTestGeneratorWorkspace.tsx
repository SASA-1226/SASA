import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  Loader2,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { SavedCreation } from '../types/sasa';
import { apiFetch } from '../lib/firebase';

interface QaScenario {
  id: string;
  title: string;
  category: string;
  priority: 'critical' | 'high' | 'medium';
  precondition: string;
  steps: string[];
  expectedResult: string;
  badInputExample: string;
}

interface QaResult {
  coverageSummary: string;
  scenarios: QaScenario[];
  playwrightCode: string;
}

interface LiveDomCheck {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface QaTestGeneratorWorkspaceProps {
  creations: SavedCreation[];
}

const SAMPLE_HTML_APP = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>نموذج اشتراك سريع</title>
</head>
<body style="font-family:sans-serif;padding:24px;background:#0f172a;color:#f8fafc">
  <h2>إنشاء حساب عميل جديد</h2>
  <form id="signupForm">
    <input id="emailInput" type="email" placeholder="البريد الإلكتروني" required />
    <input id="phoneInput" type="tel" />
    <button type="submit">تسجيل الحساب</button>
    <button type="button" id="helpBtn"></button>
  </form>
  <img src="https://example.com/logo.png" />
  <script>
    document.getElementById('signupForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = document.getElementById('emailInput').value;
      if (!email.includes('@')) return;
      document.body.insertAdjacentHTML('beforeend', '<p>تم التسجيل</p>');
    });
  </script>
</body>
</html>`;

function runLiveDomAudit(source: string): LiveDomCheck[] {
  const checks: LiveDomCheck[] = [];
  const looksHtml = /<\s*(html|body|form|button|input|div|section|main)\b/i.test(source);
  if (!looksHtml) {
    checks.push({
      name: 'فحص بنية DOM المباشر',
      status: 'warn',
      detail: 'الكود المدخل ليس صفحة HTML كاملة؛ سيتم الاعتماد على الفحص الذكي لسيناريوهات QA.',
    });
    return checks;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(source, 'text/html');

  const viewportMeta = doc.querySelector('meta[name="viewport"]');
  checks.push({
    name: 'تجاوب الشاشات (Viewport)',
    status: viewportMeta ? 'pass' : 'warn',
    detail: viewportMeta
      ? 'وسم viewport مضبوط للهواتف والأجهزة اللوحية.'
      : 'يفتقد وسم <meta name="viewport"> مما قد يسبب قصاً على الهواتف.',
  });

  const buttons = Array.from(doc.querySelectorAll('button'));
  const emptyButtons = buttons.filter((b) => !b.textContent?.trim() && !b.getAttribute('aria-label'));
  checks.push({
    name: `الأزرار التفاعلية (${buttons.length})`,
    status: buttons.length === 0 ? 'warn' : emptyButtons.length > 0 ? 'fail' : 'pass',
    detail:
      buttons.length === 0
        ? 'لم يتم العثور على أي أزرار <button>.'
        : emptyButtons.length > 0
          ? `يوجد ${emptyButtons.length} زر بدون نص واضح أو aria-label.`
          : 'كل الأزرار تحتوي على تسميات واضحة وقابلة للنقر.',
  });

  const inputs = Array.from(doc.querySelectorAll('input, textarea, select'));
  const unlabeledInputs = inputs.filter((el) => {
    const id = el.getAttribute('id');
    const hasForLabel = id ? Boolean(doc.querySelector(`label[for="${id}"]`)) : false;
    return (
      !hasForLabel &&
      !el.getAttribute('aria-label') &&
      !el.getAttribute('placeholder')
    );
  });
  checks.push({
    name: `حقول الإدخال والتحقق (${inputs.length})`,
    status: inputs.length === 0 ? 'pass' : unlabeledInputs.length > 0 ? 'fail' : 'pass',
    detail:
      inputs.length === 0
        ? 'لا توجد حقول إدخال قد تفشل بسبب بيانات ناقصة.'
        : unlabeledInputs.length > 0
          ? `تم رصد ${unlabeledInputs.length} حقل إدخال بدون label أو placeholder.`
          : 'جميع الحقول تحتوي على تسمية أو نص إرشادي واضح.',
  });

  const images = Array.from(doc.querySelectorAll('img'));
  const missingAlt = images.filter((img) => !img.getAttribute('alt')?.trim());
  checks.push({
    name: `إمكانية الوصول للصور (${images.length})`,
    status: missingAlt.length > 0 ? 'warn' : 'pass',
    detail:
      images.length === 0
        ? 'لا توجد وسوم <img>.'
        : missingAlt.length > 0
          ? `${missingAlt.length} صورة تفتقد خاصية alt لوصف المحتوى.`
          : 'جميع الصور تتضمن نص alt بديل.',
  });

  const hasSubmitOrClick = /(addEventListener|onclick|onSubmit|onClick|href=)/i.test(source);
  checks.push({
    name: 'ربط الأحداث والتنقل',
    status: hasSubmitOrClick ? 'pass' : 'warn',
    detail: hasSubmitOrClick
      ? 'تم اكتشاف معالجات أحداث أو روابط تفاعلية داخل الكود.'
      : 'لم يُعثر على معالجات أحداث صريحة (onclick / addEventListener).',
  });

  return checks;
}

export const QaTestGeneratorWorkspace: React.FC<QaTestGeneratorWorkspaceProps> = ({
  creations,
}) => {
  const [appTitle, setAppTitle] = useState('نموذج اشتراك سريع');
  const [code, setCode] = useState(SAMPLE_HTML_APP);
  const [testScope, setTestScope] = useState<'full' | 'forms' | 'ui' | 'security'>('full');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QaResult | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [copiedPlaywright, setCopiedPlaywright] = useState(false);

  const appCreations = useMemo(
    () => creations.filter((c) => c.type === 'app' || c.type === 'code'),
    [creations]
  );

  const domChecks = useMemo(() => runLiveDomAudit(code), [code]);

  const handleGenerateTests = async () => {
    if (!code.trim() || loading) return;
    setLoading(true);
    setError(null);
    setCheckedIds({});
    try {
      const res = await apiFetch('/api/qa/generate-tests', {
        method: 'POST',
        body: JSON.stringify({ code, appTitle, testScope }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد سيناريوهات الاختبار.');
      setResult(data as QaResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الاختبارات.');
    } finally {
      setLoading(false);
    }
  };

  const toggleScenarioDone = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const copyPlaywright = async () => {
    if (!result?.playwrightCode) return;
    try {
      await navigator.clipboard.writeText(result.playwrightCode);
      setCopiedPlaywright(true);
      setTimeout(() => setCopiedPlaywright(false), 1600);
    } catch {
      // ignore
    }
  };

  const passedCount = Object.values(checkedIds).filter(Boolean).length;

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <ClipboardCheck className="w-6 h-6 sasa-accent-text shrink-0" />
              <span>مولد سيناريوهات اختبار التطبيقات (QA Automation)</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
              يفحص الصفحة حيّاً في المتصفح ويولّد سيناريوهات اختبار النقر والمدخلات الخاطئة وكود Playwright للتأكد من خلو التطبيق من الأعطال.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowLivePreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{showLivePreview ? 'إخفاء المعاينة الحية' : 'معاينة الصفحة المعزولة'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Source Code & Live DOM Checks */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    اختر تطبيقاً محفوظاً
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = appCreations.find((c) => c.id === e.target.value);
                      if (!found) return;
                      const loaded =
                        found.code ||
                        found.files?.find((f) => f.path.endsWith('.html'))?.content ||
                        found.files?.map((f) => f.content).join('\n\n') ||
                        '';
                      if (loaded) {
                        setCode(loaded);
                        setAppTitle(found.title);
                        setResult(null);
                      }
                    }}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="">تطبيقاتك المحفوظة ({appCreations.length})</option>
                    {appCreations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    نطاق الاختبار
                  </label>
                  <select
                    value={testScope}
                    onChange={(e) => setTestScope(e.target.value as 'full' | 'forms' | 'ui' | 'security')}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="full">شامل (واجهة + نماذج + أمان)</option>
                    <option value="forms">المدخلات الخاطئة والحقول</option>
                    <option value="ui">الأزرار والتفاعل البصري</option>
                    <option value="security">اختبارات الأمان والثغرات</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  اسم الصفحة أو التطبيق
                </label>
                <input
                  type="text"
                  value={appTitle}
                  onChange={(e) => setAppTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  كود الصفحة أو التطبيق (HTML / React / JS)
                </label>
                <textarea
                  dir="ltr"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  rows={10}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-900 dark:text-slate-100 resize-y leading-relaxed"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-300">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerateTests}
                disabled={loading || !code.trim()}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري توليد سيناريوهات QA التلقائية...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>توليد سيناريوهات الاختبار وكود Playwright</span>
                  </>
                )}
              </button>
            </div>

            {/* Instant Browser DOM Audit */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                نتائج الفحص التلقائي المباشر في المتصفح
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {domChecks.map((chk, idx) => (
                  <div key={idx} className="py-2 first:pt-0 last:pb-0 flex items-start gap-2.5 text-xs">
                    {chk.status === 'pass' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : chk.status === 'warn' ? (
                      <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div className="font-semibold text-slate-800 dark:text-slate-100">{chk.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{chk.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Scenarios & Playwright Output */}
          <div className="lg:col-span-7 space-y-4">
            {showLivePreview && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] overflow-hidden">
                <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  معاينة الصفحة داخل بيئة Sandbox معزولة
                </div>
                <iframe
                  title="QA Sandbox Preview"
                  sandbox="allow-scripts allow-forms"
                  srcDoc={code}
                  className="w-full h-56 bg-white border-0"
                />
              </div>
            )}

            {!result && !loading && (
              <div className="min-h-[380px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#131720]/50 p-6 flex flex-col items-center justify-center text-center space-y-2">
                <ClipboardCheck className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  سيناريوهات الاختبار المؤتمت ستظهر هنا
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  ستحصل على حالات الضغط على الأزرار، أمثلة البيانات الخاطئة، خطوات التحقق التفاعلية، وسكربت Playwright جاهز.
                </p>
              </div>
            )}

            {loading && (
              <div className="min-h-[380px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin sasa-accent-text" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  جاري استخلاص العناصر التفاعلية وتصميم حالات اختبار الأعطال...
                </p>
              </div>
            )}

            {result && !loading && (
              <>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      ملخص التغطية والجودة
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      تم تنفيذ {passedCount} / {result.scenarios?.length || 0} اختبار
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {result.coverageSummary}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {result.scenarios?.map((sc) => {
                    const isChecked = Boolean(checkedIds[sc.id]);
                    return (
                      <div
                        key={sc.id}
                        className={`rounded-2xl border p-4 space-y-2 transition-colors ${
                          isChecked
                            ? 'border-emerald-500/40 bg-emerald-500/5'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleScenarioDone(sc.id)}
                              className="mt-1 rounded border-slate-400 text-emerald-600 focus:ring-0 cursor-pointer"
                            />
                            <div>
                              <div className="text-xs font-bold text-slate-900 dark:text-white">
                                {sc.title}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                <span className="font-mono">{sc.id}</span> · {sc.category} ·{' '}
                                <span
                                  className={
                                    sc.priority === 'critical'
                                      ? 'text-red-500 font-semibold'
                                      : sc.priority === 'high'
                                        ? 'text-amber-500 font-semibold'
                                        : 'text-slate-400'
                                  }
                                >
                                  {sc.priority === 'critical'
                                    ? 'أولوية قصوى'
                                    : sc.priority === 'high'
                                      ? 'أولوية عالية'
                                      : 'متوسط'}
                                </span>
                              </div>
                            </div>
                          </label>
                        </div>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          الشرط المسبق: {sc.precondition}
                        </div>

                        <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          {sc.steps?.map((st, idx) => (
                            <li key={idx}>{st}</li>
                          ))}
                        </ol>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">مثال إدخال خاطئ: </span>
                            <span dir="ltr" className="font-mono">{sc.badInputExample}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">النتيجة المتوقعة: </span>
                            {sc.expectedResult}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {result.playwrightCode && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                        سكربت الاختبار التلقائي (Playwright TypeScript)
                      </h3>
                      <button
                        type="button"
                        onClick={copyPlaywright}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedPlaywright ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPlaywright ? 'تم النسخ' : 'نسخ السكربت'}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="max-h-60 overflow-auto p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-800 dark:text-slate-200 leading-relaxed"
                    >
                      {result.playwrightCode}
                    </pre>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
