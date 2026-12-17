import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  Download,
  Eraser,
  FolderGit2,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Terminal,
  Wand2,
  X,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';

export type SandboxLanguage = 'html' | 'javascript' | 'python';

const SANDBOX_EXPORT_TARGETS = [
  'Python',
  'JavaScript',
  'TypeScript',
  'C++',
  'Go',
  'Rust',
  'Java',
  'C#',
  'PHP',
  'Swift',
  'Kotlin',
  'SQL',
];

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'info';
  text: string;
  time: string;
}

interface SandboxIdeWorkspaceProps {
  initialProject?: {
    language: SandboxLanguage;
    code: string;
    title?: string;
  } | null;
  onConsumeInitialProject?: () => void;
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onPushToGithub?: (project: {
    title: string;
    summary?: string;
    files: Array<{ path: string; content: string }>;
  }) => void;
}

const DEFAULT_SNIPPETS: Record<SandboxLanguage, string> = {
  html: `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-white min-h-screen flex items-center justify-center p-6">
  <div class="max-w-md w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4 text-center">
    <h1 class="text-xl font-bold text-blue-400">بيئة التشغيل الحية - صاصا</h1>
    <p class="text-sm text-slate-300">جرّب تعديل الكود أو التفاعل مع العداد مباشرة:</p>
    <div id="count" class="text-4xl font-extrabold font-mono text-emerald-400">0</div>
    <div class="flex justify-center gap-2">
      <button onclick="inc(1)" class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold">+1 زيادة</button>
      <button onclick="inc(-1)" class="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm">-1 نقصان</button>
    </div>
  </div>
  <script>
    let value = 0;
    function inc(delta) {
      value += delta;
      document.getElementById('count').textContent = value;
      console.log('القيمة الحالية:', value);
    }
    console.log('تم تشغيل التطبيق الحي بنجاح!');
  </script>
</body>
</html>`,
  javascript: `// محرك JavaScript المعزول مع كشف الأخطاء الفوري
function analyzeNumbers(nums) {
  const sum = nums.reduce((a, b) => a + b, 0);
  const avg = (sum / nums.length).toFixed(2);
  const max = Math.max(...nums);
  return { count: nums.length, sum, avg, max };
}

const sample = [12, 27, 45, 9, 64, 33];
console.log('البيانات:', sample);
console.log('نتيجة التحليل:', analyzeNumbers(sample));
`,
  python: `# محرك Python 3 الحقيقي (CPython WebAssembly) داخل المتصفح
import math
import statistics

scores = [88, 94, 79, 97, 85, 92]
print("الدرجات:", scores)
print("المتوسط الحسابي:", round(statistics.mean(scores), 2))
print("أعلى درجة:", max(scores))
print("الجذر التربيعي لأعلى درجة:", round(math.sqrt(max(scores)), 3))
`,
};

function buildHtmlHarness(userHtml: string, runId: string): string {
  const bridgeScript = `<script>
(function() {
  var RUN_ID = ${JSON.stringify(runId)};
  function post(level, args) {
    try {
      var text = Array.prototype.slice.call(args).map(function(a) {
        if (typeof a === 'object' && a !== null) {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      window.parent.postMessage({ __sasaSandbox: RUN_ID, level: level, text: text }, '*');
    } catch (e) {}
  }
  var origLog = console.log, origWarn = console.warn, origErr = console.error;
  console.log = function() { post('log', arguments); origLog.apply(console, arguments); };
  console.warn = function() { post('warn', arguments); origWarn.apply(console, arguments); };
  console.error = function() { post('error', arguments); origErr.apply(console, arguments); };
  window.addEventListener('error', function(ev) {
    post('error', [ev.message + (ev.lineno ? ' (Line ' + ev.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function(ev) {
    post('error', ['Unhandled Promise Rejection: ' + (ev.reason && ev.reason.message ? ev.reason.message : ev.reason)]);
  });
})();
</script>`;

  if (/<head[^>]*>/i.test(userHtml)) {
    return userHtml.replace(/<head([^>]*)>/i, `<head$1>${bridgeScript}`);
  }
  return `${bridgeScript}\n${userHtml}`;
}

