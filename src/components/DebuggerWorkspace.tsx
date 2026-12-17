import React, { useRef, useState } from 'react';
import {
  AlertOctagon,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  FolderGit2,
  ImagePlus,
  Loader2,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { MediaAttachment } from '../types/sasa';
import { fileToAttachment } from '../lib/storage';
import { apiFetch } from '../lib/firebase';
import type { SandboxLanguage } from './SandboxIdeWorkspace';

interface DebuggerWorkspaceProps {
  onOpenInSandbox: (project: {
    language: SandboxLanguage;
    code: string;
    title?: string;
  }) => void;
  onPushToGithub: (project: {
    title: string;
    summary?: string;
    files: Array<{ path: string; content: string }>;
  }) => void;
}

interface HealResult {
  errorType: string;
  severity: 'critical' | 'high' | 'medium';
  affectedLocation: string;
  rootCause: string;
  stepByStepFix: string[];
  fixedCode: string;
  preventionTip: string;
  detectedLanguage: 'html' | 'javascript' | 'python' | 'typescript' | 'other';
}

const SAMPLE_ERRORS: Array<{
  id: string;
  label: string;
  language: string;
  errorLog: string;
  code: string;
}> = [
  {
    id: 'react-map',
    label: 'React TypeError (.map undefined)',
    language: 'javascript',
    errorLog: `Uncaught TypeError: Cannot read properties of undefined (reading 'map')
    at ProductList (ProductList.tsx:14:22)
    at renderWithHooks (react-dom.development.js:15486:18)`,
    code: `function ProductList({ data }) {
  return (
    <ul>
      {data.items.map((item) => (
        <li>{item.name} - {item.price}</li>
      ))}
    </ul>
  );
}`,
  },
  {
    id: 'py-zero',
    label: 'Python Traceback (ZeroDivision / KeyError)',
    language: 'python',
    errorLog: `Traceback (most recent call last):
  File "report.py", line 8, in <module>
    print(calc_average([]))
  File "report.py", line 4, in calc_average
    return total / len(scores)
ZeroDivisionError: division by zero`,
    code: `def calc_average(scores):
    total = sum(s["value"] for s in scores)
    return total / len(scores)

print(calc_average([]))`,
  },
  {
    id: 'async-fetch',
    label: 'Node / JS Unhandled JSON Parse',
    language: 'javascript',
    errorLog: `SyntaxError: Unexpected token '<', "<!doctype "... is not valid JSON
    at JSON.parse (<anonymous>)
    at loadUser (api.js:6:19)`,
    code: `async function loadUser(id) {
  const res = await fetch('/api/users/' + id);
  const data = await res.json();
  return data.profile.name;
}`,
  },
];

export const DebuggerWorkspace: React.FC<DebuggerWorkspaceProps> = ({
  onOpenInSandbox,
  onPushToGithub,
}) => {
  const [language, setLanguage] = useState('auto');
  const [errorLog, setErrorLog] = useState(SAMPLE_ERRORS[0].errorLog);
  const [code, setCode] = useState(SAMPLE_ERRORS[0].code);
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<HealResult | null>(null);
  const [copiedOk, setCopiedOk] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const next = await Promise.all(files.slice(0, 2).map(fileToAttachment));
      setAttachments(next);
    } catch {
      setErrorMsg('تعذر قراءة لقطة الشاشة المرفقة.');
    } finally {
      e.target.value = '';
    }
  };

  const handleHeal = async () => {
    if (!errorLog.trim() && attachments.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/debugger/heal', {
        method: 'POST',
        body: JSON.stringify({
          errorLog,
          code,
          language,
          attachments: attachments
            .filter((a) => a.data && a.mimeType)
            .map((a) => ({ mimeType: a.mimeType, data: a.data })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحليل الخطأ.');
      setResult(data as HealResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحليل وإصلاح الخطأ.');
    } finally {
      setBusy(false);
    }
  };

  const sandboxLang: SandboxLanguage =
    result?.detectedLanguage === 'python'
      ? 'python'
      : result?.detectedLanguage === 'html'
        ? 'html'
        : 'javascript';

  const extForLang = (lang?: string) =>
    lang === 'python'
      ? 'py'
      : lang === 'html'
        ? 'html'
        : lang === 'typescript'
          ? 'ts'
          : 'js';

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Toolbar */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Bug className="w-4 h-4 text-rose-500" />
            <span>محاكي الأخطاء والإصلاح الذاتي</span>
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            الصق رسالة الخطأ الحمراء أو شاشة الـ Error Log (أو ارفع صورتها) لتحليل السبب وتوليد الكود المصحح فوراً.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_ERRORS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => {
                setLanguage(sample.language);
                setErrorLog(sample.errorLog);
                setCode(sample.code);
                setResult(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-rose-500/50 whitespace-nowrap cursor-pointer"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Input Error Log & Source Code */}
        <div className="w-full lg:w-[46%] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                <AlertOctagon className="w-3.5 h-3.5" />
                <span>رسالة الخطأ الحمراء / Error Log</span>
              </label>

              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-[11px] text-slate-700 dark:text-slate-200"
              >
                <option value="auto">اكتشاف تلقائي</option>
                <option value="javascript">JavaScript / React</option>
                <option value="typescript">TypeScript</option>
                <option value="python">Python</option>
                <option value="html">HTML / CSS</option>
                <option value="sql">SQL / Node</option>
              </select>
            </div>

            <textarea
              dir="ltr"
              rows={5}
              value={errorLog}
              onChange={(e) => setErrorLog(e.target.value)}
              placeholder="Paste red stack trace, compiler error, console exception, or build log here..."
              className="w-full p-3 rounded-xl border border-rose-500/35 bg-rose-950/10 dark:bg-[#190D12] font-mono text-xs text-rose-800 dark:text-rose-300 focus:outline-none focus:border-rose-500 leading-5"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              الكود المصدر المراد إصلاحه (اختياري)
            </label>
            <textarea
              dir="ltr"
              rows={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="// الصق الدالة أو الملف الذي ظهر فيه الخطأ..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] font-mono text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-500 leading-5"
            />
          </div>

          <div className="space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAttach}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              <span>أو أرفق لقطة شاشة للخطأ</span>
            </button>

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px]"
                  >
                    <span className="max-w-[160px] truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                      }
                      className="text-slate-400 hover:text-red-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || (!errorLog.trim() && attachments.length === 0)}
            onClick={handleHeal}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wrench className="w-4 h-4" />}
            <span>تشخيص وإصلاح الكود تلقائياً</span>
          </button>
        </div>

        {/* Right: Diagnosis & Healed Code */}
        <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6 space-y-5 bg-white dark:bg-[#0E1117]">
          {!result && !busy && (
            <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center">
                <Sparkles className="w-6 h-6 sasa-accent-text" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                جاهز لتحليل وإصلاح أخطاء الكود
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                اختر أحد الأمثلة الجاهزة بالأعلى أو الصق أي سجل خطأ أحمر من React أو Python أو Node.js ليحدد صاصا السطر المصاب ويصلحه فوراً.
              </p>
            </div>
          )}

          {busy && (
            <div className="space-y-4 animate-pulse">
              <div className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              <div className="h-48 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            </div>
          )}

          {result && !busy && (
            <div className="space-y-5">
              {/* Quiet metadata line (zero pill boxes) */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-3">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white font-mono">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-500" />
                  <span>{result.errorType}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    result.severity === 'critical'
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : result.severity === 'high'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold'
                        : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  }
                >
                  الأولوية:{' '}
                  {result.severity === 'critical'
                    ? 'حرجة'
                    : result.severity === 'high'
                      ? 'عالية'
                      : 'متوسطة'}
                </span>
                <span aria-hidden="true">·</span>
                <span dir="ltr" className="font-mono text-slate-600 dark:text-slate-300">
                  {result.affectedLocation}
                </span>
              </div>

              {/* Root Cause & Steps */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-[#121721]">
                <div>
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white mb-1">
                    السبب الجذري للمشكلة
                  </h3>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {result.rootCause}
                  </p>
                </div>

                {result.stepByStepFix.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                    <h4 className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      التعديلات المطبقة تلقائياً
                    </h4>
                    <ul className="space-y-1">
                      {result.stepByStepFix.map((step, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  <strong className="text-slate-700 dark:text-slate-200">للوقاية مستقبلاً: </strong>
                  {result.preventionTip}
                </div>
              </div>

              {/* Healed Code Output */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-100 dark:bg-[#121721] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    الكود المُصلَح والجاهز للتشغيل
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(result.fixedCode);
                        setCopiedOk(true);
                        setTimeout(() => setCopiedOk(false), 1600);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      {copiedOk ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedOk ? 'تم النسخ' : 'نسخ الكود'}</span>
                    </button>

                    {(result.detectedLanguage === 'html' ||
                      result.detectedLanguage === 'javascript' ||
                      result.detectedLanguage === 'python') && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInSandbox({
                            language: sandboxLang,
                            code: result.fixedCode,
                            title: `إصلاح: ${result.errorType}`,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Terminal className="w-3 h-3" />
                        <span>تشغيل في Sandbox IDE</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onPushToGithub({
                          title: `fix-${result.errorType.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                          summary: result.rootCause,
                          files: [
                            {
                              path: `fixed.${extForLang(result.detectedLanguage)}`,
                              content: result.fixedCode,
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      <FolderGit2 className="w-3 h-3" />
                      <span>دفع لـ GitHub</span>
                    </button>
                  </div>
                </div>

                <pre
                  dir="ltr"
                  className="p-4 bg-[#0B0E14] text-slate-100 font-mono text-xs leading-6 overflow-x-auto m-0"
                >
                  <code>{result.fixedCode}</code>
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
