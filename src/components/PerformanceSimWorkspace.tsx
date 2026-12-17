import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Copy,
  Cpu,
  Gauge,
  Loader2,
  MemoryStick,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { SandboxLanguage } from './SandboxIdeWorkspace';
import { apiFetch } from '../lib/firebase';

interface BottleneckItem {
  location: string;
  issue: string;
  impactMs: number;
  severity: 'high' | 'medium' | 'low';
}

interface StageItem {
  stage: string;
  beforeMs: number;
  afterMs: number;
}

interface PerformanceSimResult {
  latencyMs: number;
  ramUsageMb: number;
  batteryDrainLevel: string;
  batteryImpactNotes: string;
  fpsEstimate: number;
  bigOComplexity: { time: string; space: string };
  summary: string;
  bottlenecks: BottleneckItem[];
  stageBreakdown: StageItem[];
  optimizedCode: string;
}

interface PerformanceSimWorkspaceProps {
  onOpenInSandbox: (project: { language: SandboxLanguage; code: string; title?: string }) => void;
}

const SAMPLE_PERF_CODE = `// Heavy DOM + O(n^2) loop example before optimization
function renderFeedList(posts, likedIds) {
  const container = document.getElementById('feed');
  container.innerHTML = '';
  for (let i = 0; i < posts.length; i++) {
    let isLiked = false;
    for (let j = 0; j < likedIds.length; j++) {
      if (likedIds[j] === posts[i].id) isLiked = true;
    }
    container.innerHTML += '<div class="card">' + posts[i].title + (isLiked ? ' ❤️' : '') + '</div>';
    container.scrollHeight; // forces layout reflow every iteration!
  }
}`;

