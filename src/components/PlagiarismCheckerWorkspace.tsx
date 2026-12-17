import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  FileCheck2,
  FolderGit2,
  Loader2,
  Scale,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import type { SavedCreation } from '../types/sasa';
import { apiFetch } from '../lib/firebase';
import type { SandboxLanguage } from './SandboxIdeWorkspace';
import type { GithubDraftProject } from './GithubFreelanceWorkspace';

interface LicenseAlert {
  licenseType: string;
  reason: string;
  severity: 'high' | 'medium' | 'low';
}

interface MatchedPattern {
  snippet: string;
  originType: string;
  similarityPercent: number;
  advice: string;
}

interface PlagiarismResult {
  originalityPercent: number;
  riskVerdict: string;
  summary: string;
  licenseAlerts: LicenseAlert[];
  matchedPatterns: MatchedPattern[];
  refactoredOriginalCode: string;
}

interface PlagiarismCheckerWorkspaceProps {
  creations: SavedCreation[];
  onOpenInSandbox: (project: { language: SandboxLanguage; code: string; title?: string }) => void;
  onPushToGithub: (project: GithubDraftProject) => void;
}

const SAMPLE_SNIPPETS: Array<{ label: string; language: string; code: string }> = [
  {
    label: 'كود قريب من قالب GPL مفتوح',
    language: 'javascript',
    code: `/* GNU General Public License v3 boilerplate helper */
function deepMergeObjects(target, source) {
  for (const key of Object.keys(source)) {
    if (source[key] instanceof Object && key in target) {
      Object.assign(source[key], deepMergeObjects(target[key], source[key]));
    }
  }
  return Object.assign(target || {}, source);
}

function debounceHandler(fn, wait = 300) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      fn(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}`,
  },
  {
    label: 'كود مخصص أصيل (SasaMind)',
    language: 'typescript',
    code: `export interface InvoiceItem {
  sku: string;
  qty: number;
  unitPriceSar: number;
}

export function calculateSaudiVatInvoice(items: InvoiceItem[]) {
  const subtotal = items.reduce((sum, item) => sum + item.qty * item.unitPriceSar, 0);
  const vatAmount = Number((subtotal * 0.15).toFixed(2));
  return {
    subtotal: Number(subtotal.toFixed(2)),
    vatAmount,
    grandTotal: Number((subtotal + vatAmount).toFixed(2)),
  };
}`,
  },
];

