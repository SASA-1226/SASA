import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MousePointerClick,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  StopCircle,
  Terminal,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';

interface BrowserInteractiveElement {
  index: number;
  tag: string;
  role: string;
  text: string;
  placeholder: string;
  type: string;
  href: string;
  selector: string;
}

interface BrowserActionLog {
  id: string;
  step: number;
  action: string;
  detail: string;
  status: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
}

interface BrowserSessionSnapshot {
  sessionId: string;
  currentUrl: string;
  pageTitle: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  currentStep: number;
  maxSteps: number;
  goal: string;
  screenshotBase64: string;
  elementsCount: number;
  elements: BrowserInteractiveElement[];
  consoleErrors: string[];
  finalReport: string;
  extractedResult: string;
  bugsFound: string[];
  logs: BrowserActionLog[];
  updatedAt: number;
}

interface BrowserPilotWorkspaceProps {
  initialSessionId?: string | null;
  initialUrl?: string | null;
  onConsumeInitialSeed?: () => void;
  onSendBugToAgent?: (bugPrompt: string) => void;
}

const SAMPLE_MISSIONS = [
  {
    label: 'فحص التطبيق الحي',
    goal: 'تصفح صفحة SasaMind الحالية، افتح إحدى الأدوات الهندسية وتأكد من عدم وجود أخطاء في الواجهة أو Console، ثم قدّم تقريراً بالنتيجة.',
    startUrl: 'http://127.0.0.1:3000',
  },
  {
    label: 'استخراج بيانات من الويب',
    goal: 'افتح https://example.com واقرأ العنوان والروابط المتاحة وأرجع ملخصاً واضحاً للمحتوى.',
    startUrl: 'https://example.com',
  },
  {
    label: 'تصفح مستودع GitHub',
    goal: 'افتح https://github.com وتفقد الصفحة أو ابحث عن مستودع برمجي واستخرج أهم التفاصيل.',
    startUrl: 'https://github.com',
  },
];