export const PerformanceSimWorkspace: React.FC<PerformanceSimWorkspaceProps> = ({
  onOpenInSandbox,
}) => {
  const [code, setCode] = useState(SAMPLE_PERF_CODE);
  const [language, setLanguage] = useState('javascript');
  const [targetDevice, setTargetDevice] = useState<'mobile_mid' | 'mobile_low' | 'desktop'>('mobile_mid');
  const [networkProfile, setNetworkProfile] = useState<'4G' | '3G' | 'WiFi'>('4G');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PerformanceSimResult | null>(null);
  const [copiedOptimized, setCopiedOptimized] = useState(false);

  const staticSignals = useMemo(() => {
    const bytes = new Blob([code]).size;
    const lines = code.split(/\r?\n/).length;
    const loopCount = (code.match(/\b(for|while|forEach|map)\b/g) || []).length;
    const domReflowRisks = (code.match(/(innerHTML\s*\+=|scrollHeight|offsetTop|getBoundingClientRect)/g) || []).length;
    return { bytes, lines, loopCount, domReflowRisks };
  }, [code]);

  const handleSimulate = async () => {
    if (!code.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/code/performance-sim', {
        method: 'POST',
        body: JSON.stringify({ code, language, targetDevice, networkProfile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إجراء محاكاة الأداء.');
      setResult(data as PerformanceSimResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء المحاكاة.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyOptimized = async () => {
    if (!result?.optimizedCode) return;
    try {
      await navigator.clipboard.writeText(result.optimizedCode);
      setCopiedOptimized(true);
      setTimeout(() => setCopiedOptimized(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4 space-y-1">
          <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
            <Gauge className="w-6 h-6 sasa-accent-text shrink-0" />
            <span>محاكي الأداء وسرعة التطبيق قبل التشغيل</span>
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
            احسب زمن الاستجابة (ms) واستهلاك الذاكرة (RAM) وتأثير البطارية على الهواتف، واحصل على نسخة محسّنة فائقة السرعة.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls & Code */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  اللغة
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="javascript">JavaScript</option>
                  <option value="typescript">React / TS</option>
                  <option value="python">Python</option>
                  <option value="html">HTML / CSS</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  الجهاز المستهدف
                </label>
                <select
                  value={targetDevice}
                  onChange={(e) => setTargetDevice(e.target.value as 'mobile_mid' | 'mobile_low' | 'desktop')}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="mobile_mid">هاتف متوسط</option>
                  <option value="mobile_low">هاتف اقتصادي</option>
                  <option value="desktop">كمبيوتر مكتبي</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  الشبكة
                </label>
                <select
                  value={networkProfile}
                  onChange={(e) => setNetworkProfile(e.target.value as '4G' | '3G' | 'WiFi')}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="4G">4G LTE</option>
                  <option value="3G">3G بطيئة</option>
                  <option value="WiFi">WiFi سريع</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  الكود المطلوب اختباره
                </label>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {staticSignals.lines} سطر · {staticSignals.bytes} بايت · {staticSignals.loopCount} حلقات
                </span>
              </div>
              <textarea
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={13}
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 resize-y leading-relaxed"
              />
            </div>

            {staticSignals.domReflowRisks > 0 && (
              <div className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                رصد أولي سريع: {staticSignals.domReflowRisks} استدعاءات قد تسبب إعادة رسم الصفحة (Layout Reflow).
              </div>
            )}

            {error && (
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-600 dark:text-red-300">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleSimulate}
              disabled={loading || !code.trim()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري محاكاة المعالج والذاكرة والبطارية...</span>
                </>
              ) : (
                <>
                  <Zap className="w-4 h-4" />
                  <span>تشغيل محاكاة الأداء والسرعة</span>
                </>
              )}
            </button>
          </div>

          {/* Simulation Metrics & Chart */}
          <div className="lg:col-span-7 space-y-4">
            {!result && !loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#131720]/50 p-6 flex flex-col items-center justify-center text-center space-y-2">
                <Cpu className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  لوحة قياس الأداء والموارد جاهزة
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  اختر الجهاز المستهدف واضغط "تشغيل محاكاة الأداء" لحساب الاستجابة، الذاكرة، استهلاك البطارية، ومخطط المقارنة.
                </p>
              </div>
            )}

            {loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin sasa-accent-text" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  جاري تحليل التعقيد الزمني Big-O وحمل المعالج والذاكرة...
                </p>
              </div>
            )}

            {result && !loading && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-3">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Zap className="w-3.5 h-3.5 text-blue-500" />
                      <span>زمن الاستجابة</span>
                    </div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {result.latencyMs} <span className="text-xs font-normal text-slate-400">ms</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-3">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <MemoryStick className="w-3.5 h-3.5 text-emerald-500" />
                      <span>استهلاك RAM</span>
                    </div>
                    <div className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {result.ramUsageMb} <span className="text-xs font-normal text-slate-400">MB</span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-3">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <BatteryCharging className="w-3.5 h-3.5 text-amber-500" />
                      <span>استهلاك البطارية</span>
                    </div>
                    <div
                      className={`text-lg font-extrabold mt-1 ${
                        result.batteryDrainLevel === 'مرتفع'
                          ? 'text-red-500'
                          : result.batteryDrainLevel === 'متوسط'
                            ? 'text-amber-500'
                            : 'text-emerald-500'
                      }`}
                    >
                      {result.batteryDrainLevel}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-3">
                    <div className="text-[11px] text-slate-400">التعقيد والإطارات</div>
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                      {result.fpsEstimate} FPS · {result.bigOComplexity?.time}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      مقارنة زمن التنفيذ قبل وبعد التحسين (ms)
                    </h3>
                    <span className="text-slate-400 font-mono">
                      الذاكرة: {result.bigOComplexity?.space}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {result.summary} · {result.batteryImpactNotes}
                  </p>
                  {result.stageBreakdown.length > 0 && (
                    <div className="h-56 w-full" dir="ltr">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={result.stageBreakdown}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                          <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0F141D',
                              borderColor: '#1E293B',
                              borderRadius: '10px',
                              fontSize: '12px',
                              color: '#F8FAFC',
                            }}
                          />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="beforeMs" name="قبل التحسين (ms)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="afterMs" name="بعد التحسين (ms)" fill="#10b981" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {result.bottlenecks.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      اختناقات الأداء المكتشفة
                    </h3>
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {result.bottlenecks.map((b, i) => (
                        <div key={i} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-4 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              {b.location}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400">{b.issue}</div>
                          </div>
                          <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                            +{b.impactMs} ms
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      الكود المحسّن (أسرع وأخف على البطارية)
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyOptimized}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedOptimized ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedOptimized ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenInSandbox({
                            language: language === 'python' ? 'python' : language === 'html' ? 'html' : 'javascript',
                            code: result.optimizedCode,
                            title: 'نسخة محسّنة الأداء',
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg sasa-accent-bg text-white text-[11px] font-semibold cursor-pointer"
                      >
                        <Terminal className="w-3 h-3" />
                        <span>فتح في Sandbox IDE</span>
                      </button>
                    </div>
                  </div>
                  <pre
                    dir="ltr"
                    className="max-h-60 overflow-auto p-3 rounded-xl bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-800 dark:text-slate-200 leading-relaxed"
                  >
                    {result.optimizedCode}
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