function buildJsHarness(userCode: string, runId: string): string {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8" /></head><body><script>
(function() {
  var RUN_ID = ${JSON.stringify(runId)};
  function post(level, text) {
    window.parent.postMessage({ __sasaSandbox: RUN_ID, level: level, text: String(text) }, '*');
  }
  function fmt(args) {
    return Array.prototype.slice.call(args).map(function(a) {
      if (typeof a === 'object' && a !== null) {
        try { return JSON.stringify(a, null, 2); } catch (e) { return String(a); }
      }
      return String(a);
    }).join(' ');
  }
  console.log = function() { post('log', fmt(arguments)); };
  console.info = function() { post('info', fmt(arguments)); };
  console.warn = function() { post('warn', fmt(arguments)); };
  console.error = function() { post('error', fmt(arguments)); };
  window.addEventListener('error', function(ev) {
    post('error', ev.message + (ev.lineno ? ' (Line ' + ev.lineno + ')' : ''));
  });
  try {
    var t0 = performance.now();
    ${userCode}
    var ms = Math.round(performance.now() - t0);
    post('info', 'انتهى التنفيذ بنجاح خلال ' + ms + ' ms');
  } catch (err) {
    post('error', (err && err.stack) ? err.stack : String(err));
  }
})();
</script></body></html>`;
}

const PYODIDE_RUNNER_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <script src="https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js"></script>
</head>
<body>
<script>
let pyodideReadyPromise = null;
async function ensurePyodide() {
  if (!pyodideReadyPromise) {
    window.parent.postMessage({ __sasaPythonStatus: 'loading' }, '*');
    pyodideReadyPromise = loadPyodide({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.27.4/full/'
    }).then((py) => {
      window.parent.postMessage({ __sasaPythonStatus: 'ready' }, '*');
      return py;
    });
  }
  return pyodideReadyPromise;
}

window.addEventListener('message', async (ev) => {
  const data = ev.data;
  if (!data || !data.__runPython) return;
  const { runId, code } = data;
  const emit = (level, text) => {
    window.parent.postMessage({ __sasaSandbox: runId, level, text: String(text) }, '*');
  };
  try {
    const py = await ensurePyodide();
    py.setStdout({ batched: (s) => emit('log', s) });
    py.setStderr({ batched: (s) => emit('error', s) });
    const t0 = performance.now();
    await py.runPythonAsync(code);
    const ms = Math.round(performance.now() - t0);
    emit('info', 'انتهى تنفيذ Python خلال ' + ms + ' ms');
  } catch (err) {
    emit('error', err && err.message ? err.message : String(err));
  } finally {
    window.parent.postMessage({ __sasaSandboxDone: runId }, '*');
  }
});
</script>
</body>
</html>`;

export const SandboxIdeWorkspace: React.FC<SandboxIdeWorkspaceProps> = ({
  initialProject,
  onConsumeInitialProject,
  onSaveCreation,
  onPushToGithub,
}) => {
  const [language, setLanguage] = useState<SandboxLanguage>('python');
  const [codeByLang, setCodeByLang] = useState<Record<SandboxLanguage, string>>({
    ...DEFAULT_SNIPPETS,
  });
  const [projectTitle, setProjectTitle] = useState('مشروع Sandbox جديد');
  const [aiPrompt, setAiPrompt] = useState('');
  const [autoHealEnabled, setAutoHealEnabled] = useState(true);

  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [fixExplanation, setFixExplanation] = useState<string | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFixing, setIsFixing] = useState(false);
  const [pyStatus, setPyStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [copiedOk, setCopiedOk] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  const [convertingLang, setConvertingLang] = useState(false);
  const [exportedCode, setExportedCode] = useState<{
    targetLanguage: string;
    convertedCode: string;
    fileName: string;
    notes: string;
  } | null>(null);
  const [copiedExported, setCopiedExported] = useState(false);

  const [htmlPreviewSrcDoc, setHtmlPreviewSrcDoc] = useState<string>(() =>
    buildHtmlHarness(DEFAULT_SNIPPETS.html, 'init')
  );
  const [jsRunnerSrcDoc, setJsRunnerSrcDoc] = useState<string>('');
  const [jsRunnerKey, setJsRunnerKey] = useState(0);

  const pyIframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeRunIdRef = useRef<string>('');
  const autoHealedRunRef = useRef<Set<string>>(new Set());

  const currentCode = codeByLang[language];

  const appendLog = useCallback((level: ConsoleEntry['level'], text: string) => {
    const now = new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setConsoleLogs((prev) => [
      ...prev.slice(-120),
      { id: crypto.randomUUID(), level, text, time: now },
    ]);
  }, []);

  const handleAutoFix = useCallback(
    async (errorOverride?: string, codeOverride?: string) => {
      const targetErr = errorOverride || lastError;
      const targetCode = codeOverride ?? codeByLang[language];
      if (!targetErr || !targetCode.trim() || isFixing) return;

      setIsFixing(true);
      setFixExplanation(null);
      try {
        const res = await fetch('/api/sandbox/autofix', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            language,
            code: targetCode,
            error: targetErr,
            prompt: aiPrompt.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تصحيح الخطأ.');

        setCodeByLang((prev) => ({ ...prev, [language]: data.fixedCode }));
        setFixExplanation(data.explanation || 'تم تصحيح الكود بنجاح.');
        setLastError(null);
        appendLog('info', `تم الإصلاح التلقائي: ${data.explanation || 'تم التحديث'}`);

        // Automatically re-run fixed code
        setTimeout(() => {
          const nextRunId = crypto.randomUUID();
          activeRunIdRef.current = nextRunId;
          autoHealedRunRef.current.add(nextRunId); // prevent infinite loop on same fix
          if (language === 'html') {
            setHtmlPreviewSrcDoc(buildHtmlHarness(data.fixedCode, nextRunId));
          } else if (language === 'javascript') {
            setJsRunnerSrcDoc(buildJsHarness(data.fixedCode, nextRunId));
            setJsRunnerKey((k) => k + 1);
          } else if (language === 'python') {
            setIsRunning(true);
            pyIframeRef.current?.contentWindow?.postMessage(
              { __runPython: true, runId: nextRunId, code: data.fixedCode },
              '*'
            );
          }
        }, 100);
      } catch (err) {
        appendLog(
          'error',
          err instanceof Error ? err.message : 'تعذر التصحيح التلقائي.'
        );
      } finally {
        setIsFixing(false);
      }
    },
    [aiPrompt, appendLog, codeByLang, isFixing, language, lastError]
  );

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const data = ev.data as Record<string, unknown> | null;
      if (!data) return;

      if (data.__sasaPythonStatus === 'loading') {
        setPyStatus('loading');
        return;
      }
      if (data.__sasaPythonStatus === 'ready') {
        setPyStatus('ready');
        return;
      }
      if (data.__sasaSandboxDone && data.__sasaSandboxDone === activeRunIdRef.current) {
        setIsRunning(false);
        return;
      }

      if (data.__sasaSandbox && data.__sasaSandbox === activeRunIdRef.current) {
        const level = (data.level as ConsoleEntry['level']) || 'log';
        const text = String(data.text || '');
        appendLog(level, text);
        if (level === 'error') {
          setLastError(text);
          if (
            autoHealEnabled &&
            !autoHealedRunRef.current.has(activeRunIdRef.current) &&
            !isFixing
          ) {
            autoHealedRunRef.current.add(activeRunIdRef.current);
            handleAutoFix(text, codeByLang[language]);
          }
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [appendLog, autoHealEnabled, codeByLang, handleAutoFix, isFixing, language]);

  const runCode = useCallback(
    (codeOverride?: string, langOverride?: SandboxLanguage) => {
      const targetLang = langOverride || language;
      const targetCode = codeOverride ?? codeByLang[targetLang];
      const runId = crypto.randomUUID();
      activeRunIdRef.current = runId;
      setConsoleLogs([]);
      setLastError(null);
      setFixExplanation(null);

      if (targetLang === 'html') {
        setHtmlPreviewSrcDoc(buildHtmlHarness(targetCode, runId));
      } else if (targetLang === 'javascript') {
        setJsRunnerSrcDoc(buildJsHarness(targetCode, runId));
        setJsRunnerKey((k) => k + 1);
      } else {
        setIsRunning(true);
        pyIframeRef.current?.contentWindow?.postMessage(
          { __runPython: true, runId, code: targetCode },
          '*'
        );
      }
    },
    [codeByLang, language]
  );

  useEffect(() => {
    if (!initialProject) return;
    setLanguage(initialProject.language);
    setCodeByLang((prev) => ({
      ...prev,
      [initialProject.language]: initialProject.code,
    }));
    if (initialProject.title) setProjectTitle(initialProject.title);
    setTimeout(() => {
      runCode(initialProject.code, initialProject.language);
    }, 120);
    onConsumeInitialProject?.();
  }, [initialProject, onConsumeInitialProject, runCode]);

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiPrompt.trim() || isGenerating) return;
    setIsGenerating(true);
    setLastError(null);
    setFixExplanation(null);
    try {
      const res = await fetch('/api/sandbox/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          prompt: aiPrompt.trim(),
          currentCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الكود.');
      setProjectTitle(data.title || aiPrompt.trim().slice(0, 48));
      setCodeByLang((prev) => ({ ...prev, [language]: data.code }));
      setFixExplanation(data.summary);
      setTimeout(() => runCode(data.code, language), 80);
    } catch (err) {
      appendLog(
        'error',
        err instanceof Error ? err.message : 'تعذر توليد الكود.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveProject = async () => {
    await onSaveCreation({
      id: crypto.randomUUID(),
      type: language === 'html' ? 'app' : 'code',
      title: projectTitle || `كود ${language.toUpperCase()}`,
      prompt: aiPrompt.trim() || `مشروع ${language.toUpperCase()} في Sandbox IDE`,
      code: currentCode,
      language,
      createdAt: Date.now(),
    });
    setSavedOk(true);
    setTimeout(() => setSavedOk(false), 2000);
  };

  const handleConvertSandboxCode = async (targetLanguage: string) => {
    if (!targetLanguage || convertingLang || !currentCode.trim()) return;
    setConvertingLang(true);
    try {
      const res = await fetch('/api/code/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCode: currentCode,
          sourceLanguage: language,
          targetLanguage,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحويل الكود.');
      setExportedCode({
        targetLanguage,
        convertedCode: data.convertedCode,
        fileName: data.fileName || `converted.${data.extension || 'txt'}`,
        notes: data.notes || '',
      });
    } catch (err) {
      appendLog('error', err instanceof Error ? err.message : 'تعذر تحويل الكود.');
    } finally {
      setConvertingLang(false);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Hidden persistent Pyodide WASM runner iframe */}
      <iframe
        ref={pyIframeRef}
        title="Pyodide Python Sandbox"
        srcDoc={PYODIDE_RUNNER_HTML}
        sandbox="allow-scripts"
        className="hidden"
      />
      {jsRunnerSrcDoc && (
        <iframe
          key={jsRunnerKey}
          title="JavaScript Sandbox"
          srcDoc={jsRunnerSrcDoc}
          sandbox="allow-scripts"
          className="hidden"
        />
      )}

      {/* Top Toolbar */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800">
            {(
              [
                { id: 'python', label: 'Python 3' },
                { id: 'javascript', label: 'JavaScript' },
                { id: 'html', label: 'HTML / CSS / JS' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setLanguage(tab.id);
                  setLastError(null);
                  setFixExplanation(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  language === tab.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#161C28] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoHealEnabled}
              onChange={(e) => setAutoHealEnabled(e.target.checked)}
              className="accent-blue-600 rounded"
            />
            <span>تصحيح تلقائي عند الخطأ</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            {convertingLang ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
            ) : (
              <ArrowLeftRight className="w-3.5 h-3.5 text-blue-500" />
            )}
            <select
              aria-label="تصدير بلغة برمجية أخرى"
              disabled={convertingLang}
              value=""
              onChange={(e) => {
                if (e.target.value) handleConvertSandboxCode(e.target.value);
              }}
              className="bg-transparent text-xs focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-white dark:bg-slate-900">
                تصدير للغة أخرى...
              </option>
              {SANDBOX_EXPORT_TARGETS.map((lang) => (
                <option key={lang} value={lang} className="bg-white dark:bg-slate-900">
                  تحويل إلى {lang}
                </option>
              ))}
            </select>
          </label>

          {onPushToGithub && (
            <button
              type="button"
              onClick={() =>
                onPushToGithub({
                  title: projectTitle || `sasa-${language}-project`,
                  summary: aiPrompt.trim() || `مشروع ${language.toUpperCase()} من Sandbox IDE`,
                  files: [
                    {
                      path:
                        language === 'python'
                          ? 'main.py'
                          : language === 'javascript'
                            ? 'index.js'
                            : 'index.html',
                      content: currentCode,
                    },
                  ],
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>دفع لـ GitHub</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setCodeByLang((prev) => ({ ...prev, [language]: DEFAULT_SNIPPETS[language] }));
              setLastError(null);
              setFixExplanation(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>مثال افتراضي</span>
          </button>

          <button
            type="button"
            onClick={handleSaveProject}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {savedOk ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5 text-blue-500" />
            )}
            <span>{savedOk ? 'تم الحفظ' : 'حفظ المشروع'}</span>
          </button>

          <button
            type="button"
            onClick={() => runCode()}
            disabled={isRunning}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>تشغيل الآن</span>
          </button>
        </div>
      </div>

      {/* AI Prompt Generator Bar */}
      <form
        onSubmit={handleGenerateCode}
        className="shrink-0 px-4 md:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-[#0E1117]"
      >
        <Sparkles className="w-4 h-4 text-blue-500 shrink-0" />
        <input
          type="text"
          value={aiPrompt}
          onChange={(e) => setAiPrompt(e.target.value)}
          placeholder={`اطلب من صاصا كتابة أو تعديل كود ${language.toUpperCase()} داخل المحرك الحي...`}
          className="flex-1 min-w-0 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#151B26] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={!aiPrompt.trim() || isGenerating}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          <span>توليد وتشغيل</span>
        </button>
      </form>

      {/* Status / Auto-fix Banners */}
      {fixExplanation && (
        <div className="shrink-0 mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{fixExplanation}</span>
          <button
            type="button"
            onClick={() => setFixExplanation(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            إخفاء
          </button>
        </div>
      )}

      {lastError && (
        <div className="shrink-0 mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-xl border border-red-500/35 bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            <span className="truncate font-mono" dir="ltr">
              {lastError}
            </span>
          </div>
          <button
            type="button"
            disabled={isFixing}
            onClick={() => handleAutoFix()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
          >
            {isFixing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>{isFixing ? 'جاري التصحيح...' : 'تصحيح تلقائي بالذكاء'}</span>
          </button>
        </div>
      )}

      {/* Split Editor & Output Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 dark:divide-slate-800">
        {/* Code Editor */}
        <div className="flex flex-col min-h-[260px] bg-slate-950 text-slate-100">
          <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs text-slate-400">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-blue-400" />
              <span className="font-mono" dir="ltr">
                {language === 'python'
                  ? 'main.py'
                  : language === 'javascript'
                    ? 'index.js'
                    : 'index.html'}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(currentCode);
                setCopiedOk(true);
                setTimeout(() => setCopiedOk(false), 1500);
              }}
              className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
            >
              {copiedOk ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>نسخ</span>
                </>
              )}
            </button>
          </div>
          <textarea
            dir="ltr"
            spellCheck={false}
            value={currentCode}
            onChange={(e) =>
              setCodeByLang((prev) => ({ ...prev, [language]: e.target.value }))
            }
            className="flex-1 w-full p-4 bg-transparent font-mono text-[13px] leading-6 text-slate-100 resize-none focus:outline-none"
          />
        </div>

        {/* Live Output / Console */}
        <div className="flex flex-col min-h-[260px] bg-slate-50 dark:bg-[#0B0E14] overflow-hidden">
          {language === 'html' && (
            <div className="flex-1 min-h-[200px] border-b border-slate-200 dark:border-slate-800 bg-white">
              <iframe
                title="HTML Live Preview"
                srcDoc={htmlPreviewSrcDoc}
                sandbox="allow-scripts allow-forms allow-modals"
                className="w-full h-full border-0"
              />
            </div>
          )}

          <div
            className={`flex flex-col ${
              language === 'html' ? 'h-48 shrink-0' : 'flex-1 min-h-0'
            } bg-[#0D1117] text-slate-200`}
          >
            <div className="flex items-center justify-between px-4 py-2 bg-[#161B22] border-b border-slate-800 text-xs">
              <div className="flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                <span className="font-semibold">وحدة التحكم والمخرجات (Console)</span>
                {language === 'python' && pyStatus === 'loading' && (
                  <span className="text-[11px] text-amber-400 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    تحميل محرك Python...
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setConsoleLogs([])}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>مسح</span>
              </button>
            </div>

            <div
              dir="ltr"
              className="flex-1 overflow-y-auto p-3.5 font-mono text-xs space-y-1.5"
            >
              {consoleLogs.length === 0 ? (
                <div className="text-slate-500 text-right" dir="rtl">
                  اضغط «تشغيل الآن» لعرض مخرجات الكود واكتشاف أي أخطاء تلقائياً.
                </div>
              ) : (
                consoleLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex items-start gap-2 rounded px-2 py-1 ${
                      entry.level === 'error'
                        ? 'bg-red-500/15 text-red-300'
                        : entry.level === 'warn'
                          ? 'bg-amber-500/15 text-amber-300'
                          : entry.level === 'info'
                            ? 'text-blue-300'
                            : 'text-emerald-300'
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 shrink-0 mt-0.5">
                      {entry.time}
                    </span>
                    <pre className="whitespace-pre-wrap break-words m-0 flex-1">
                      {entry.text}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Language Exported Code Modal */}
      {exportedCode && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-700 bg-slate-950 text-slate-100 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <ArrowLeftRight className="w-4 h-4 text-blue-400" />
                <span>تصدير إلى {exportedCode.targetLanguage}</span>
                <span className="font-mono text-slate-400">({exportedCode.fileName})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await navigator.clipboard.writeText(exportedCode.convertedCode);
                    setCopiedExported(true);
                    setTimeout(() => setCopiedExported(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
                >
                  {copiedExported ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedExported ? 'تم النسخ' : 'نسخ'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const blob = new Blob([exportedCode.convertedCode], {
                      type: 'text/plain;charset=utf-8',
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = exportedCode.fileName;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>تنزيل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setExportedCode(null)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            {exportedCode.notes && (
              <div className="px-4 py-2 text-xs text-slate-300 bg-slate-900/50 border-b border-slate-800">
                {exportedCode.notes}
              </div>
            )}
            <pre dir="ltr" className="flex-1 overflow-auto p-4 font-mono text-xs leading-6 text-emerald-200 m-0">
              <code>{exportedCode.convertedCode}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