export const PlagiarismCheckerWorkspace: React.FC<PlagiarismCheckerWorkspaceProps> = ({
  creations,
  onOpenInSandbox,
  onPushToGithub,
}) => {
  const [code, setCode] = useState(SAMPLE_SNIPPETS[0].code);
  const [language, setLanguage] = useState('javascript');
  const [projectContext, setProjectContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PlagiarismResult | null>(null);
  const [copiedRefactored, setCopiedRefactored] = useState(false);

  const codeCreations = useMemo(
    () => creations.filter((c) => c.type === 'code' || c.type === 'app'),
    [creations]
  );

  const localStats = useMemo(() => {
    const lines = code.split(/\r?\n/);
    const nonEmpty = lines.filter((l) => l.trim().length > 0).length;
    const uniqueLines = new Set(lines.map((l) => l.trim()).filter(Boolean)).size;
    const uniquenessRatio = nonEmpty > 0 ? Math.round((uniqueLines / nonEmpty) * 100) : 100;
    return { totalLines: lines.length, nonEmpty, uniquenessRatio };
  }, [code]);

  const handleCheck = async () => {
    if (!code.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/code/plagiarism-check', {
        method: 'POST',
        body: JSON.stringify({ code, language, projectContext }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إتمام فحص حقوق الطبع والأصالة.');
      setResult(data as PlagiarismResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء الفحص.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyRefactored = async () => {
    if (!result?.refactoredOriginalCode) return;
    try {
      await navigator.clipboard.writeText(result.refactoredOriginalCode);
      setCopiedRefactored(true);
      setTimeout(() => setCopiedRefactored(false), 1600);
    } catch {
      // ignore
    }
  };

  const mapLanguageToSandbox = (lang: string): SandboxLanguage => {
    const low = lang.toLowerCase();
    if (low === 'python') return 'python';
    if (low === 'html') return 'html';
    return 'javascript';
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <ShieldCheck className="w-6 h-6 sasa-accent-text shrink-0" />
              <span>مدقق الأصالة وحقوق الملكية البرمجية</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
              افحص الكود بحثاً عن الأنماط المنسوخة أو قيود رخص GPL/MIT، واحصل على نسخة معاد صياغتها بالكامل.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {SAMPLE_SNIPPETS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setCode(sample.code);
                  setLanguage(sample.language);
                  setResult(null);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Code Input Panel */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  لغة البرمجة
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">TypeScript / React</option>
                  <option value="python">Python</option>
                  <option value="html">HTML / CSS</option>
                  <option value="auto">تحديد تلقائي</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  أو استيراد من مشاريعك المحفوظة
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const found = codeCreations.find((c) => c.id === e.target.value);
                    if (!found) return;
                    const loadedCode =
                      found.code ||
                      found.files?.map((f) => `/* ${f.path} */\n${f.content}`).join('\n\n') ||
                      '';
                    if (loadedCode) {
                      setCode(loadedCode);
                      setProjectContext(found.title);
                      if (found.language) setLanguage(found.language);
                      setResult(null);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value="">اختر مشروعاً محفوظاً ({codeCreations.length})</option>
                  {codeCreations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الكود البرمجي للفحص
                </label>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {localStats.totalLines} سطر · {localStats.nonEmpty} فعلي · تنوّع {localStats.uniquenessRatio}%
                </span>
              </div>
              <textarea
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={13}
                placeholder="// Paste source code to inspect originality and open-source license compliance..."
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 resize-y leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                سياق الاستخدام (اختياري — مثلاً: منتج تجاري مغلق المصدر)
              </label>
              <input
                type="text"
                value={projectContext}
                onChange={(e) => setProjectContext(e.target.value)}
                placeholder="مثال: منصة تجارية مدفوعة لعميل خاص"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleCheck}
              disabled={loading || !code.trim()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري فحص التطابق وحقوق التراخيص...</span>
                </>
              ) : (
                <>
                  <Scale className="w-4 h-4" />
                  <span>فحص الأصالة وحقوق الملكية الآن</span>
                </>
              )}
            </button>
          </div>

          {/* Audit Output Panel */}
          <div className="lg:col-span-6 space-y-4">
            {!result && !loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#131720]/50 p-6 flex flex-col items-center justify-center text-center space-y-2">
                <FileCheck2 className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  تقرير الأصالة القانونية والتقنية سيظهر هنا
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  يكشف الكود المنسوخ من القوالب العامة، ينبّه لتراخيص GPL/MIT، ويولد بديلاً أصيلاً جاهزاً للاستخدام التجاري.
                </p>
              </div>
            )}

            {loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin sasa-accent-text" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  جاري مطابقة البنية المنطقية ورخص المصدر المفتوح...
                </p>
              </div>
            )}

            {result && !loading && (
              <>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <div className="text-xs text-slate-400">نسبة الأصالة والتفرّد</div>
                      <div
                        className={`text-3xl font-extrabold font-mono tabular-nums ${
                          result.originalityPercent >= 75
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : result.originalityPercent >= 45
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {result.originalityPercent}%
                      </div>
                    </div>
                    <div className="text-left">
                      <div className="text-xs text-slate-400">الحكم التنفيذي</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {result.riskVerdict}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {result.summary}
                  </p>
                </div>

                {result.licenseAlerts.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                      <span>تنبيهات التراخيص وحقوق الملكية</span>
                    </h3>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {result.licenseAlerts.map((alert, idx) => (
                        <div key={idx} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-800 dark:text-slate-100">
                            <span>{alert.licenseType}</span>
                            <span
                              className={`text-[11px] font-mono ${
                                alert.severity === 'high'
                                  ? 'text-red-500'
                                  : alert.severity === 'medium'
                                    ? 'text-amber-500'
                                    : 'text-slate-400'
                              }`}
                            >
                              {alert.severity === 'high'
                                ? 'خطورة عالية'
                                : alert.severity === 'medium'
                                  ? 'متوسط'
                                  : 'معلومة'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{alert.reason}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.matchedPatterns.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      الأنماط المتشابهة المكتشفة
                    </h3>
                    <div className="space-y-3">
                      {result.matchedPatterns.map((m, idx) => (
                        <div
                          key={idx}
                          className="pb-2.5 border-b last:border-b-0 border-slate-200 dark:border-slate-800 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {m.originType}
                            </span>
                            <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                              تطابق {m.similarityPercent}%
                            </span>
                          </div>
                          <pre
                            dir="ltr"
                            className="p-2 rounded-lg bg-slate-50 dark:bg-[#0B0E14] text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto"
                          >
                            {m.snippet}
                          </pre>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{m.advice}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      النسخة المعاد صياغتها بأسلوب فريد (خالية من التطابق)
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyRefactored}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedRefactored ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedRefactored ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInSandbox({
                            language: mapLanguageToSandbox(language),
                            code: result.refactoredOriginalCode,
                            title: 'نسخة أصلية نظيفة',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Terminal className="w-3 h-3" />
                        <span>Sandbox IDE</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onPushToGithub({
                            title: 'original-clean-module',
                            summary: 'Clean-room original code verified by SasaMind AI',
                            files: [
                              {
                                path: `src/module.${language === 'python' ? 'py' : language === 'typescript' ? 'ts' : 'js'}`,
                                content: result.refactoredOriginalCode,
                              },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg sasa-accent-bg text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <FolderGit2 className="w-3 h-3" />
                        <span>رفع GitHub</span>
                      </button>
                    </div>
                  </div>
                  <pre
                    dir="ltr"
                    className="max-h-60 overflow-auto p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-800 dark:text-slate-200 leading-relaxed"
                  >
                    {result.refactoredOriginalCode}
                  </pre>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
