import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BookOpen,
  BookOpenCheck,
  Bot,
  Briefcase,
  Bug,
  Building2,
  ClipboardCheck,
  Clock,
  Columns2,
  Cpu,
  Crown,
  Database,
  Flame,
  FolderGit2,
  FolderOpen,
  Gauge,
  Globe,
  GraduationCap,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Network,
  Palette,
  Plus,
  Puzzle,
  Search,
  Server,
  ShieldCheck,
  Sun,
  Terminal,
  Timer,
  Trash2,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';
import {
  BillingStatusSnapshot,
  Conversation,
  EnterpriseBot,
  InstalledPlugin,
  PersonaId,
  SavedCreation,
  ThemeAccent,
  ThemeSettings,
  UserRecord,
  WorkspaceId,
} from './types/sasa';
import { auth, authFetch, logOut } from './lib/firebase';
import {
  deleteConversationFromServer,
  deleteCreation,
  deleteCreationFromServer,
  listCreations,
  loadActiveUserId,
  loadConversations,
  loadLocalPlugins,
  loadThemeSettings,
  resolveEffectiveThemeMode,
  saveActiveUserId,
  saveConversations,
  saveCreation,
  saveLocalPlugins,
  saveThemeSettings,
  syncConversationToServer,
  syncCreationToServer,
} from './lib/storage';
import {
  creationMatchesQuery,
  findConversationSnippet,
  matchesKeywords,
} from './lib/search';
import { ChatWorkspace } from './components/ChatWorkspace';
import { UiGeneratorWorkspace } from './components/UiGeneratorWorkspace';
import { SandboxIdeWorkspace, type SandboxLanguage } from './components/SandboxIdeWorkspace';
import { PluginsWorkspace } from './components/PluginsWorkspace';
import { EnterpriseWorkspace } from './components/EnterpriseWorkspace';
import {
  GithubFreelanceWorkspace,
  type GithubDraftProject,
} from './components/GithubFreelanceWorkspace';
import { ModelCompareWorkspace } from './components/ModelCompareWorkspace';
import { AIKnowledgeHub } from './components/AIKnowledgeHub';
import { GalleryWorkspace } from './components/GalleryWorkspace';
import { DatabaseWorkspace } from './components/DatabaseWorkspace';
import { DebuggerWorkspace } from './components/DebuggerWorkspace';
import { BusinessAdvisorWorkspace } from './components/BusinessAdvisorWorkspace';
import { ViralGrowthWorkspace } from './components/ViralGrowthWorkspace';
import { MindMapWorkspace } from './components/MindMapWorkspace';
import { PlagiarismCheckerWorkspace } from './components/PlagiarismCheckerWorkspace';
import { PerformanceSimWorkspace } from './components/PerformanceSimWorkspace';
import { QaTestGeneratorWorkspace } from './components/QaTestGeneratorWorkspace';
import { ProductivityFocusWorkspace } from './components/ProductivityFocusWorkspace';
import { CodeTutorialWorkspace } from './components/CodeTutorialWorkspace';
import { RagKnowledgeWorkspace } from './components/RagKnowledgeWorkspace';
import { EngineeringConsoleWorkspace } from './components/EngineeringConsoleWorkspace';
import { HaMonitoringWorkspace } from './components/HaMonitoringWorkspace';
import { AutonomousAgentWorkspace } from './components/AutonomousAgentWorkspace';
import { BrowserPilotWorkspace } from './components/BrowserPilotWorkspace';
import { OrangeCashModal } from './components/OrangeCashModal';
import { ProPaywallBanner } from './components/ProPaywallBanner';
import { BrandLogo } from './components/BrandLogo';
import { AuthModal } from './components/AuthModal';

function createEmptyConversation(): Conversation {
  return {
    id: crypto.randomUUID(),
    mode: 'qa',
    title: 'محادثة جديدة',
    messages: [],
    updatedAt: Date.now(),
  };
}

const ACCENT_SWATCHES: Array<{ id: ThemeAccent; label: string; color: string }> = [
  { id: 'cobalt', label: 'أزرق', color: '#2563eb' },
  { id: 'emerald', label: 'زمردي', color: '#059669' },
  { id: 'violet', label: 'بنفسجي', color: '#7c3aed' },
  { id: 'amber', label: 'ذهبي', color: '#d97706' },
  { id: 'rose', label: 'وردي', color: '#e11d48' },
];

