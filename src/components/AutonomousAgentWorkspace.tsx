import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitPullRequest,
  History,
  KeyRound,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  StopCircle,
  Terminal,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';

interface GithubRepoOption {
  id: number;
  name: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

interface RepoInspection {
  repoFullName: string;
  defaultBranch: string;
  baseCommitSha: string;
  totalTreeFiles: number;
  analyzedPaths: string[];
  architecture: string;
  languages: string[];
  dependencies: Record<string, string>;
  recentCommits: Array<{ sha: string; message: string; author: string; date: string }>;
}

interface ModifiedFileEntry {
  path: string;
  action: 'modify' | 'create' | 'delete';
  summary: string;
  originalContent: string;
  updatedContent: string;
  unifiedDiff?: string;
}

interface AgentRunRow {
  id: string;
  repoFullName: string;
  baseBranch: string;
  isolatedBranch: string;
  permissionTier: 'read_only' | 'sandbox_only' | 'branch_and_pr';
  status: 'queued' | 'running' | 'awaiting_approval' | 'completed' | 'failed' | 'cancelled';
  currentStep: number;
  taskPrompt: string;
  planJson: string;
  analyzedFilesJson: string;
  modifiedFilesJson: string;
  testsPassed: number;
  testsFailed: number;
  securityFindingsJson: string;
  qualityGatesJson: string;
  prUrl: string | null;
  prNumber: number | null;
  tokenCount: number;
  estimatedCostUsd: string;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

interface AgentLogRow {
  id: string;
  stepNumber: number;
  phase: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  detailsJson?: string | null;
  createdAt: number;
}

interface AgentBackupRow {
  id: string;
  baseCommitSha: string;
  filesSnapshotJson: string;
  restoredAt: number | null;
  createdAt: number;
}

interface AgentLessonRow {
  id: string;
  language: string;
  framework: string;
  patternSummary: string;
  fixStrategy: string;
  successCount: number;
}

const STEP_LABELS = [
  '1. فهم المهمة واستدعاء الخبرة',
  '2. استنساخ المستودع بالكامل',
  '3. استكشاف الكود وقراءة الملفات',
  '4. حفظ النسخة الاحتياطية',
  '5. تخصيص الفرع المعزول',
  '6. تطوير وتعديل وإنشاء الملفات',
  '7. تشغيل اختبارات المستودع',
  '8. تحليل الإخفاقات تلقائياً',
  '9. دورة الإصلاح الذاتي',
  '10. فحص الانحدار والأمان STSS',
  '11. تقرير التغيير والتعلم الذاتي',
  '12. بوابة الموافقة وإنشاء PR',
];

interface AutonomousAgentWorkspaceProps {
  initialTaskPrompt?: string | null;
  onConsumeInitialTask?: () => void;
}

export const AutonomousAgentWorkspace: React.FC<AutonomousAgentWorkspaceProps> = ({
  initialTaskPrompt,
  onConsumeInitialTask,
}) => {
  const [ghConnected, setGhConnected] = useState(false);
  const [ghUser, setGhUser] = useState<{ login: string; name: string } | null>(null);
  const [ghMode, setGhMode] = useState<string | null>(null);
  const [repos, setRepos] = useState<GithubRepoOption[]>([]);
  const [patInput, setPatInput] = useState('');
  const [connectingGh, setConnectingGh] = useState(false);

  const [selectedRepo, setSelectedRepo] = useState('');
  const [baseBranch, setBaseBranch] = useState('main');
  const [permissionTier, setPermissionTier] = useState<
    'read_only' | 'sandbox_only' | 'branch_and_pr'
  >('branch_and_pr');
  const [autoApprovePr, setAutoApprovePr] = useState(true);
  const [runMode, setRunMode] = useState<'auto_discover' | 'directed'>('auto_discover');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [followUpPrompt, setFollowUpPrompt] = useState('');

  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<RepoInspection | null>(null);

  const [runs, setRuns] = useState<AgentRunRow[]>([]);
  const [lessons, setLessons] = useState<AgentLessonRow[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<AgentRunRow | null>(null);
  const [activeLogs, setActiveLogs] = useState<AgentLogRow[]>([]);
  const [activeBackup, setActiveBackup] = useState<AgentBackupRow | null>(null);
  const [fileViewMode, setFileViewMode] = useState<'diff' | 'full'>('diff');

  const [launching, setLaunching] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [approvingPr, setApprovingPr] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadGithubStatus = useCallback(async () => {
    const res = await apiFetch('/api/agent/github/auth-status');
    if (res.ok) {
      const data = await res.json();
      setGhConnected(Boolean(data.connected));
      setGhUser(data.user || null);
      setGhMode(data.mode || null);
      const list = (data.repos || []) as GithubRepoOption[];
      setRepos(list);
      if (list.length > 0 && !selectedRepo) {
        setSelectedRepo(list[0].fullName);
        setBaseBranch(list[0].defaultBranch || 'main');
      }
    }
  }, [selectedRepo]);

  const loadRunsAndLessons = useCallback(async () => {
    const res = await apiFetch('/api/agent/runs');
    if (res.ok) {
      const data = await res.json();
      const nextRuns = (data.runs || []) as AgentRunRow[];
      setRuns(nextRuns);
      setLessons((data.lessons || []) as AgentLessonRow[]);
      if (!activeRunId && nextRuns.length > 0) {
        setActiveRunId(nextRuns[0].id);
      }
    }
  }, [activeRunId]);

  const loadRunDetail = useCallback(async (runId: string) => {
    const res = await apiFetch(`/api/agent/runs/${encodeURIComponent(runId)}`);
    if (res.ok) {
      const data = await res.json();
      setActiveRun(data.run || null);
      setActiveLogs(data.logs || []);
      setActiveBackup(data.backup || null);
    }
  }, []);

  useEffect(() => {
    loadGithubStatus();
    loadRunsAndLessons();
  }, [loadGithubStatus, loadRunsAndLessons]);

  useEffect(() => {
    if (initialTaskPrompt && initialTaskPrompt.trim()) {
      setRunMode('directed');
      setPermissionTier('branch_and_pr');
      setAutoApprovePr(true);
      setTaskPrompt(initialTaskPrompt);
      onConsumeInitialTask?.();
    }
  }, [initialTaskPrompt, onConsumeInitialTask]);

  useEffect(() => {
    if (!activeRunId) return;
    loadRunDetail(activeRunId);
  }, [activeRunId, loadRunDetail]);

  useEffect(() => {
    if (!activeRunId) return;
    if (activeRun && activeRun.status !== 'queued' && activeRun.status !== 'running') return;
    const id = window.setInterval(() => {
      loadRunDetail(activeRunId);
      loadRunsAndLessons();
    }, 1800);
    return () => window.clearInterval(id);
  }, [activeRunId, activeRun?.status, loadRunDetail, loadRunsAndLessons]);

  const handleSavePat = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConnectingGh(true);
    try {
      const res = await apiFetch('/api/agent/github/token', {
        method: 'POST',
        body: JSON.stringify({ token: patInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر ربط Token.');
      setPatInput('');
      await loadGithubStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر الاتصال بـ GitHub.');
    } finally {
      setConnectingGh(false);
    }
  };

  const handleConnectOauth = async () => {
    setErrorMsg(null);
    const res = await apiFetch('/api/github/auth/url');
    const data = await res.json();
    if (!data.configured || !data.url) {
      setErrorMsg(data.error || 'OAuth غير مضبوط في Secrets؛ يمكنك ربط GitHub PAT أعلاه مباشرة.');
      return;
    }
    const popup = window.open(data.url, 'sasa_gh_oauth', 'width=620,height=720');
    if (!popup) {
      setErrorMsg('يرجى السماح بالنوافذ المنبثقة لإتمام OAuth.');
      return;
    }
    const timer = window.setInterval(() => {
      if (popup.closed) {
        window.clearInterval(timer);
        loadGithubStatus();
      }
    }, 500);
  };

  const handleDisconnectPat = async () => {
    await apiFetch('/api/agent/github/token', { method: 'DELETE' });
    await loadGithubStatus();
  };

  const handleInspectRepo = async () => {
    if (!selectedRepo) return;
    setErrorMsg(null);
    setInspecting(true);
    try {
      const res = await apiFetch('/api/agent/inspect', {
        method: 'POST',
        body: JSON.stringify({ repoFullName: selectedRepo, branch: baseBranch }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر فحص المستودع.');
      setInspection(data as RepoInspection);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر فحص المستودع.');
    } finally {
      setInspecting(false);
    }
  };

  const handleLaunchRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepo) return;
    if (runMode === 'directed' && !taskPrompt.trim()) return;
    setErrorMsg(null);
    setLaunching(true);
    try {
      const res = await apiFetch('/api/agent/runs', {
        method: 'POST',
        body: JSON.stringify({
          repoFullName: selectedRepo,
          baseBranch,
          permissionTier,
          mode: runMode,
          taskPrompt: taskPrompt.trim(),
          autoApprovePr: permissionTier === 'branch_and_pr' && autoApprovePr,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر بدء المهمة.');
      setActiveRunId(data.runId);
      setTaskPrompt('');
      await Promise.all([loadRunsAndLessons(), loadRunDetail(data.runId)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تشغيل الوكيل.');
    } finally {
      setLaunching(false);
    }
  };

  const handleContinueSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || !followUpPrompt.trim()) return;
    setErrorMsg(null);
    setContinuing(true);
    try {
      const res = await apiFetch(`/api/agent/runs/${encodeURIComponent(activeRun.id)}/continue`, {
        method: 'POST',
        body: JSON.stringify({
          followUpPrompt: followUpPrompt.trim(),
          autoApprovePr: activeRun.permissionTier === 'branch_and_pr' && autoApprovePr,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر متابعة التطوير.');
      setFollowUpPrompt('');
      await loadRunDetail(activeRun.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إرسال التوجيه الإضافي.');
    } finally {
      setContinuing(false);
    }
  };

  const handleApprovePr = async () => {
    if (!activeRun) return;
    setErrorMsg(null);
    setApprovingPr(true);
    try {
      const res = await apiFetch(`/api/agent/runs/${encodeURIComponent(activeRun.id)}/approve-pr`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر فتح Pull Request.');
      await loadRunDetail(activeRun.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر اعتماد وإنشاء PR.');
    } finally {
      setApprovingPr(false);
    }
  };

  const handleRollback = async () => {
    if (!activeRun) return;
    setErrorMsg(null);
    setRollingBack(true);
    try {
      const res = await apiFetch(`/api/agent/runs/${encodeURIComponent(activeRun.id)}/rollback`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر الاستعادة.');
      await loadRunDetail(activeRun.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.');
    } finally {
      setRollingBack(false);
    }
  };

  const handleCancelRun = async () => {
    if (!activeRun) return;
    await apiFetch(`/api/agent/runs/${encodeURIComponent(activeRun.id)}/cancel`, {
      method: 'POST',
    });
    await loadRunDetail(activeRun.id);
  };

  const parsedModified = activeRun
    ? (JSON.parse(activeRun.modifiedFilesJson || '[]') as ModifiedFileEntry[])
    : [];
  const parsedAnalyzed = activeRun
    ? (JSON.parse(activeRun.analyzedFilesJson || '[]') as string[])
    : [];
  const parsedPlan = activeRun
    ? (JSON.parse(activeRun.planJson || '{}') as { summary?: string; findings?: string[] })
    : {};
  const parsedSecurity = activeRun
    ? (JSON.parse(activeRun.securityFindingsJson || '[]') as Array<{
        file: string;
        severity: string;
        issue: string;
      }>)
    : [];
  const parsedGates = activeRun
    ? (JSON.parse(activeRun.qualityGatesJson || '{}') as Record<string, boolean>)
    : {};

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 bg-white dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-blue-500 font-semibold">
              <Bot className="w-4 h-4" />
              <span>AUTONOMOUS SOFTWARE ENGINEER · FULL REPO WORKSPACE · AUTO-PILOT + REACT TOOLS</span>
            </div>
            <h1 className="text-lg md:text-xl font-bold">
              المبرمج المستقل على مستودعات GitHub (دخول كامل وتطوير ذاتي)
            </h1>
          </div>
          <div className="text-xs font-mono">
            {ghConnected && ghUser ? (
              <span className="text-emerald-500 font-semibold">
                متصل بـ GitHub: @{ghUser.login} ({ghMode})
              </span>
            ) : (
              <span className="text-amber-500 font-semibold">غير متصل بـ GitHub بعد</span>
            )}
          </div>
        </div>

        {/* Dual Connection Strip */}
        {!ghConnected ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-5 space-y-4">
            <div className="text-xs font-bold">1. ربط حساب GitHub لتمكين الوكيل من دخول المستودع</div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleConnectOauth}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
              >
                <GitBranch className="w-4 h-4" />
                <span>تسجيل الدخول عبر GitHub OAuth</span>
              </button>
              <span className="text-xs text-slate-400">أو</span>
              <form onSubmit={handleSavePat} className="flex-1 min-w-[260px] flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    dir="ltr"
                    value={patInput}
                    onChange={(e) => setPatInput(e.target.value)}
                    placeholder="ghp_... (يُحفظ مشفراً بـ AES-256 في الخادم فقط)"
                    className="w-full pr-8 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs text-left"
                  />
                </div>
                <button
                  type="submit"
                  disabled={connectingGh || !patInput.trim()}
                  className="px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {connectingGh ? 'جاري التحقق...' : 'ربط Token'}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Launcher Column */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>إعداد المستودع ووضع العمل</span>
                  {ghMode === 'pat' && (
                    <button
                      type="button"
                      onClick={handleDisconnectPat}
                      className="text-[11px] text-red-500 hover:underline cursor-pointer"
                    >
                      فصل Token
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">اختر المستودع</label>
                  <div className="flex gap-2">
                    <select
                      dir="ltr"
                      value={selectedRepo}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedRepo(val);
                        const match = repos.find((r) => r.fullName === val);
                        if (match) setBaseBranch(match.defaultBranch || 'main');
                      }}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs"
                    >
                      {repos.map((r) => (
                        <option key={r.id} value={r.fullName}>
                          {r.fullName} {r.isPrivate ? '(private)' : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleInspectRepo}
                      disabled={inspecting || !selectedRepo}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
                    >
                      {inspecting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'فحص البنية'}
                    </button>
                  </div>
                </div>

                {inspection && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] p-3 text-[11px] space-y-1">
                    <div className="font-bold text-emerald-500">
                      {inspection.architecture} · {inspection.totalTreeFiles} ملف
                    </div>
                    <div className="font-mono text-slate-400">
                      Commit: {inspection.baseCommitSha.slice(0, 7)} · {inspection.languages.join(', ')}
                    </div>
                  </div>
                )}

                {/* Run Mode Switcher */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0E1117] text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setRunMode('auto_discover')}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      runMode === 'auto_discover'
                        ? 'sasa-accent-bg text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>تطوير ذاتي تلقائي</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRunMode('directed')}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      runMode === 'directed'
                        ? 'sasa-accent-bg text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Terminal className="w-3.5 h-3.5" />
                    <span>مهمة محددة</span>
                  </button>
                </div>

                <form onSubmit={handleLaunchRun} className="space-y-3 pt-1">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      مستوى الصلاحية التدريجية
                    </label>
                    <select
                      value={permissionTier}
                      onChange={(e) =>
                        setPermissionTier(
                          e.target.value as 'read_only' | 'sandbox_only' | 'branch_and_pr'
                        )
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs"
                    >
                      <option value="read_only">المستوى 1: قراءة وتحليل ومراجعة فقط</option>
                      <option value="sandbox_only">المستوى 2: تطوير وتعديل واختبار في Sandbox</option>
                      <option value="branch_and_pr">
                        المستوى 3: تطوير كامل + فرع معزول + نظام Pull Request
                      </option>
                    </select>
                  </div>

                  {permissionTier === 'branch_and_pr' && (
                    <label className="flex items-start gap-2 rounded-xl border border-blue-500/30 bg-blue-500/5 p-2.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoApprovePr}
                        onChange={(e) => setAutoApprovePr(e.target.checked)}
                        className="mt-0.5 rounded border-slate-400"
                      />
                      <span className="text-slate-700 dark:text-slate-200 leading-relaxed">
                        <strong>التفويض الكامل لنظام PR:</strong> دفع التعديلات لفرع <span className="font-mono">sasa-agent/*</span> وفتح Pull Request تلقائياً بمجرد نجاح الاختبارات وفحص STSS.
                      </span>
                    </label>
                  )}

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      {runMode === 'auto_discover'
                        ? 'توجيه اختياري إضافي (أو اتركه فارغاً ليدخل ويقرر بنفسه)'
                        : 'المهمة البرمجية المطلوبة'}
                    </label>
                    <textarea
                      rows={3}
                      required={runMode === 'directed'}
                      value={taskPrompt}
                      onChange={(e) => setTaskPrompt(e.target.value)}
                      placeholder={
                        runMode === 'auto_discover'
                          ? 'اختياري: ركّز مثلاً على تحسين الأمان والأداء وإضافة اختبارات وحدة...'
                          : 'مثال: افحص وحدة المدفوعات، عالج الأخطاء الحدية، وأضف اختبارات شاملة...'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs leading-relaxed"
                    />
                  </div>

                  <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>
                      حماية إلزامية: يستنسخ المستودع كاملاً في Sandbox معزول، ولا يعدل {baseBranch} مباشرة أبداً.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={launching || !selectedRepo || (runMode === 'directed' && !taskPrompt.trim())}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {launching ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )}
                    <span>
                      {runMode === 'auto_discover'
                        ? 'أدخل المستودع الآن وابدأ التطوير الذاتي'
                        : 'إطلاق المبرمج المستقل'}
                    </span>
                  </button>
                </form>
              </div>

              {/* Recent Runs */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="flex items-center gap-1.5">
                    <History className="w-4 h-4 text-blue-500" />
                    <span>سجل جلسات البرمجة المستقلة</span>
                  </span>
                  <button
                    type="button"
                    onClick={loadRunsAndLessons}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                {runs.length === 0 ? (
                  <p className="text-[11px] text-slate-400">لم تُطلق أي جلسة بعد.</p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {runs.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setActiveRunId(r.id)}
                        className={`w-full text-right p-2.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                          activeRunId === r.id
                            ? 'border-blue-500 bg-blue-500/10'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="truncate font-bold">{r.repoFullName}</span>
                          <span
                            className={
                              r.status === 'completed'
                                ? 'text-emerald-500'
                                : r.status === 'failed'
                                  ? 'text-red-500'
                                  : r.status === 'awaiting_approval'
                                    ? 'text-amber-500'
                                    : 'text-blue-500'
                            }
                          >
                            {r.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {r.taskPrompt}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Active Run Monitor & IDE Controls */}
            <div className="lg:col-span-7 space-y-4">
              {errorMsg && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-500">
                  {errorMsg}
                </div>
              )}

              {activeRun ? (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div>
                      <div className="text-xs font-bold">{activeRun.taskPrompt}</div>
                      <div className="mt-1 font-mono text-[11px] text-slate-400">
                        الفرع المعزول: <strong className="text-blue-500">{activeRun.isolatedBranch}</strong> ·
                        الخطوة {activeRun.currentStep}/12
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {(activeRun.status === 'queued' || activeRun.status === 'running') && (
                        <button
                          type="button"
                          onClick={handleCancelRun}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/40 text-red-500 text-xs font-semibold cursor-pointer"
                        >
                          <StopCircle className="w-3.5 h-3.5" />
                          <span>إيقاف</span>
                        </button>
                      )}
                      {activeBackup && (
                        <button
                          type="button"
                          onClick={handleRollback}
                          disabled={rollingBack}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-500 text-xs font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{rollingBack ? 'جاري الاستعادة...' : 'استعادة Backup'}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono tabular-nums text-xs">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="text-[10px] font-sans text-slate-400">ملفات المستودع / المعدلة</div>
                      <div className="font-bold mt-0.5">
                        {parsedAnalyzed.length} / {parsedModified.length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="text-[10px] font-sans text-slate-400">الاختبارات (ناجح / فاشل)</div>
                      <div className="font-bold mt-0.5">
                        <span className="text-emerald-500">{activeRun.testsPassed}</span> /{' '}
                        <span className="text-red-500">{activeRun.testsFailed}</span>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="text-[10px] font-sans text-slate-400">ملاحظات الأمان STSS</div>
                      <div className="font-bold mt-0.5">{parsedSecurity.length}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                      <div className="text-[10px] font-sans text-slate-400">التوكن / التكلفة</div>
                      <div className="font-bold mt-0.5">
                        {activeRun.tokenCount} · ${activeRun.estimatedCostUsd}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    المرحلة النشطة: {STEP_LABELS[Math.max(0, Math.min(11, activeRun.currentStep - 1))]}
                  </div>

                  {parsedPlan.summary && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0E1117] p-3 text-xs space-y-1">
                      <div className="font-bold text-blue-500">ملخص ما أنجزه الوكيل داخل المستودع:</div>
                      <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {parsedPlan.summary}
                      </div>
                    </div>
                  )}

                  {/* Quality Gates + Approval Button */}
                  {activeRun.permissionTier === 'branch_and_pr' && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 text-xs">
                      <div className="font-bold flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-500" />
                        <span>بوابات الجودة الخمس (ممنوع الدمج التلقائي)</span>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono">
                        <span>Tests: {parsedGates.testsPassed ? 'PASS' : 'PENDING'}</span>
                        <span>·</span>
                        <span>Security STSS: {parsedGates.securityPassed ? 'PASS' : 'PENDING'}</span>
                        <span>·</span>
                        <span>Diff: {parsedGates.diffReady ? 'READY' : 'NONE'}</span>
                        <span>·</span>
                        <span>Regression: {parsedGates.noRegressions ? 'PASS' : 'PENDING'}</span>
                        <span>·</span>
                        <span>Owner: {parsedGates.ownerApproved ? 'APPROVED' : 'REQUIRED'}</span>
                      </div>

                      {activeRun.status === 'awaiting_approval' && !activeRun.prUrl && (
                        <button
                          type="button"
                          onClick={handleApprovePr}
                          disabled={approvingPr || !parsedGates.testsPassed || !parsedGates.securityPassed}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                        >
                          {approvingPr ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <GitPullRequest className="w-4 h-4" />
                          )}
                          <span>اعتماد ودفع الفرع وإنشاء Pull Request</span>
                        </button>
                      )}

                      {activeRun.prUrl && (
                        <a
                          href={activeRun.prUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-emerald-500 font-bold hover:underline"
                        >
                          <span>تم فتح Pull Request #{activeRun.prNumber} على GitHub</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}

                  {/* Follow-up Sprint Continuation on the same Isolated Branch */}
                  {(activeRun.status === 'awaiting_approval' || activeRun.status === 'completed') &&
                    activeRun.permissionTier !== 'read_only' && (
                      <form
                        onSubmit={handleContinueSprint}
                        className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 space-y-2"
                      >
                        <div className="text-[11px] font-bold text-blue-500">
                          استكمل التطوير على نفس الفرع ({activeRun.isolatedBranch})
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={followUpPrompt}
                            onChange={(e) => setFollowUpPrompt(e.target.value)}
                            placeholder="اطلب تعديلاً إضافياً أو ميزة جديدة أو تحسين اختبارات على نفس التغييرات..."
                            className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs"
                          />
                          <button
                            type="submit"
                            disabled={continuing || !followUpPrompt.trim()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
                          >
                            {continuing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>تابع التطوير</span>
                          </button>
                        </div>
                      </form>
                    )}

                  {/* Modified Files + Unified Diff Viewer */}
                  {parsedModified.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          <FileCode2 className="w-4 h-4 text-blue-500" />
                          <span>الملفات المطورة والمعدلة ({parsedModified.length})</span>
                        </div>
                        <div className="flex gap-1 text-[11px] font-mono">
                          <button
                            type="button"
                            onClick={() => setFileViewMode('diff')}
                            className={`px-2 py-0.5 rounded border cursor-pointer ${
                              fileViewMode === 'diff'
                                ? 'border-blue-500 text-blue-500 font-bold'
                                : 'border-slate-300 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            Unified Diff
                          </button>
                          <button
                            type="button"
                            onClick={() => setFileViewMode('full')}
                            className={`px-2 py-0.5 rounded border cursor-pointer ${
                              fileViewMode === 'full'
                                ? 'border-blue-500 text-blue-500 font-bold'
                                : 'border-slate-300 dark:border-slate-700 text-slate-400'
                            }`}
                          >
                            Full Code
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2 max-h-72 overflow-y-auto">
                        {parsedModified.map((f) => (
                          <details
                            key={f.path}
                            open
                            className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-xs"
                          >
                            <summary className="cursor-pointer font-mono text-[11px] font-bold">
                              [{f.action}] {f.path} — <span className="font-sans font-normal">{f.summary}</span>
                            </summary>
                            {fileViewMode === 'diff' && f.unifiedDiff ? (
                              <pre
                                dir="ltr"
                                className="mt-2 p-2.5 rounded-lg bg-slate-950 font-mono text-[11px] overflow-x-auto max-h-56 leading-relaxed"
                              >
                                {f.unifiedDiff.split('\n').map((line, li) => (
                                  <div
                                    key={li}
                                    className={
                                      line.startsWith('+ ')
                                        ? 'text-emerald-400 bg-emerald-500/10'
                                        : line.startsWith('- ')
                                          ? 'text-red-400 bg-red-500/10'
                                          : 'text-slate-300'
                                    }
                                  >
                                    {line}
                                  </div>
                                ))}
                              </pre>
                            ) : (
                              <pre
                                dir="ltr"
                                className="mt-2 p-2.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto max-h-56"
                              >
                                {f.updatedContent}
                              </pre>
                            )}
                          </details>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Security Findings */}
                  {parsedSecurity.length > 0 && (
                    <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs space-y-1">
                      <div className="font-bold text-red-500 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        <span>ملاحظات الأمان المكتشفة</span>
                      </div>
                      {parsedSecurity.map((sf, i) => (
                        <div key={i} className="text-[11px]">
                          • [{sf.severity}] {sf.file}: {sf.issue}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Live Chronological ReAct Tool & Terminal Logs */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold">سجل أدوات الوكيل والطرفية ({activeLogs.length})</div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 p-3 max-h-64 overflow-y-auto space-y-1.5 font-mono text-[11px]">
                      {activeLogs.map((log) => (
                        <div key={log.id} className="flex items-start gap-2">
                          <span className="text-slate-500 shrink-0">
                            {new Date(log.createdAt).toLocaleTimeString('en-GB')}
                          </span>
                          <span
                            className={
                              log.level === 'error'
                                ? 'text-red-400'
                                : log.level === 'warn'
                                  ? 'text-amber-400'
                                  : log.level === 'success'
                                    ? 'text-emerald-400'
                                    : 'text-blue-400'
                            }
                          >
                            [{log.phase}]
                          </span>
                          <span className="font-sans text-slate-200">{log.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#131720] p-8 text-center text-xs text-slate-400 space-y-2">
                  <Sparkles className="w-6 h-6 mx-auto text-blue-500" />
                  <div>
                    اختر مستودعاً واضغط «أدخل المستودع الآن وابدأ التطوير الذاتي» أو اكتب مهمتك البرمجية.
                  </div>
                </div>
              )}

              {/* Self-Improvement Lessons */}
              {lessons.length > 0 && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>ذاكرة التعلم الذاتي (مقفلة عن تعديل سياسات الأمان)</span>
                  </div>
                  <div className="space-y-1.5 text-[11px] text-slate-500 dark:text-slate-300">
                    {lessons.slice(0, 5).map((l) => (
                      <div key={l.id}>
                        • [{l.language} · {l.framework}] {l.patternSummary} → {l.fixStrategy} (×
                        {l.successCount})
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {errorMsg && !ghConnected && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-500 flex items-center gap-2">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </div>
    </div>
  );
};