export const BrowserPilotWorkspace: React.FC<BrowserPilotWorkspaceProps> = ({
  initialSessionId,
  initialUrl,
  onConsumeInitialSeed,
  onSendBugToAgent,
}) => {
  const [snapshot, setSnapshot] = useState<BrowserSessionSnapshot | null>(null);
  const [urlInput, setUrlInput] = useState(initialUrl || 'https://example.com');
  const [typeInput, setTypeInput] = useState('');
  const [goalInput, setGoalInput] = useState('');
  const [startUrlInput, setStartUrlInput] = useState(initialUrl || 'https://example.com');

  const [booting, setBooting] = useState(true);
  const [acting, setActing] = useState(false);
  const [launchingTask, setLaunchingTask] = useState(false);
  const [rightTab, setRightTab] = useState<'logs' | 'elements'>('logs');
  const [extensionOpen, setExtensionOpen] = useState(false);
  const [extensionBundle, setExtensionBundle] = useState<{
    appOrigin: string;
    files: Record<string, string>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const viewportImgRef = useRef<HTMLImageElement | null>(null);

  const initSession = useCallback(async (existingId?: string, navigateUrl?: string) => {
    setBooting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/browser/session', {
        method: 'POST',
        body: JSON.stringify(existingId ? { sessionId: existingId } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تشغيل المتصفح.');
      let next = data as BrowserSessionSnapshot;

      if (navigateUrl && navigateUrl.trim() && (!next.currentUrl || next.currentUrl === 'about:blank' || navigateUrl !== next.currentUrl)) {
        const navRes = await apiFetch(
          `/api/browser/session/${encodeURIComponent(next.sessionId)}/action`,
          {
            method: 'POST',
            body: JSON.stringify({ action: 'goto', url: navigateUrl.trim() }),
          }
        );
        if (navRes.ok) {
          next = (await navRes.json()) as BrowserSessionSnapshot;
        }
      }

      setSnapshot(next);
      if (next.currentUrl && next.currentUrl !== 'about:blank') {
        setUrlInput(next.currentUrl);
        setStartUrlInput(next.currentUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تشغيل متصفح Chromium.');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    if (initialSessionId || initialUrl) {
      void initSession(initialSessionId || undefined, initialUrl || undefined).finally(() => {
        onConsumeInitialSeed?.();
      });
    } else {
      void initSession();
    }
  }, [initialSessionId, initialUrl, initSession, onConsumeInitialSeed]);

  const pollSession = useCallback(async (sessionId: string) => {
    const res = await apiFetch(`/api/browser/session/${encodeURIComponent(sessionId)}`);
    if (res.ok) {
      const next = (await res.json()) as BrowserSessionSnapshot;
      setSnapshot(next);
      if (next.currentUrl && next.currentUrl !== 'about:blank') {
        setUrlInput(next.currentUrl);
      }
    }
  }, []);

  useEffect(() => {
    if (!snapshot || snapshot.status !== 'running') return;
    const timer = window.setInterval(() => {
      pollSession(snapshot.sessionId);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [snapshot?.sessionId, snapshot?.status, pollSession]);

  const sendManualAction = async (payload: Record<string, unknown>) => {
    if (!snapshot) return;
    setActing(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(
        `/api/browser/session/${encodeURIComponent(snapshot.sessionId)}/action`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الإجراء.');
      const next = data as BrowserSessionSnapshot;
      setSnapshot(next);
      if (next.currentUrl && next.currentUrl !== 'about:blank') {
        setUrlInput(next.currentUrl);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر التحكم بالمتصفح.');
    } finally {
      setActing(false);
    }
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!viewportImgRef.current || !snapshot || snapshot.status === 'running') return;
    const rect = viewportImgRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 1280);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 800);
    sendManualAction({ action: 'click_xy', x, y });
  };

  const handleLaunchAutonomousTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!snapshot || !goalInput.trim()) return;
    setLaunchingTask(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch(
        `/api/browser/session/${encodeURIComponent(snapshot.sessionId)}/task`,
        {
          method: 'POST',
          body: JSON.stringify({
            goal: goalInput.trim(),
            startUrl: startUrlInput.trim() || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إطلاق مهمة المتصفح.');
      setSnapshot(data as BrowserSessionSnapshot);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إطلاق التنفيذ التلقائي.');
    } finally {
      setLaunchingTask(false);
    }
  };

  const handleStopTask = async () => {
    if (!snapshot) return;
    await apiFetch(`/api/browser/session/${encodeURIComponent(snapshot.sessionId)}/cancel`, {
      method: 'POST',
    });
    await pollSession(snapshot.sessionId);
  };

  const handleResetSession = async () => {
    if (snapshot) {
      await apiFetch(`/api/browser/session/${encodeURIComponent(snapshot.sessionId)}`, {
        method: 'DELETE',
      }).catch(() => undefined);
    }
    await initSession();
  };

  const handleLoadExtensionBundle = async () => {
    setExtensionOpen((prev) => !prev);
    if (extensionBundle) return;
    const res = await apiFetch('/api/browser/extension-bundle');
    if (res.ok) {
      setExtensionBundle(await res.json());
    }
  };

  const downloadExtensionFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleBridgeToGithubAgent = () => {
    if (!snapshot || !onSendBugToAgent) return;
    const issues = [...snapshot.bugsFound, ...snapshot.consoleErrors].slice(0, 12);
    const bugSummary = [
      `تم اكتشاف ملاحظات وأخطاء أثناء اختبار المتصفح التلقائي على الرابط: ${snapshot.currentUrl}`,
      snapshot.finalReport ? `ملخص الفحص: ${snapshot.finalReport}` : '',
      issues.length > 0 ? `الأخطاء المرصودة:\n- ${issues.join('\n- ')}` : '',
      'المطلوب: فحص السبب الجذري في الكود وإصلاحه وإضافة اختبارات والتحقق وفتح Pull Request.',
    ]
      .filter(Boolean)
      .join('\n\n');
    onSendBugToAgent(bugSummary);
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 bg-white dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-lg md:text-xl font-bold flex items-center gap-2">
              <Globe className="w-5 h-5 text-blue-500" />
              <span>المتصفح المستقل والتحكم الآلي الكامل</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              متصفح Chromium حقيقي يعمل بتحكم يدوي مباشر أو تنفيذ مهام تلقائي كامل مع قراءة DOM والتقاط الأخطاء والربط المباشر مع مهندس GitHub PR.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
            <span className="text-slate-500 dark:text-slate-400">
              {snapshot
                ? `الخطوة ${snapshot.currentStep}/${snapshot.maxSteps} · عناصر تفاعلية: ${snapshot.elementsCount}`
                : 'جاري التهيئة...'}
            </span>
            <button
              type="button"
              onClick={handleResetSession}
              disabled={booting}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-sans font-semibold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>إعادة تشغيل المتصفح</span>
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-500 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left 7 cols: Live Browser Chrome + Clickable Screen */}
          <div className="lg:col-span-7 space-y-3">
            {/* Address & Navigation Bar */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-3 space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (urlInput.trim()) {
                    sendManualAction({ action: 'goto', url: urlInput.trim() });
                  }
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => sendManualAction({ action: 'back' })}
                  disabled={!snapshot || acting}
                  title="رجوع"
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => sendManualAction({ action: 'reload' })}
                  disabled={!snapshot || acting}
                  title="تحديث"
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className={`w-4 h-4 ${acting ? 'animate-spin' : ''}`} />
                </button>
                <input
                  type="text"
                  dir="ltr"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs text-left"
                />
                <button
                  type="submit"
                  disabled={!snapshot || acting || !urlInput.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  انتقال
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-400">روابط سريعة:</span>
                  {[
                    { label: 'example.com', url: 'https://example.com' },
                    { label: 'github.com', url: 'https://github.com' },
                    { label: 'wikipedia.org', url: 'https://en.wikipedia.org' },
                    { label: '127.0.0.1:3000', url: 'http://127.0.0.1:3000' },
                  ].map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => {
                        setUrlInput(preset.url);
                        setStartUrlInput(preset.url);
                        sendManualAction({ action: 'goto', url: preset.url });
                      }}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 font-mono cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  {urlInput.trim() && /^https?:\/\//i.test(urlInput.trim()) && (
                    <a
                      href={urlInput.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-blue-500/40 bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 font-sans font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>فتح خارجياً</span>
                    </a>
                  )}
                </div>
                {snapshot?.pageTitle && (
                  <span className="text-slate-500 dark:text-slate-400 truncate max-w-[240px]">
                    {snapshot.pageTitle}
                  </span>
                )}
              </div>
            </div>

            {/* Live Clickable Screen */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#0B0E14] overflow-hidden relative">
              <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-400">
                <span className="flex items-center gap-1.5">
                  <MousePointerClick className="w-3.5 h-3.5 text-blue-400" />
                  <span>شاشة المتصفح التفاعلية (انقر مباشرة في أي مكان للتفاعل)</span>
                </span>
                <span>1280×800</span>
              </div>

              {booting && !snapshot ? (
                <div className="aspect-[16/10] flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
                  <span>جاري تشغيل محرك Chromium الحقيقي...</span>
                </div>
              ) : snapshot?.screenshotBase64 ? (
                <div className="relative aspect-[16/10] bg-slate-950">
                  <img
                    ref={viewportImgRef}
                    src={`data:image/jpeg;base64,${snapshot.screenshotBase64}`}
                    alt="شاشة المتصفح الحية"
                    onClick={handleViewportClick}
                    className={`w-full h-full object-contain select-none ${
                      snapshot.status === 'running' ? 'cursor-wait' : 'cursor-crosshair'
                    }`}
                  />
                  {snapshot.status === 'running' && (
                    <div className="absolute top-3 left-3 bg-blue-600/95 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 shadow-lg">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>الوكيل يعمل داخل المتصفح... خطوة {snapshot.currentStep}</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="aspect-[16/10] flex items-center justify-center text-xs text-slate-500">
                  لا توجد لقطة شاشة بعد
                </div>
              )}

              {/* Remote Keyboard & Scroll Strip */}
              <div className="p-2.5 border-t border-slate-800 bg-[#11151F] flex flex-wrap items-center gap-2">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!typeInput) return;
                    const text = typeInput;
                    setTypeInput('');
                    sendManualAction({ action: 'type', text });
                  }}
                  className="flex-1 min-w-[200px] flex gap-1.5"
                >
                  <input
                    type="text"
                    value={typeInput}
                    onChange={(e) => setTypeInput(e.target.value)}
                    placeholder="اكتب نصاً لإرساله إلى الحقل المحدد بالمتصفح..."
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B0E14] text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={!snapshot || acting || !typeInput}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    إرسال النص
                  </button>
                </form>
                <div className="flex items-center gap-1 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => sendManualAction({ action: 'press_key', key: 'Enter' })}
                    disabled={!snapshot || acting}
                    className="px-2 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    Enter
                  </button>
                  <button
                    type="button"
                    onClick={() => sendManualAction({ action: 'scroll', deltaY: -450 })}
                    disabled={!snapshot || acting}
                    className="px-2 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    تمرير ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => sendManualAction({ action: 'scroll', deltaY: 450 })}
                    disabled={!snapshot || acting}
                    className="px-2 py-1.5 rounded border border-slate-700 text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    تمرير ↓
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Autonomous Mission Runner & Logs */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handleLaunchAutonomousTask}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4 space-y-3"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="flex items-center gap-1.5">
                  <Bot className="w-4 h-4 text-emerald-500" />
                  <span>التفويض وتنفيذ المهام تلقائياً للآخر</span>
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {snapshot?.status || 'idle'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_MISSIONS.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => {
                      setGoalInput(m.goal);
                      setStartUrlInput(m.startUrl);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E1117] hover:border-blue-500 text-[11px] font-semibold cursor-pointer"
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  رابط البداية (اختياري — اتركه للبقاء في الصفحة الحالية)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={startUrlInput}
                  onChange={(e) => setStartUrlInput(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs text-left"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  وصف المهمة المطلوب إنجازها داخل المتصفح
                </label>
                <textarea
                  rows={3}
                  required
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="مثال: افتح الموقع، اختبر نموذج التسجيل أو الأزرار الرئيسية، استخرج النتائج، وأبلغني بأي أخطاء..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs leading-relaxed"
                />
              </div>

              <div className="flex items-center gap-2">
                {snapshot?.status === 'running' ? (
                  <button
                    type="button"
                    onClick={handleStopTask}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <StopCircle className="w-4 h-4" />
                    <span>إيقاف التنفيذ</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!snapshot || launchingTask || !goalInput.trim()}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {launchingTask ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )}
                    <span>ابدأ العمل تلقائياً داخل المتصفح</span>
                  </button>
                )}
              </div>
            </form>

            {/* Final Report & Bug Bridge */}
            {(snapshot?.finalReport ||
              snapshot?.extractedResult ||
              (snapshot && (snapshot.bugsFound.length > 0 || snapshot.consoleErrors.length > 0))) && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5 text-xs">
                <div className="font-bold flex items-center gap-1.5 text-emerald-500">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تقرير المهمة والنتائج المستخرجة</span>
                </div>
                {snapshot.finalReport && (
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {snapshot.finalReport}
                  </p>
                )}
                {snapshot.extractedResult && (
                  <pre
                    dir="auto"
                    className="rounded-lg bg-slate-100 dark:bg-[#0B0E14] p-2.5 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap"
                  >
                    {snapshot.extractedResult}
                  </pre>
                )}
                {(snapshot.bugsFound.length > 0 || snapshot.consoleErrors.length > 0) && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-2.5 space-y-1">
                    <div className="font-bold text-red-500 text-[11px]">
                      أخطاء Console / مشاكل مكتشفة ({snapshot.bugsFound.length + snapshot.consoleErrors.length})
                    </div>
                    <ul className="space-y-0.5 font-mono text-[11px] text-red-400">
                      {[...snapshot.bugsFound, ...snapshot.consoleErrors].slice(0, 8).map((b, i) => (
                        <li key={i} className="truncate">
                          • {b}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {onSendBugToAgent && (
                  <button
                    type="button"
                    onClick={handleBridgeToGithubAgent}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال التقرير والأخطاء لمهندس GitHub (إصلاح + PR)</span>
                  </button>
                )}
              </div>
            )}

            {/* Logs & Elements Tabs */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 text-xs">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRightTab('logs')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      rightTab === 'logs'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    سجل الخطوات ({snapshot?.logs.length || 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('elements')}
                    className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                      rightTab === 'elements'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    عناصر الصفحة ({snapshot?.elementsCount || 0})
                  </button>
                </div>
                <Terminal className="w-3.5 h-3.5 text-slate-400" />
              </div>

              {rightTab === 'logs' ? (
                <div className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px]">
                  {(snapshot?.logs || [])
                    .slice()
                    .reverse()
                    .map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start gap-2 border-b border-slate-100 dark:border-slate-800/50 pb-1"
                      >
                        <span className="text-slate-400 shrink-0">[{log.step}]</span>
                        <span
                          className={
                            log.status === 'error'
                              ? 'text-red-500'
                              : log.status === 'success'
                                ? 'text-emerald-500'
                                : log.status === 'warn'
                                  ? 'text-amber-500'
                                  : 'text-blue-400'
                          }
                        >
                          {log.action}:
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 font-sans">
                          {log.detail}
                        </span>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1 font-mono text-[11px]" dir="ltr">
                  {(snapshot?.elements || []).map((el) => (
                    <div
                      key={el.index}
                      className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800/50 pb-1"
                    >
                      <span className="text-blue-400 shrink-0">
                        [{el.index}] &lt;{el.tag}&gt;
                      </span>
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        {el.text || el.placeholder || el.href || el.role || 'element'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Chrome Extension Companion (MV3) */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4 space-y-2.5 text-xs">
              <button
                type="button"
                onClick={handleLoadExtensionBundle}
                className="w-full flex items-center justify-between font-bold cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Puzzle className="w-4 h-4 text-violet-500" />
                  <span>إضافة Chrome Companion للتحكم في متصفحك الشخصي</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </button>

              {extensionOpen && (
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    حمّل الملفات الثلاثة في مجلد واحد، ثم افتح <span className="font-mono">chrome://extensions</span> وفعل Developer mode واضغط Load unpacked ليتصل متصفحك مباشرة بهذا التطبيق:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {extensionBundle ? (
                      Object.entries(extensionBundle.files).map(([name, content]) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => downloadExtensionFile(name, content)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0E1117] hover:border-blue-500 font-mono text-[11px] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-500" />
                          <span>{name}</span>
                        </button>
                      ))
                    ) : (
                      <span className="text-[11px] text-slate-400">جاري تجهيز الحزمة...</span>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                حماية الشبكة مفعلة: يمنع روابط الملفات المحلية والشبكات الخاصة وبيانات السحابة الحساسة.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