const TOOL_ITEMS: Array<{
  id: WorkspaceId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isProOnly?: boolean;
}> = [
  { id: 'chat', label: 'المحادثة', icon: MessageSquare },
  { id: 'ui', label: 'تحويل الأفكار لواجهات', icon: LayoutGrid, isProOnly: true },
  { id: 'debugger', label: 'مصحح الأخطاء الذاتي', icon: Bug, isProOnly: true },
  { id: 'plagiarism', label: 'فحص الأصالة وحقوق الكود', icon: ShieldCheck, isProOnly: true },
  { id: 'performance', label: 'محاكي الأداء والسرعة', icon: Gauge, isProOnly: true },
  { id: 'qa', label: 'مولد اختبارات التطبيقات QA', icon: ClipboardCheck, isProOnly: true },
  { id: 'tutorial', label: 'شرح الكود صوت وصورة', icon: GraduationCap, isProOnly: true },
  { id: 'advisor', label: 'المستشار التجاري والمالي', icon: Briefcase, isProOnly: true },
  { id: 'viral', label: 'التسويق الفيروسي', icon: Flame, isProOnly: true },
  { id: 'focus', label: 'إدارة الوقت والتركيز', icon: Timer },
  { id: 'mindmap', label: 'الخرائط الذهنية', icon: Network },
  { id: 'sandbox', label: 'محرك الأكواد الحي', icon: Terminal },
  { id: 'rag', label: 'معرفة RAG الموثقة', icon: BookOpenCheck },
  { id: 'engineering', label: 'مركز الهندسة والاختبارات', icon: Cpu },
  { id: 'ha', label: 'التوافر العالي والمراقبة HA', icon: Server },
  { id: 'agent', label: 'مهندس GitHub المستقل', icon: Bot, isProOnly: true },
  { id: 'browser', label: 'المتصفح المستقل والتحكم الآلي', icon: Globe },
  { id: 'plugins', label: 'متجر الإضافات', icon: Puzzle },
  { id: 'enterprise', label: 'تدريب الشركات', icon: Building2 },
  { id: 'github', label: 'العمل الحر و GitHub', icon: FolderGit2 },
  { id: 'compare', label: 'مقارنة النماذج', icon: Columns2 },
  { id: 'knowledge', label: 'موسوعة الذكاء', icon: BookOpen },
  { id: 'gallery', label: 'المعرض المحفوظ', icon: FolderOpen },
  { id: 'database', label: 'الحساب والذاكرة', icon: Database },
];

const DEFAULT_BILLING_STATUS: BillingStatusSnapshot = {
  isPro: true,
  isDeveloper: false,
  orangeCashNumber: '01214899889',
  plans: [
    { id: 'pro_monthly', label: 'الباقة الشهرية', amountEgp: 199, durationDays: 30 },
    { id: 'pro_quarterly', label: 'الباقة الربع سنوية', amountEgp: 499, durationDays: 90 },
    { id: 'pro_yearly', label: 'الباقة السنوية', amountEgp: 1499, durationDays: 365 },
  ],
  subscriptions: [],
};

