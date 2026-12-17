import React, { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitBranch,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Rocket,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';

export interface GithubDraftProject {
  title: string;
  summary?: string;
  files: Array<{ path: string; content: string }>;
}

interface GithubStatus {
  configured: boolean;
  connected: boolean;
  user: {
    login: string;
    name: string;
    avatarUrl?: string;
    profileUrl?: string;
  } | null;
  callbackUrls: string[];
}

interface GithubRepo {
  id: number;
  name: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
}

interface GithubFreelanceWorkspaceProps {
  creations: SavedCreation[];
  draftProject?: GithubDraftProject | null;
  onConsumeDraftProject?: () => void;
}

export const GithubFreelanceWorkspace: React.FC<GithubFreelanceWorkspaceProps> = ({
  creations,
  draftProject,
  onConsumeDraftProject,
}) => {
  const [status, setStatus] = useState<GithubStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);

  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);

  const [projectTitle, setProjectTitle] = useState('sasa-freelance-project');
  const [projectSummary, setProjectSummary] = useState('مشروع ويب تفاعلي احترافي جاهز للتسليم');
  const [files, setFiles] = useState<Array<{ path: string; content: string }>>([
    {
      path: 'index.html',
      content:
        '<!DOCTYPE html>\n<html lang="ar" dir="rtl">\n<head><meta charset="UTF-8"><title>مشروع صاصا</title></head>\n<body><h1>مرحباً بالعالم</h1></body>\n</html>',
    },
  ]);
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);

  const [createNewRepo, setCreateNewRepo] = useState(true);
  const [newRepoName, setNewRepoName] = useState('sasa-client-project');
  const [isPrivateRepo, setIsPrivateRepo] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState('');
  const [branch, setBranch] = useState('main');
  const [commitMessage, setCommitMessage] = useState('Deploy production build via Sasa Studio');

  const [pushing, setPushing] = useState(false);
  const [pushResult, setPushResult] = useState<{
    repoUrl: string;
    branch: string;
    pushedFiles: string[];
  } | null>(null);

  const [packaging, setPackaging] = useState(false);
  const [handoverMessage, setHandoverMessage] = useState('');
  const [copiedHandover, setCopiedHandover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRepos = useCallback(async () => {
    setLoadingRepos(true);
    try {
      const res = await fetch('/api/github/repos', { credentials: 'include' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.repos)) {
        setRepos(data.repos);
        if (data.repos.length > 0) {
          setSelectedRepoFullName(data.repos[0].fullName);
          setBranch(data.repos[0].defaultBranch || 'main');
        }
      }
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/github/status', { credentials: 'include' });
      const data = (await res.json()) as GithubStatus;
      setStatus(data);
      if (data.connected) {
        await loadRepos();
      }
    } catch {
      // ignore
    } finally {
      setLoadingStatus(false);
    }
  }, [loadRepos]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    if (!draftProject) return;
    setProjectTitle(draftProject.title || 'sasa-project');
    setProjectSummary(draftProject.summary || 'تم التجهيز من مساحة عمل صاصا');
    setNewRepoName(
      (draftProject.title || 'sasa-project')
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || `sasa-app-${Date.now().toString().slice(-4)}`
    );
    if (draftProject.files.length > 0) {
      setFiles(draftProject.files);
      setSelectedFileIdx(0);
    }
    onConsumeDraftProject?.();
  }, [draftProject, onConsumeDraftProject]);

  const handleConnectGithub = async () => {
    setErrorMsg(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/github/auth/url', { credentials: 'include' });
      const data = (await res.json()) as {
        configured: boolean;
        url?: string;
        error?: string;
      };
      if (!data.configured || !data.url) {
        setErrorMsg(data.error || 'يرجى ضبط GITHUB_CLIENT_ID و GITHUB_CLIENT_SECRET في Settings > Secrets أولاً.');
        setConnecting(false);
        return;
      }

      const w = 620;
      const h = 720;
      const left = Math.max(0, (window.screen.width - w) / 2);
      const top = Math.max(0, (window.screen.height - h) / 2);
      const popup = window.open(
        data.url,
        'sasa_github_oauth',
        `width=${w},height=${h},left=${left},top=${top}`
      );
      if (!popup) {
        setErrorMsg('يرجى السماح بالنوافذ المنبثقة (Popups) لإتمام ربط GitHub.');
        setConnecting(false);
        return;
      }

      await new Promise<void>((resolve) => {
        let settled = false;
        const cleanup = () => {
          window.removeEventListener('message', onMsg);
          window.clearInterval(pollTimer);
        };
        const onMsg = (ev: MessageEvent) => {
          if (ev.origin !== window.location.origin) return;
          if (ev.data?.type === 'OAUTH_AUTH_SUCCESS') {
            settled = true;
            cleanup();
            resolve();
          } else if (ev.data?.type === 'OAUTH_AUTH_ERROR') {
            settled = true;
            cleanup();
            setErrorMsg(ev.data?.error || 'تعذر إتمام المصادقة مع GitHub.');
            resolve();
          }
        };
        const pollTimer = window.setInterval(() => {
          if (popup.closed && !settled) {
            settled = true;
            cleanup();
            resolve();
          }
        }, 500);
        window.addEventListener('message', onMsg);
      });

      await refreshStatus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بـ GitHub.');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnectGithub = async () => {
    try {
      await fetch('/api/github/logout', { method: 'POST', credentials: 'include' });
      setRepos([]);
      await refreshStatus();
    } catch {
      // ignore
    }
  };

  const handleLoadFromCreation = (creationId: string) => {
    const item = creations.find((c) => c.id === creationId);
    if (!item) return;
    setProjectTitle(item.title || 'sasa-project');
    setProjectSummary(item.prompt || item.title);
    const loadedFiles =
      item.files && item.files.length > 0
        ? item.files.map((f) => ({ path: f.path, content: f.content }))
        : item.code
          ? [
              {
                path:
                  item.language === 'python'
                    ? 'main.py'
                    : item.language === 'javascript'
                      ? 'index.js'
                      : 'index.html',
                content: item.code,
              },
            ]
          : [];
    if (loadedFiles.length > 0) {
      setFiles(loadedFiles);
      setSelectedFileIdx(0);
    }
  };

  const handleGenerateFreelancePackage = async () => {
    if (packaging) return;
    setPackaging(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/freelance/package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectTitle,
          projectSummary,
          files: files.map((f) => ({ path: f.path })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تجهيز حزمة التسليم.');

      const gitignoreContent = 'node_modules/\n.env\n.env.local\ndist/\n.DS_Store\n';
      setFiles((prev) => {
        const filtered = prev.filter(
          (f) => f.path !== 'README.md' && f.path !== '.gitignore'
        );
        return [
          ...filtered,
          { path: 'README.md', content: data.readmeMd },
          { path: '.gitignore', content: gitignoreContent },
        ];
      });
      setHandoverMessage(data.clientHandoverMessage || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر توليد ملفات التسليم.');
    } finally {
      setPackaging(false);
    }
  };

  const handlePushToGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pushing) return;
    setPushing(true);
    setErrorMsg(null);
    setPushResult(null);
    try {
      const res = await fetch('/api/github/push', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          createNewRepo,
          newRepoName,
          isPrivate: isPrivateRepo,
          repoFullName: selectedRepoFullName,
          description: projectSummary,
          branch,
          commitMessage,
          files,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر رفع المشروع إلى GitHub.');
      setPushResult({
        repoUrl: data.repoUrl,
        branch: data.branch,
        pushedFiles: data.pushedFiles || [],
      });
      await loadRepos();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر دفع الملفات إلى GitHub.');
    } finally {
      setPushing(false);
    }
  };

  const codeCreations = creations.filter(
    (c) => (c.type === 'app' || c.type === 'code') && (c.code || (c.files && c.files.length > 0))
  );

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 bg-white dark:bg-[#0E1117]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FolderGit2 className="w-5 h-5 sasa-accent-text" />
              <span>التكامل مع العمل الحر و GitHub (Freelance & Git Push)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              اربط حسابك في GitHub، جهّز ملفات التسليم الاحترافية للعملاء (README ورسالة التسليم)، وادفع مشاريعك كمستودعات حقيقية بضغطة زر.
            </p>
          </div>

          <button
            type="button"
            onClick={handleGenerateFreelancePackage}
            disabled={packaging}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-semibold cursor-pointer"
          >
            {packaging ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Briefcase className="w-3.5 h-3.5" />
            )}
            <span>تجهيز حزمة تسليم للعميل (README + رسالة)</span>
          </button>
        </div>

        {/* GitHub OAuth Connection Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121721] p-5">
          {loadingStatus ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري التحقق من حالة ربط GitHub...</span>
            </div>
          ) : status?.connected && status.user ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {status.user.avatarUrl ? (
                  <img
                    src={status.user.avatarUrl}
                    alt={status.user.login}
                    className="w-10 h-10 rounded-full border border-slate-300 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full sasa-accent-soft flex items-center justify-center font-bold">
                    GH
                  </div>
                )}
                <div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <span>{status.user.name}</span>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                      @{status.user.login}
                    </span>
                  </div>
                  {status.user.profileUrl && (
                    <a
                      href={status.user.profileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] sasa-accent-text hover:underline"
                    >
                      <span>عرض الحساب على GitHub</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadRepos}
                  disabled={loadingRepos}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRepos ? 'animate-spin' : ''}`} />
                  <span>تحديث المستودعات</span>
                </button>
                <button
                  type="button"
                  onClick={handleDisconnectGithub}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>فصل الحساب</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 sasa-accent-text" />
                  <span>ربط حساب GitHub عبر OAuth 2.0</span>
                </div>
                {status && !status.configured ? (
                  <div className="text-xs text-amber-700 dark:text-amber-300 space-y-1">
                    <p>
                      لتفعيل الدفع المباشر لـ GitHub، أضف <code>GITHUB_CLIENT_ID</code> و <code>GITHUB_CLIENT_SECRET</code> في إعدادات البيئة (Settings &gt; Secrets)، واضبط Callback URL التالي في GitHub OAuth App:
                    </p>
                    <div dir="ltr" className="font-mono text-[11px] bg-black/10 dark:bg-black/40 px-2.5 py-1.5 rounded-lg select-all">
                      {status.callbackUrls?.[0]}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    سجّل دخولك إلى GitHub من نافذة آمنة لدفع أكوادك وإنشاء المستودعات مباشرة.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleConnectGithub}
                disabled={connecting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
              >
                {connecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FolderGit2 className="w-4 h-4" />
                )}
                <span>{connecting ? 'جاري الربط...' : 'ربط حساب GitHub'}</span>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {pushResult && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                تم دفع المشروع إلى GitHub بنجاح ({pushResult.pushedFiles.length} ملفات على فرع {pushResult.branch})
              </div>
              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono" dir="ltr">
                {pushResult.pushedFiles.join(' · ')}
              </div>
            </div>
            <a
              href={pushResult.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
            >
              <span>فتح المستودع على GitHub</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Files & Project Source Selector */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  ملفات المشروع الجاهزة للدفع ({files.length})
                </span>
                {codeCreations.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) handleLoadFromCreation(e.target.value);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-800 dark:text-slate-100 focus:outline-none"
                  >
                    <option value="">استيراد مشروع محفوظ من المعرض...</option>
                    {codeCreations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.type === 'app' ? 'تطبيق' : c.language || 'كود'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1" dir="ltr">
                {files.map((f, idx) => (
                  <button
                    key={`${f.path}-${idx}`}
                    type="button"
                    onClick={() => setSelectedFileIdx(idx)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap cursor-pointer ${
                      idx === selectedFileIdx
                        ? 'sasa-accent-bg text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>{f.path}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const nextName = `file-${files.length + 1}.txt`;
                    setFiles((prev) => [...prev, { path: nextName, content: '// New file\n' }]);
                    setSelectedFileIdx(files.length);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ملف جديد</span>
                </button>
              </div>

              {files[selectedFileIdx] && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={files[selectedFileIdx].path}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFiles((prev) =>
                          prev.map((item, i) =>
                            i === selectedFileIdx ? { ...item, path: val } : item
                          )
                        );
                      }}
                      className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] font-mono text-xs text-slate-900 dark:text-slate-100"
                    />
                    {files.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setFiles((prev) => prev.filter((_, i) => i !== selectedFileIdx));
                          setSelectedFileIdx(0);
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs text-red-500 hover:bg-red-500/10 cursor-pointer"
                      >
                        حذف الملف
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={12}
                    dir="ltr"
                    spellCheck={false}
                    value={files[selectedFileIdx].content}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFiles((prev) =>
                        prev.map((item, i) =>
                          i === selectedFileIdx ? { ...item, content: val } : item
                        )
                      );
                    }}
                    className="w-full p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs leading-6 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {handoverMessage && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121721] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-500" />
                    <span>رسالة التسليم الجاهزة للعميل (مستقل / خمسات / Upwork)</span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(handoverMessage);
                      setCopiedHandover(true);
                      setTimeout(() => setCopiedHandover(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium sasa-accent-text hover:underline cursor-pointer"
                  >
                    {copiedHandover ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedHandover ? 'تم النسخ' : 'نسخ الرسالة'}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {handoverMessage}
                </p>
              </div>
            )}
          </div>

          {/* Git Push Target Form */}
          <form
            onSubmit={handlePushToGithub}
            className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <UploadCloud className="w-4 h-4 sasa-accent-text" />
                <span>إعدادات الدفع إلى GitHub</span>
              </h3>
              <GitBranch className="w-4 h-4 text-slate-400" />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0D121B]">
              <button
                type="button"
                onClick={() => setCreateNewRepo(true)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  createNewRepo
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                إنشاء مستودع جديد
              </button>
              <button
                type="button"
                onClick={() => setCreateNewRepo(false)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  !createNewRepo
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                مستودع حالي
              </button>
            </div>

            {createNewRepo ? (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500">
                    اسم المستودع الجديد (بالإنجليزية)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={newRepoName}
                    onChange={(e) => setNewRepoName(e.target.value)}
                    placeholder="client-dashboard-app"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] font-mono text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPrivateRepo}
                    onChange={(e) => setIsPrivateRepo(e.target.checked)}
                    className="accent-blue-600"
                  />
                  <span>مستودع خاص (Private Repository للعميل)</span>
                </label>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">اختر المستودع</label>
                <select
                  value={selectedRepoFullName}
                  onChange={(e) => {
                    setSelectedRepoFullName(e.target.value);
                    const matched = repos.find((r) => r.fullName === e.target.value);
                    if (matched) setBranch(matched.defaultBranch || 'main');
                  }}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  {repos.length === 0 ? (
                    <option value="">لا توجد مستودعات محمّلة بعد</option>
                  ) : (
                    repos.map((r) => (
                      <option key={r.id} value={r.fullName}>
                        {r.fullName} {r.isPrivate ? '(Private)' : '(Public)'}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">الفرع (Branch)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] font-mono text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">وصف المشروع</label>
                <input
                  type="text"
                  value={projectSummary}
                  onChange={(e) => setProjectSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-500">رسالة Commit</label>
              <input
                type="text"
                dir="ltr"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              disabled={!status?.connected || pushing || files.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              {pushing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Rocket className="w-4 h-4" />
              )}
              <span>
                {pushing
                  ? 'جاري الدفع إلى GitHub...'
                  : status?.connected
                    ? `دفع ${files.length} ملفات إلى GitHub الآن`
                    : 'اربط حساب GitHub أولاً للدفع'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