export default function App() {
  const [themeSettings, setThemeSettings] = useState<ThemeSettings>(() => loadThemeSettings());
  const [effectiveTheme, setEffectiveTheme] = useState<'dark' | 'light'>(() =>
    resolveEffectiveThemeMode(loadThemeSettings().mode)
  );
  const [themePickerOpen, setThemePickerOpen] = useState(false);

  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceId>('chat');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeUser, setActiveUser] = useState<UserRecord | null>(null);
  const [daysAway, setDaysAway] = useState(0);

  const [installedPlugins, setInstalledPlugins] = useState<InstalledPlugin[]>(() =>
    loadLocalPlugins()
  );
  const [enterpriseBots, setEnterpriseBots] = useState<EnterpriseBot[]>([]);
  const [activeEnterpriseBotId, setActiveEnterpriseBotId] = useState<string>('');

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const existing = loadConversations(loadActiveUserId());
    return existing.length > 0 ? existing : [createEmptyConversation()];
  });
  const [activeConvId, setActiveConvId] = useState<string>(() => {
    const existing = loadConversations(loadActiveUserId());
    return existing[0]?.id || '';
  });

  const [creations, setCreations] = useState<SavedCreation[]>([]);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<{
    text: string;
    persona?: PersonaId;
  } | null>(null);

  const [sandboxProjectSeed, setSandboxProjectSeed] = useState<{
    language: SandboxLanguage;
    code: string;
    title?: string;
  } | null>(null);

  const [githubDraftProject, setGithubDraftProject] = useState<GithubDraftProject | null>(null);
  const [agentTaskSeed, setAgentTaskSeed] = useState<string | null>(null);
  const [browserSeed, setBrowserSeed] = useState<{
    sessionId?: string | null;
    url?: string | null;
  } | null>(null);
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState('');
  const [gallerySearchSeed, setGallerySearchSeed] = useState('');
  const [billingStatus, setBillingStatus] = useState<BillingStatusSnapshot>(DEFAULT_BILLING_STATUS);
  const [orangeCashModalOpen, setOrangeCashModalOpen] = useState(false);

  const convSyncTimerRef = useRef<number | null>(null);
  const sidebarSearchRef = useRef<HTMLInputElement | null>(null);

  const refreshBillingStatus = useCallback(async () => {
    try {
      const res = auth.currentUser
        ? await authFetch('/api/billing/status')
        : await fetch('/api/billing/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as BillingStatusSnapshot;
        setBillingStatus(data);
      }
    } catch {
      // keep default snapshot if offline
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        window.setTimeout(() => sidebarSearchRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const syncCloudSession = useCallback(
    async (fbUser: FirebaseUser, incrementVisit = true) => {
      try {
        const res = await authFetch('/api/db/session', {
          method: 'POST',
          body: JSON.stringify({
            incrementVisit,
            displayName: fbUser.displayName || undefined,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          user: UserRecord;
          daysAway: number;
          conversations: Conversation[];
          creations: SavedCreation[];
        };
        setActiveUser(data.user);
        setDaysAway(data.daysAway || 0);
        saveActiveUserId(data.user.id);

        const localConvs = loadConversations(data.user.id);
        const mergedConvsMap = new Map<string, Conversation>();
        for (const c of localConvs) mergedConvsMap.set(c.id, c);
        for (const c of data.conversations || []) {
          const existing = mergedConvsMap.get(c.id);
          if (!existing || c.updatedAt >= existing.updatedAt) {
            mergedConvsMap.set(c.id, c);
          }
        }
        const mergedConvs = Array.from(mergedConvsMap.values()).sort(
          (a, b) => b.updatedAt - a.updatedAt
        );
        const finalConvs = mergedConvs.length > 0 ? mergedConvs : [createEmptyConversation()];
        setConversations(finalConvs);
        setActiveConvId(finalConvs[0].id);

        const localCreations = await listCreations(data.user.id);
        const mergedCreationsMap = new Map<string, SavedCreation>();
        for (const cr of data.creations || []) mergedCreationsMap.set(cr.id, cr);
        for (const cr of localCreations) {
          const prev = mergedCreationsMap.get(cr.id);
          mergedCreationsMap.set(cr.id, {
            ...prev,
            ...cr,
            dataUrl: cr.dataUrl || prev?.dataUrl,
          });
        }
        const mergedCreations = Array.from(mergedCreationsMap.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        setCreations(mergedCreations);

        // Fetch cloud-synced plugins & enterprise bots concurrently
        const [pluginsRes, botsRes] = await Promise.all([
          authFetch('/api/plugins').catch(() => null),
          authFetch('/api/enterprise/bots').catch(() => null),
        ]);
        if (pluginsRes?.ok) {
          const pData = await pluginsRes.json();
          if (Array.isArray(pData.plugins)) {
            setInstalledPlugins(pData.plugins);
            saveLocalPlugins(pData.plugins);
          }
        }
        if (botsRes?.ok) {
          const bData = await botsRes.json();
          if (Array.isArray(bData.bots)) {
            setEnterpriseBots(bData.bots);
          }
        }
      } catch {
        // fallback to local persistence gracefully
      }
    },
    []
  );

  useEffect(() => {
    const applyTheme = () => {
      const resolved = resolveEffectiveThemeMode(themeSettings.mode);
      setEffectiveTheme(resolved);
      const root = document.documentElement;
      if (resolved === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      root.setAttribute('data-accent', themeSettings.accent);
    };

    applyTheme();
    saveThemeSettings(themeSettings);

    if (themeSettings.mode === 'auto') {
      const id = window.setInterval(applyTheme, 60_000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [themeSettings]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        syncCloudSession(fbUser, true).finally(() => refreshBillingStatus());
      } else {
        setActiveUser(null);
        setDaysAway(0);
        setEnterpriseBots([]);
        setActiveEnterpriseBotId('');
        setInstalledPlugins(loadLocalPlugins());
        const guestId = 'guest_local';
        saveActiveUserId(guestId);
        const guestConvs = loadConversations(guestId);
        const finalConvs = guestConvs.length > 0 ? guestConvs : [createEmptyConversation()];
        setConversations(finalConvs);
        setActiveConvId(finalConvs[0].id);
        listCreations(guestId).then(setCreations);
        refreshBillingStatus();
      }
    });
    return () => unsub();
  }, [syncCloudSession, refreshBillingStatus]);

  useEffect(() => {
    const uid = activeUser?.id || 'guest_local';
    saveConversations(conversations, uid);
  }, [conversations, activeUser?.id]);

  useEffect(() => {
    if (!activeConvId && conversations.length > 0) {
      setActiveConvId(conversations[0].id);
    }
  }, [activeConvId, conversations]);

  const switchWorkspace = (target: WorkspaceId) => {
    const normalized: WorkspaceId =
      target === 'code' || target === 'images' || target === 'videos' || target === 'audio'
        ? 'chat'
        : target;
    setActiveWorkspace(normalized);
    setSidebarOpen(false);
  };

  const handleOpenInSandbox = useCallback(
    (project: { language: SandboxLanguage; code: string; title?: string }) => {
      setSandboxProjectSeed(project);
      setActiveWorkspace('sandbox');
      setSidebarOpen(false);
    },
    []
  );

  const handlePushToGithub = useCallback((project: GithubDraftProject) => {
    setGithubDraftProject(project);
    setActiveWorkspace('github');
    setSidebarOpen(false);
  }, []);

  const handleNewConversation = () => {
    const existingEmpty = conversations.find((c) => c.messages.length === 0);
    if (existingEmpty) {
      setActiveConvId(existingEmpty.id);
      setActiveWorkspace('chat');
      setSidebarOpen(false);
      return;
    }
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setActiveWorkspace('chat');
    setSidebarOpen(false);
  };

  const handleUpdateConversation = (updated: Conversation) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      const next = exists
        ? prev.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev];
      return [...next].sort((a, b) => b.updatedAt - a.updatedAt);
    });
    if (activeUser?.id && updated.messages.length > 0) {
      if (convSyncTimerRef.current) window.clearTimeout(convSyncTimerRef.current);
      convSyncTimerRef.current = window.setTimeout(() => {
        syncConversationToServer(activeUser.id, updated);
      }, 650);
    }
  };

  const handleDeleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteConversationFromServer(id);
    setConversations((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        const fresh = createEmptyConversation();
        setActiveConvId(fresh.id);
        return [fresh];
      }
      if (activeConvId === id) {
        setActiveConvId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleSaveCreation = async (creation: SavedCreation) => {
    const uid = activeUser?.id || 'guest_local';
    const withUser: SavedCreation = { ...creation, userId: uid };
    await saveCreation(withUser);
    syncCreationToServer(uid, withUser);
    setCreations((prev) => [withUser, ...prev]);
  };

  const handleDeleteCreation = async (id: string) => {
    await deleteCreation(id);
    deleteCreationFromServer(id);
    setCreations((prev) => prev.filter((c) => c.id !== id));
  };

  const handleAnimateImageInChat = (_dataUrl: string, prompt: string) => {
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setPendingChatPrompt({
      text: `اصنع فيديو متحرك لهذا المشهد: ${prompt}`,
      persona: 'general',
    });
    setActiveWorkspace('chat');
    setSidebarOpen(false);
  };

  const handleAskSasaFromKnowledge = (
    prompt: string,
    targetWorkspace: 'chat' | 'code' | 'images' | 'videos' = 'chat'
  ) => {
    const prefix =
      targetWorkspace === 'images'
        ? 'ارسم صورة: '
        : targetWorkspace === 'videos'
          ? 'اصنع فيديو: '
          : '';
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setPendingChatPrompt({ text: `${prefix}${prompt}`, persona: 'general' });
    setActiveWorkspace('chat');
  };

  const activeConversation =
    conversations.find((c) => c.id === activeConvId) ||
    conversations[0] ||
    createEmptyConversation();

  const activeToolMeta =
    TOOL_ITEMS.find((n) => n.id === activeWorkspace) || TOOL_ITEMS[0];

  return (
    <div className="flex h-screen w-full overflow-hidden bg-white dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
        />
      )}

      {/* Minimal Sidebar */}
      <aside
        className={`fixed md:static inset-y-0 right-0 z-40 w-[260px] shrink-0 border-l border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#131720] flex flex-col transition-transform duration-200 md:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="p-3 space-y-2.5">
          <div className="flex items-center justify-between px-1.5 h-10">
            <button
              type="button"
              onClick={() => switchWorkspace('chat')}
              className="flex items-center cursor-pointer"
            >
              <BrandLogo size="sm" showWordmark />
            </button>

            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 md:hidden cursor-pointer"
              aria-label="إغلاق القائمة"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleNewConversation}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl sasa-accent-bg text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>محادثة جديدة</span>
          </button>

          {/* Smart Sidebar Keyword Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={sidebarSearchRef}
              type="text"
              value={sidebarSearchQuery}
              onChange={(e) => setSidebarSearchQuery(e.target.value)}
              placeholder="بحث في المحادثات والمشاريع..."
              aria-label="بحث ذكي في المحادثات السابقة والمشاريع المحفوظة"
              className="w-full pr-8 pl-7 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            {sidebarSearchQuery ? (
              <button
                type="button"
                onClick={() => setSidebarSearchQuery('')}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                aria-label="مسح البحث"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="hidden md:inline-block absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none">
                ⌘K
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {sidebarSearchQuery.trim() ? (() => {
            const matchedConvs = conversations.filter((conv) =>
              matchesKeywords(sidebarSearchQuery, [
                conv.title,
                ...conv.messages.map((m) => m.text),
              ])
            );
            const matchedCreations = creations.filter((cr) =>
              creationMatchesQuery(cr, sidebarSearchQuery)
            );
            return (
              <div className="px-3 pb-4 space-y-4">
                <div className="px-2 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    النتائج · <span className="font-mono tabular-nums">{matchedConvs.length}</span> محادثات ·{' '}
                    <span className="font-mono tabular-nums">{matchedCreations.length}</span> مشاريع
                  </span>
                </div>

                {matchedConvs.length === 0 && matchedCreations.length === 0 ? (
                  <div className="px-3 py-6 text-center space-y-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/60 dark:bg-[#0E1117]/60">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      لا توجد نتائج مطابقة للكلمات المفتاحية
                    </p>
                    <button
                      type="button"
                      onClick={() => setSidebarSearchQuery('')}
                      className="text-[11px] font-semibold sasa-accent-text hover:underline cursor-pointer"
                    >
                      عرض كل المحادثات
                    </button>
                  </div>
                ) : (
                  <>
                    {matchedConvs.length > 0 && (
                      <div className="space-y-1">
                        <div className="px-2 text-[11px] font-medium text-slate-400">
                          المحادثات المطابقة
                        </div>
                        {matchedConvs.map((conv) => {
                          const isSelected =
                            activeWorkspace === 'chat' && conv.id === activeConversation.id;
                          const snippet = findConversationSnippet(conv, sidebarSearchQuery);
                          return (
                            <button
                              key={conv.id}
                              type="button"
                              onClick={() => {
                                setActiveConvId(conv.id);
                                setActiveWorkspace('chat');
                                setSidebarOpen(false);
                              }}
                              className={`w-full text-right px-3 py-2 rounded-lg transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/40'
                              }`}
                            >
                              <div className="text-xs font-semibold truncate">{conv.title}</div>
                              {snippet && (
                                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                  {snippet}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {matchedCreations.length > 0 && (
                      <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                        <div className="px-2 text-[11px] font-medium text-slate-400">
                          المشاريع المحفوظة المطابقة
                        </div>
                        {matchedCreations.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setGallerySearchSeed(item.title || sidebarSearchQuery);
                              setActiveWorkspace('gallery');
                              setSidebarOpen(false);
                            }}
                            className="w-full text-right px-3 py-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                          >
                            <div className="text-xs font-semibold truncate">{item.title}</div>
                            <div className="text-[10px] text-slate-400 truncate mt-0.5">
                              {item.type === 'app'
                                ? 'تطبيق واجهة'
                                : item.type === 'code'
                                  ? `كود ${item.language || ''}`
                                  : item.type === 'image'
                                    ? 'صورة'
                                    : item.type === 'video'
                                      ? 'فيديو'
                                      : 'ملف صوتي'}
                              {item.prompt ? ` · ${item.prompt}` : ''}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })() : (
            <>
              <nav className="px-3 pb-3 space-y-0.5">
                {TOOL_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeWorkspace === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.id === 'gallery') setGallerySearchSeed('');
                        switchWorkspace(item.id);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.isProOnly && !billingStatus.isPro ? (
                        <span className="text-[10px] font-mono font-bold text-amber-500 shrink-0">
                          Pro
                        </span>
                      ) : item.id === 'gallery' && creations.length > 0 ? (
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {creations.length}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>

              <div className="px-3 pt-3 pb-4 border-t border-slate-200 dark:border-slate-800/80">
                <div className="px-2 mb-2 text-[11px] font-medium text-slate-400">
                  المحادثات
                </div>

                <div className="space-y-0.5">
                  {conversations.map((conv) => {
                    const isSelected =
                      activeWorkspace === 'chat' && conv.id === activeConversation.id;
                    return (
                      <div
                        key={conv.id}
                        onClick={() => {
                          setActiveConvId(conv.id);
                          setActiveWorkspace('chat');
                          setSidebarOpen(false);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            setActiveConvId(conv.id);
                            setActiveWorkspace('chat');
                            setSidebarOpen(false);
                          }
                        }}
                        className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-slate-200/80 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <span className="truncate">{conv.title}</span>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteConversation(conv.id, e)}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded text-slate-400 hover:text-red-500 transition-opacity shrink-0 cursor-pointer"
                          title="حذف المحادثة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800/80 space-y-1.5">
          {/* Cloud Auth Account Status */}
          {firebaseUser ? (
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0F141D] p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {activeUser?.name || firebaseUser.displayName || 'حساب موثق'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => logOut()}
                  title="تسجيل الخروج"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-red-500 hover:underline cursor-pointer shrink-0"
                >
                  <LogOut className="w-3 h-3" />
                  <span>خروج</span>
                </button>
              </div>
              {firebaseUser.email && (
                <div
                  dir="ltr"
                  className="text-[10px] text-slate-400 truncate font-mono text-left"
                >
                  {firebaseUser.email}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-blue-500/30 bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 shrink-0" />
              <span>دخول (Google / البريد)</span>
            </button>
          )}

          {/* Dynamic UI Theme Studio */}
          <div className="space-y-1.5">
            <button
              type="button"
              onClick={() => setThemePickerOpen((o) => !o)}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Palette className="w-4 h-4 sasa-accent-text" />
                <span>
                  المظهر (
                  {themeSettings.mode === 'auto'
                    ? effectiveTheme === 'dark'
                      ? 'تلقائي ليلي'
                      : 'تلقائي نهاري'
                    : themeSettings.mode === 'dark'
                      ? 'داكن'
                      : 'فاتح'}
                  )
                </span>
              </span>
              {effectiveTheme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-slate-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
            </button>

            {themePickerOpen && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141D] p-2.5 space-y-2.5">
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 text-[11px]">
                  {(
                    [
                      { id: 'dark', label: 'داكن', icon: Moon },
                      { id: 'light', label: 'فاتح', icon: Sun },
                      { id: 'auto', label: 'تلقائي', icon: Clock },
                    ] as const
                  ).map((m) => {
                    const ModeIcon = m.icon;
                    const active = themeSettings.mode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setThemeSettings((prev) => ({ ...prev, mode: m.id }))
                        }
                        className={`flex items-center justify-center gap-1 py-1 rounded-md font-medium cursor-pointer ${
                          active
                            ? 'sasa-accent-bg text-white shadow-sm'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <ModeIcon className="w-3 h-3" />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] text-slate-400">لون الهوية:</span>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          setThemeSettings((prev) => ({ ...prev, accent: sw.id }))
                        }
                        style={{ backgroundColor: sw.color }}
                        className={`w-4 h-4 rounded-full cursor-pointer transition-transform ${
                          themeSettings.accent === sw.id
                            ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#0F141D] scale-110'
                            : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <header className="h-14 shrink-0 px-4 md:px-6 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 md:hidden cursor-pointer"
              aria-label="فتح القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            {activeWorkspace === 'chat' ? (
              <BrandLogo size="sm" showWordmark />
            ) : (
              <span className="flex items-center gap-2.5 min-w-0">
                <BrandLogo size="sm" showWordmark={false} />
                <span className="font-display font-bold text-base text-slate-900 dark:text-white whitespace-nowrap shrink-0">
                  {activeToolMeta.label}
                </span>
              </span>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-2">
            {!firebaseUser && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>تسجيل الدخول</span>
              </button>
            )}
            {activeWorkspace === 'chat' ? (
              <button
                type="button"
                onClick={handleNewConversation}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>محادثة جديدة</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchWorkspace('chat')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>المحادثة</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 min-h-0 overflow-hidden">
          {activeWorkspace === 'chat' && (
            <ChatWorkspace
              conversation={activeConversation}
              creations={creations}
              activeUser={activeUser}
              daysAway={daysAway}
              installedPlugins={installedPlugins}
              enterpriseBots={enterpriseBots}
              activeEnterpriseBotId={activeEnterpriseBotId}
              onChangeEnterpriseBot={setActiveEnterpriseBotId}
              pendingPrompt={pendingChatPrompt}
              onConsumePendingPrompt={() => setPendingChatPrompt(null)}
              onUpdateConversation={handleUpdateConversation}
              onSaveCreation={handleSaveCreation}
              onUserMemoryUpdated={(u) => setActiveUser(u)}
              onOpenInSandbox={handleOpenInSandbox}
              onPushToGithub={handlePushToGithub}
              onOpenBrowserSession={(seed) => {
                setBrowserSeed(seed);
                setActiveWorkspace('browser');
                setSidebarOpen(false);
              }}
              onOpenGithubAgent={(taskSeed) => {
                setAgentTaskSeed(taskSeed);
                setActiveWorkspace('agent');
                setSidebarOpen(false);
              }}
            />
          )}

          {activeWorkspace === 'ui' &&
            (billingStatus.isPro ? (
              <UiGeneratorWorkspace
                onSaveCreation={handleSaveCreation}
                onOpenInSandbox={handleOpenInSandbox}
              />
            ) : (
              <ProPaywallBanner
                toolTitle="تحويل الأفكار إلى واجهات تطبيقات (Text-to-UI)"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'debugger' &&
            (billingStatus.isPro ? (
              <DebuggerWorkspace
                onOpenInSandbox={handleOpenInSandbox}
                onPushToGithub={handlePushToGithub}
              />
            ) : (
              <ProPaywallBanner
                toolTitle="مصحح الأخطاء الذاتي (Self-Healing Debugger)"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'plagiarism' &&
            (billingStatus.isPro ? (
              <PlagiarismCheckerWorkspace
                creations={creations}
                onOpenInSandbox={handleOpenInSandbox}
                onPushToGithub={handlePushToGithub}
              />
            ) : (
              <ProPaywallBanner
                toolTitle="كاشف الأكواد المسروقة وحقوق الملكية"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'performance' &&
            (billingStatus.isPro ? (
              <PerformanceSimWorkspace onOpenInSandbox={handleOpenInSandbox} />
            ) : (
              <ProPaywallBanner
                toolTitle="محاكي الأداء واستهلاك البطارية والذاكرة"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'qa' &&
            (billingStatus.isPro ? (
              <QaTestGeneratorWorkspace creations={creations} />
            ) : (
              <ProPaywallBanner
                toolTitle="مولد سيناريوهات اختبار التطبيقات QA"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'focus' && <ProductivityFocusWorkspace />}

          {activeWorkspace === 'tutorial' &&
            (billingStatus.isPro ? (
              <CodeTutorialWorkspace creations={creations} />
            ) : (
              <ProPaywallBanner
                toolTitle="تحويل الكود إلى شرح صوتي وفيديو تعليمي"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'advisor' &&
            (billingStatus.isPro ? (
              <BusinessAdvisorWorkspace />
            ) : (
              <ProPaywallBanner
                toolTitle="المستشار التجاري والمالي الذكي"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'viral' &&
            (billingStatus.isPro ? (
              <ViralGrowthWorkspace
                onSendScriptToChat={(promptText) => {
                  const fresh = createEmptyConversation();
                  setConversations((prev) => [fresh, ...prev]);
                  setActiveConvId(fresh.id);
                  setPendingChatPrompt({ text: promptText, persona: 'general' });
                  setActiveWorkspace('chat');
                }}
              />
            ) : (
              <ProPaywallBanner
                toolTitle="مولد استراتيجيات التسويق الفيروسي والتريند"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'mindmap' && (
            <MindMapWorkspace
              onSaveCreation={handleSaveCreation}
              onBuildInChat={(promptText) => {
                const fresh = createEmptyConversation();
                setConversations((prev) => [fresh, ...prev]);
                setActiveConvId(fresh.id);
                setPendingChatPrompt({ text: promptText, persona: 'architect' });
                setActiveWorkspace('chat');
              }}
            />
          )}

          {activeWorkspace === 'sandbox' && (
            <SandboxIdeWorkspace
              initialProject={sandboxProjectSeed}
              onConsumeInitialProject={() => setSandboxProjectSeed(null)}
              onSaveCreation={handleSaveCreation}
              onPushToGithub={handlePushToGithub}
            />
          )}

          {activeWorkspace === 'rag' && (
            <RagKnowledgeWorkspace isSignedIn={Boolean(firebaseUser)} />
          )}

          {activeWorkspace === 'engineering' && (
            <EngineeringConsoleWorkspace isSignedIn={Boolean(firebaseUser)} />
          )}

          {activeWorkspace === 'ha' && <HaMonitoringWorkspace />}

          {activeWorkspace === 'agent' &&
            (billingStatus.isPro ? (
              <AutonomousAgentWorkspace
                initialTaskPrompt={agentTaskSeed}
                onConsumeInitialTask={() => setAgentTaskSeed(null)}
              />
            ) : (
              <ProPaywallBanner
                toolTitle="مهندس GitHub المستقل (Autonomous Coding Agent)"
                orangeCashNumber={billingStatus.orangeCashNumber}
                onOpenOrangeCash={() => setOrangeCashModalOpen(true)}
                onBackToFreeChat={() => switchWorkspace('chat')}
              />
            ))}

          {activeWorkspace === 'browser' && (
            <BrowserPilotWorkspace
              initialSessionId={browserSeed?.sessionId || null}
              initialUrl={browserSeed?.url || null}
              onConsumeInitialSeed={() => setBrowserSeed(null)}
              onSendBugToAgent={(bugPrompt) => {
                setAgentTaskSeed(bugPrompt);
                setActiveWorkspace('agent');
              }}
            />
          )}

          {activeWorkspace === 'plugins' && (
            <PluginsWorkspace
              installedPlugins={installedPlugins}
              onPluginsChange={(next) => {
                setInstalledPlugins(next);
                saveLocalPlugins(next);
              }}
              isSignedIn={Boolean(firebaseUser)}
            />
          )}

          {activeWorkspace === 'enterprise' && (
            <EnterpriseWorkspace
              bots={enterpriseBots}
              onBotsChange={setEnterpriseBots}
              isSignedIn={Boolean(firebaseUser)}
              onOpenAuth={() => setAuthModalOpen(true)}
              onUseBotInMainChat={(botId) => {
                setActiveEnterpriseBotId(botId);
                setActiveWorkspace('chat');
              }}
            />
          )}

          {activeWorkspace === 'github' && (
            <GithubFreelanceWorkspace
              creations={creations}
              draftProject={githubDraftProject}
              onConsumeDraftProject={() => setGithubDraftProject(null)}
            />
          )}

          {activeWorkspace === 'compare' && <ModelCompareWorkspace />}

          {activeWorkspace === 'knowledge' && (
            <AIKnowledgeHub onAskSasa={handleAskSasaFromKnowledge} />
          )}

          {activeWorkspace === 'gallery' && (
            <GalleryWorkspace
              creations={creations}
              initialSearchQuery={gallerySearchSeed}
              onDeleteCreation={handleDeleteCreation}
              onAnimateImage={handleAnimateImageInChat}
              onOpenInSandbox={handleOpenInSandbox}
              onPushToGithub={handlePushToGithub}
              onNavigateToStudio={(target) => {
                if (target === 'code') {
                  setActiveWorkspace('sandbox');
                  return;
                }
                const fresh = createEmptyConversation();
                setConversations((prev) => [fresh, ...prev]);
                setActiveConvId(fresh.id);
                setPendingChatPrompt({
                  text:
                    target === 'images'
                      ? 'ارسم لي صورة: '
                      : target === 'videos'
                        ? 'اعمل لي فيديو عن: '
                        : 'ألّف لي موسيقى: ',
                });
                setActiveWorkspace('chat');
              }}
            />
          )}

          {activeWorkspace === 'database' && (
            <DatabaseWorkspace
              activeUser={activeUser}
              isSignedIn={Boolean(firebaseUser)}
              onOpenAuth={() => setAuthModalOpen(true)}
              onRefreshSession={async () => {
                if (firebaseUser) await syncCloudSession(firebaseUser, false);
              }}
              localConversations={conversations}
              localCreations={creations}
              onOpenConversation={(convId) => {
                setActiveConvId(convId);
                setActiveWorkspace('chat');
              }}
            />
          )}
        </main>
      </div>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <OrangeCashModal
        open={orangeCashModalOpen}
        onClose={() => setOrangeCashModalOpen(false)}
        billingStatus={billingStatus}
        isSignedIn={Boolean(firebaseUser)}
        onRefreshStatus={refreshBillingStatus}
        onOpenAuth={() => {
          setOrangeCashModalOpen(false);
          setAuthModalOpen(true);
        }}
      />
    </div>
  );
}
