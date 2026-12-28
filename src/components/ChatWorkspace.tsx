import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Brain,
  Check,
  Code2,
  Compass,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileDown,
  FileText,
  Film,
  FolderGit2,
  GitPullRequest,
  Globe,
  Hammer,
  Image as ImageIcon,
  Layers,
  Loader2,
  Monitor,
  PenLine,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Smartphone,
  Sparkles,
  Tablet,
  Terminal,
  Volume2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  BuiltAppProject,
  ChatFollowUpSuggestion,
  ChatMessage,
  ChatWorkMode,
  Conversation,
  EnterpriseBot,
  GroundingSource,
  InstalledPlugin,
  MediaAttachment,
  PersonaId,
  QueuedChatMessage,
  SavedCreation,
  UserRecord,
} from '../types/sasa';
import { GeniusChatComposer } from './GeniusChatComposer';
import {
  fileToAttachment,
  loadPersistentQueue,
  loadQueuePaused,
  loadQueueSync,
  savePersistentQueue,
  saveQueuePaused,
} from '../lib/storage';
import { getOptionalIdToken } from '../lib/firebase';
import { BrandLogo } from './BrandLogo';
import { exportConversationAsMarkdown, exportConversationAsPdf } from '../lib/exporters';
import {
  renderSceneToWebmVideo,
  svgDataUrlToPngDataUrl,
  synthesizeCompositionToWav,
} from '../lib/freeMediaSynth';
import { MarkdownRenderer } from './MarkdownRenderer';
import { LiveVoiceModal } from './LiveVoiceModal';

interface ChatWorkspaceProps {
  conversation: Conversation;
  creations: SavedCreation[];
  activeUser?: UserRecord | null;
  daysAway?: number;
  installedPlugins?: InstalledPlugin[];
  enterpriseBots?: EnterpriseBot[];
  activeEnterpriseBotId?: string;
  onChangeEnterpriseBot?: (botId: string) => void;
  pendingPrompt?: { text: string; persona?: PersonaId } | null;
  onConsumePendingPrompt?: () => void;
  onUpdateConversation: (updated: Conversation) => void;
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onUserMemoryUpdated?: (user: UserRecord) => void;
  onOpenInSandbox?: (project: {
    language: 'html' | 'javascript' | 'python';
    code: string;
    title?: string;
  }) => void;
  onPushToGithub?: (project: {
    title: string;
    summary?: string;
    files: Array<{ path: string; content: string }>;
  }) => void;
  onOpenBrowserSession?: (seed: { sessionId?: string | null; url?: string | null }) => void;
  onOpenGithubAgent?: (taskPrompt: string) => void;
}

const STARTER_PROMPTS: Array<{
  label: string;
  prompt: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    label: 'برمج لي تطبيق متكامل',
    prompt: 'ابني لي تطبيق إدارة مهام وميزانية يومية احترافي برسوم بيانية وحفظ تلقائي للبيانات',
    icon: Code2,
  },
  {
    label: 'اعمل فيديو بالصوت 15 ثانية',
    prompt: 'اعمل فيديو بالصوت مدته 15 ثانية عن رحلة بين النجوم والمجرات بأسلوب سينمائي',
    icon: Film,
  },
  {
    label: 'ارسم لي صورة إبداعية',
    prompt: 'ارسم لي صورة فنية لغروب الشمس فوق صحراء ذهبية وأهرامات بأسلوب حديث',
    icon: ImageIcon,
  },
  {
    label: 'اقترح عليا أفكار فيديو ومشاريع',
    prompt: 'اقترح عليا 3 أفكار فيديوهات وتطبيقات إبداعية بالذكاء الاصطناعي لأختار منها.',
    icon: Sparkles,
  },
];

const QUESTION_BYPASS_RE =
  /^(?:اشرح|ما هو|ما هي|ما الفرق|ازاي|كيف|لماذا|متى|أين|هل|قارن|لخص|ترجم|احسب|من\s+طورك|من\s+انت|من\s+أنت)\b/i;

const GOOGLE_SEARCH_SIGNAL_RE =
  /جوجل|ابحث\s+في|ابحث\s+على|ابحث\s+عن|أخبار\s+اليوم|سعر\s+|أسعار\s+|الطقس|طقس\s+|مباريات\s+اليوم|نتيجة\s+مباراة|أحدث\s+أخبار|أحدث\s+تحديث|توثيق\s+رسمي|آخر\s+إصدار|google\s+search|latest\s+(?:news|docs|version|release|update)|official\s+docs|today'?s?\s+weather|current\s+price/i;

const MEMORY_CUE_RE =
  /اسمي|أنا\s+|انا\s+|عمري|سني|أعمل|اشتغل|بشتغل|شغال|مهنتي|وظيفتي|تخصصي|مشروعي|شركتي|مدينتي|بلدي|ساكن|مقيم|بحب|أحب|أفضل|بفضل|تذكر|احفظ|ملاحظة|بياناتي|مطور|مبرمج|مصمم|طالب|مهندس|my name|i am |i'm |i work|my project|remember that/i;

function extractClientDurationSeconds(input: string): number | null {
  const text = input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).toLowerCase();
  if (/دقيقتين|2\s*(?:دقيقة|دقائق|min|minutes?)/.test(text)) return 120;
  if (/دقيقة\s*ونصف|دقيقة\s*ونص/.test(text)) return 90;
  if (/نصف\s*دقيقة|نص\s*دقيقة/.test(text)) return 30;
  if (/ربع\s*دقيقة/.test(text)) return 15;
  if (/ثلاث\s*دقائق/.test(text)) return 180;
  const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:دقيقة|دقائق|min|minutes?)/);
  if (minMatch) {
    const secs = Math.round(Number(minMatch[1]) * 60);
    if (Number.isFinite(secs) && secs >= 2) return Math.min(180, secs);
  }
  if (/(?:^|\s)دقيقة(?:\s|$|كاملة)/.test(text)) return 60;
  if (/ثانيتين/.test(text)) return 2;
  const secMatch = text.match(/(\d+)\s*(?:ثانية|ثواني|ثوانٍ|ث|secs?|seconds?|s\b)/);
  if (secMatch) {
    const secs = Number(secMatch[1]);
    if (Number.isFinite(secs) && secs >= 2) return Math.min(180, Math.round(secs));
  }
  return null;
}

function detectClientFastRoute(cleaned: string): {
  intent: 'chat' | 'app' | 'video' | 'image' | 'music' | 'tts' | 'browser' | 'github';
  useWebSearch: boolean;
  aspectRatio: '1:1' | '16:9' | '9:16';
  durationSeconds: number;
  refinedPrompt: string;
  ttsText: string;
  targetUrl?: string;
} {
  const lower = cleaned.toLowerCase();
  const urlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);

  const hasGithubSignal =
    /(?:جيتهاب|github|pull\s*request|\bpr\b|مستودع|branch|برنش|الريبو|repo)/i.test(lower) &&
    /(?:اشتغل|افحص|عدّل|عدل|طوّر|طور|اعمل|انشئ|أنشئ|نفّذ|نفذ|ارفع|افتح\s*pr|لوحدك|تلقائ|push|commit|fix|build|autonomous|run)/i.test(
      lower
    );
  if (hasGithubSignal) {
    return {
      intent: 'github',
      useWebSearch: false,
      aspectRatio: '1:1',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
      targetUrl: urlMatch?.[0],
    };
  }

  const hasExplicitBrowseVerb =
    /(?:متصفح\s*خارجي|تصفح\s*خارجي|افتح\s*(?:ال)?(?:لينك|رابط|موقع|صفحة)|تصفح\s*(?:ال)?(?:لينك|رابط|موقع|صفحة)?|ادخل\s*(?:على|علي)\s*(?:ال)?(?:لينك|رابط|موقع)|افحص\s*(?:ال)?(?:لينك|رابط|موقع|صفحة)|استخرج\s*(?:من\s*)?(?:ال)?(?:لينك|رابط|موقع)|web\s*brows(?:ing|er)|browse\s+|visit\s+https?:|open\s+https?:|inspect\s+https?:)/i.test(
      lower
    );
  if (hasExplicitBrowseVerb || (urlMatch && !QUESTION_BYPASS_RE.test(lower))) {
    return {
      intent: 'browser',
      useWebSearch: false,
      aspectRatio: '16:9',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
      targetUrl: urlMatch?.[0],
    };
  }

  if (GOOGLE_SEARCH_SIGNAL_RE.test(lower)) {
    return {
      intent: 'chat',
      useWebSearch: true,
      aspectRatio: '1:1',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    };
  }

  if (QUESTION_BYPASS_RE.test(lower)) {
    return {
      intent: 'chat',
      useWebSearch: false,
      aspectRatio: '1:1',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    };
  }

  const isAppVerb =
    /(?:ابني|ابنيلي|اصنع|صمم|برمج|طوّر|طور|انشئ|أنشئ|اعمل|عدّل|عدل|حسّن|حسن|أضف\s+ميزة)\s+(?:لي\s+|لنا\s+)?(?:تطبيق|برنامج|موقع|منصة|نظام|لوحة\s*تحكم|متجر|لعبة|أداة|آلة\s*حاسبة|مفكرة|تطبيق\s*ويب|التطبيق)/i.test(
      lower
    ) ||
    /(?:build|create|develop|make|design|upgrade|modify)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:web\s*app|app|application|website|dashboard|game|tool|saas|platform|store)/i.test(
      lower
    );

  if (isAppVerb) {
    return {
      intent: 'app',
      useWebSearch: false,
      aspectRatio: '16:9',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
    };
  }

  const isSuggestionOrQuestion =
    /^(?:اقترح|اشرح|ازاي|كيف|لماذا|متى|أين|هل|ما هو|ما هي|عطني أفكار|أعطني أفكار|اقترح لي|اقترح عليا)/.test(
      lower
    ) || /أفكار\s+فيديو|اقتراحات\s+فيديو|لأختار\s+منها/.test(lower);

  const hasVideoSignal =
    !isSuggestionOrQuestion &&
    /(?:فيديو|مقطع|موشن|حرك|حوّل.*فيديو|حول.*فيديو|تمديد\s+المشهد|تصدير\s+الفيديو|تنسيق\s+عمودي|video|motion|animate)/i.test(
      lower
    );

  if (hasVideoSignal) {
    const isVertical =
      /عمودي|طولي|9:16|ريلز|رييلز|تيك\s*توك|إنستغرام|انستغرام|ستوري|شورتس|vertical|portrait|reels|tiktok|shorts/i.test(
        lower
      );
    return {
      intent: 'video',
      useWebSearch: false,
      aspectRatio: isVertical ? '9:16' : '16:9',
      durationSeconds: extractClientDurationSeconds(cleaned) ?? 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    };
  }

  if (
    /(?:^|\s)(?:ارسم|صمم\s+صورة|اعمل\s+صورة|انشئ\s+صورة|أنشئ\s+صورة|اعمل\s+شعار|صمم\s+شعار|صمم\s+بوستر|draw|generate\s+an?\s+image)/i.test(
      lower
    )
  ) {
    const ratio = /عمودي|طولي|9:16|ستوري|portrait/i.test(lower)
      ? '9:16'
      : /عرضي|أفقي|16:9|خلفية|landscape/i.test(lower)
        ? '16:9'
        : '1:1';
    return {
      intent: 'image',
      useWebSearch: false,
      aspectRatio: ratio,
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
    };
  }

  if (/(?:^|\s)(?:اعمل\s+موسيقى|ألف\s+موسيقى|الف\s+موسيقى|ألف\s+لحن|اعمل\s+لحن|مقطوعة\s+موسيقية|compose\s+music)/i.test(lower)) {
    return {
      intent: 'music',
      useWebSearch: false,
      aspectRatio: '1:1',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
    };
  }

  if (/(?:^|\s)(?:حوّل\s+النص\s+لصوت|حول\s+النص\s+لصوت|اقرأ\s+بصوت|انطق|سجل\s+تعليق\s+صوتي|read\s+aloud|text\s+to\s+speech)/i.test(lower)) {
    return {
      intent: 'tts',
      useWebSearch: false,
      aspectRatio: '1:1',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    };
  }

  return {
    intent: 'chat',
    useWebSearch: false,
    aspectRatio: '1:1',
    durationSeconds: 8,
    refinedPrompt: cleaned,
    ttsText: cleaned,
  };
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  conversation,
  creations,
  activeUser,
  daysAway = 0,
  installedPlugins = [],
  enterpriseBots = [],
  activeEnterpriseBotId = '',
  onChangeEnterpriseBot,
  pendingPrompt,
  onConsumePendingPrompt,
  onUpdateConversation,
  onSaveCreation,
  onUserMemoryUpdated,
  onOpenInSandbox,
  onPushToGithub,
  onOpenBrowserSession,
  onOpenGithubAgent,
}) => {
  const [composerSeed, setComposerSeed] = useState<string | null>(null);
  const [workMode, setWorkMode] = useState<ChatWorkMode>(conversation.workMode || 'build');
  const [attachments, setAttachments] = useState<MediaAttachment[]>([]);
  const [forceWebSearch, setForceWebSearch] = useState(false);
  const [activePluginId, setActivePluginId] = useState<string>('');
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [capturingScreen, setCapturingScreen] = useState(false);
  const [expandedLongMsgs, setExpandedLongMsgs] = useState<Record<string, boolean>>({});
  const [messageQueue, setMessageQueue] = useState<QueuedChatMessage[]>(() => loadQueueSync());
  const [queuePaused, setQueuePaused] = useState<boolean>(() => loadQueuePaused());
  const [queueHydrated, setQueueHydrated] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [workbenchApp, setWorkbenchApp] = useState<BuiltAppProject | null>(null);
  const [workbenchTab, setWorkbenchTab] = useState<'preview' | 'files'>('preview');
  const [workbenchViewport, setWorkbenchViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);
  const [copiedFileOk, setCopiedFileOk] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dispatchingQueueIdRef = useRef<string | null>(null);
  const queueLatestRef = useRef<QueuedChatMessage[]>(messageQueue);
  const queuePausedLatestRef = useRef<boolean>(queuePaused);
  const latestHandleSendRef = useRef<
    | ((
        rawText?: string,
        overrideMode?: ChatWorkMode,
        explicitAttachments?: MediaAttachment[],
        explicitSearch?: boolean
      ) => Promise<boolean>)
    | null
  >(null);

  useEffect(() => {
    let cancelled = false;
    loadPersistentQueue()
      .then((persisted) => {
        if (cancelled) return;
        if (persisted.length > 0) {
          setMessageQueue((prev) => {
            const merged = new Map<string, QueuedChatMessage>();
            for (const item of persisted) merged.set(item.id, item);
            for (const item of prev) {
              if (!merged.has(item.id)) merged.set(item.id, item);
            }
            return Array.from(merged.values()).sort(
              (a, b) => (a.orderIndex ?? a.createdAt) - (b.orderIndex ?? b.createdAt)
            );
          });
        }
      })
      .finally(() => {
        if (!cancelled) setQueueHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    queueLatestRef.current = messageQueue;
    if (!queueHydrated) return;
    void savePersistentQueue(messageQueue);
  }, [messageQueue, queueHydrated]);

  useEffect(() => {
    queuePausedLatestRef.current = queuePaused;
    saveQueuePaused(queuePaused);
  }, [queuePaused]);

  useEffect(() => {
    const flushBeforeUnload = () => {
      void savePersistentQueue(queueLatestRef.current);
      saveQueuePaused(queuePausedLatestRef.current);
    };
    window.addEventListener('beforeunload', flushBeforeUnload);
    return () => window.removeEventListener('beforeunload', flushBeforeUnload);
  }, []);

  useEffect(() => {
    setWorkMode(conversation.workMode || 'build');
  }, [conversation.id, conversation.workMode]);

  useEffect(() => {
    if (pendingPrompt?.text) {
      setComposerSeed(pendingPrompt.text);
      if (pendingPrompt.persona === 'architect') {
        setWorkMode('plan');
      }
      onConsumePendingPrompt?.();
    }
  }, [pendingPrompt, onConsumePendingPrompt]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages.length, isBusy]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2600);
  };

  const handleChangeWorkMode = (nextMode: ChatWorkMode) => {
    setWorkMode(nextMode);
    if (conversation.workMode !== nextMode) {
      onUpdateConversation({
        ...conversation,
        workMode: nextMode,
      });
    }
  };

  const handlePickFiles = async (files: File[]) => {
    if (!files.length) return;
    try {
      const converted = await Promise.all(files.slice(0, 4).map(fileToAttachment));
      setAttachments((prev) => [...prev, ...converted].slice(0, 4));
    } catch {
      showToast('تعذر قراءة الملف المرفق.');
    }
  };

  const handleCaptureScreenshot = async () => {
    if (capturingScreen || !navigator.mediaDevices?.getDisplayMedia) {
      showToast('التقاط الشاشة غير مدعوم في هذا المتصفح، يمكنك لصق الصورة مباشرة بـ Ctrl+V.');
      return;
    }
    setCapturingScreen(true);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement('canvas');
      const maxW = 1440;
      const vw = video.videoWidth || 1280;
      const vh = video.videoHeight || 720;
      const scale = vw > maxW ? maxW / vw : 1;
      canvas.width = Math.round(vw * scale);
      canvas.height = Math.round(vh * scale);
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      for (const track of stream.getTracks()) track.stop();

      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.split(',')[1] || '';
      if (base64) {
        setAttachments((prev) =>
          [
            ...prev,
            {
              id: crypto.randomUUID(),
              name: `screenshot-${Date.now()}.png`,
              mimeType: 'image/png',
              data: base64,
              previewUrl: dataUrl,
            },
          ].slice(0, 4)
        );
        showToast('تم التقاط لقطة الشاشة بنجاح! اكتب سؤالك لتحليلها.');
      }
    } catch {
      // user canceled capture
    } finally {
      setCapturingScreen(false);
    }
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleSpeakMessage = async (msgId: string, text: string) => {
    if (speakingMsgId === msgId) {
      audioRef.current?.pause();
      setSpeakingMsgId(null);
      return;
    }

    const plain = text.replace(/```[\s\S]*?```/g, ' ').replace(/[#*`]/g, '').trim();
    if (!plain) return;

    setSpeakingMsgId(msgId);
    try {
      const res = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: plain.slice(0, 1200),
          voiceName: 'Kore',
          style: 'Clear, natural Arabic and English assistant voice',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تشغيل الصوت.');

      audioRef.current?.pause();
      const audio = new Audio(data.audioDataUrl);
      audioRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      await audio.play();
    } catch (err) {
      setSpeakingMsgId(null);
      showToast(err instanceof Error ? err.message : 'تعذر قراءة النص صوتياً.');
    }
  };

  const stopWork = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (messageQueue.length > 0) {
      setQueuePaused(true);
    }
    setIsBusy(false);
  };

  const handleEnqueueMessage = (
    finalText: string,
    overrideMode?: ChatWorkMode,
    explicitSearch?: boolean
  ) => {
    const clean = finalText.trim();
    const queuedAtts = overrideMode ? [] : [...attachments];
    if (!clean && queuedAtts.length === 0) return;

    const entry: QueuedChatMessage = {
      id: crypto.randomUUID(),
      conversationId: conversation.id,
      text: clean,
      workMode: overrideMode || workMode,
      attachments: queuedAtts,
      forceWebSearch: explicitSearch ?? forceWebSearch,
      status: 'pending',
      attempts: 0,
      createdAt: Date.now(),
    };
    if (!overrideMode) {
      setAttachments([]);
    }
    if (conversation.messages.length === 0) {
      onUpdateConversation({ ...conversation, updatedAt: Date.now() });
    }
    setMessageQueue((prev) => {
      const next = [...prev, entry];
      void savePersistentQueue(next);
      showToast(`تم حفظ الرسالة #${next.length} في قائمة الانتظار على جهازك ولن تُمسح إلا بعد اكتمالها.`);
      return next;
    });
  };

  const handleEnhanceDraft = async (rawText: string, mode: ChatWorkMode): Promise<string> => {
    const res = await fetch('/api/chat/enhance-prompt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: rawText, workMode: mode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'تعذر تحسين الصياغة.');
    return String(data.enhancedPrompt || rawText);
  };

  const fetchFollowUpSuggestions = async (
    userPrompt: string,
    assistantText: string,
    mode: ChatWorkMode
  ): Promise<ChatFollowUpSuggestion[]> => {
    try {
      const res = await fetch('/api/chat/followups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userPrompt, assistantText, workMode: mode }),
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.items) ? (data.items as ChatFollowUpSuggestion[]) : [];
    } catch {
      return [];
    }
  };

  const resolveMediaUrl = (msg: ChatMessage): string | undefined => {
    if (!msg.generatedMedia) return undefined;
    const saved = creations.find((c) => c.id === msg.generatedMedia?.creationId);
    return saved?.dataUrl || msg.generatedMedia.inlineDataUrl;
  };

  const downloadDataUrl = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  const handleSend = async (
    rawText?: string,
    overrideMode?: ChatWorkMode,
    explicitAttachments?: MediaAttachment[],
    explicitSearch?: boolean
  ): Promise<boolean> => {
    const textToSend = (rawText ?? '').trim();
    const effectiveWorkMode: ChatWorkMode = overrideMode || workMode;
    if (overrideMode && overrideMode !== workMode) {
      setWorkMode(overrideMode);
    }
    const currentAttachments =
      explicitAttachments !== undefined
        ? explicitAttachments
        : overrideMode
          ? []
          : [...attachments];
    const effectiveSearch = explicitSearch !== undefined ? explicitSearch : forceWebSearch;

    if (!textToSend && currentAttachments.length === 0) return false;
    if (isBusy) {
      handleEnqueueMessage(textToSend, effectiveWorkMode, effectiveSearch);
      return false;
    }

    const imageAttachments = currentAttachments.filter((a) =>
      a.mimeType.startsWith('image/')
    );
    const audioAttachments = currentAttachments.filter((a) =>
      a.mimeType.startsWith('audio/')
    );
    const binaryOrDocAttachments = currentAttachments.filter(
      (a) =>
        !a.mimeType.startsWith('audio/') &&
        (a.mimeType.startsWith('image/') ||
          a.mimeType === 'application/pdf' ||
          Boolean(a.textContent))
    );

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text:
        textToSend ||
        (audioAttachments.length > 0
          ? 'فرّغ هذا الملف الصوتي'
          : 'حلّل هذه الملفات المرفقة بالتفصيل'),
      workMode: effectiveWorkMode,
      attachments: binaryOrDocAttachments.length > 0 ? binaryOrDocAttachments : undefined,
      createdAt: Date.now(),
    };

    const assistantMessageId = crypto.randomUUID();
    const initialModelMsg: ChatMessage = {
      id: assistantMessageId,
      role: 'model',
      text: '',
      workMode: effectiveWorkMode,
      statusLabel:
        effectiveWorkMode === 'plan'
          ? 'جاري التحليل العميق ورسم الخطة المعمارية...'
          : 'جاري فهم طلبك...',
      createdAt: Date.now(),
    };

    const nextMessages = [...conversation.messages, userMessage];
    const titleSeed = userMessage.text || 'ملف مرفق';
    const nextTitle =
      conversation.messages.length === 0
        ? titleSeed.slice(0, 44) + (titleSeed.length > 44 ? '…' : '')
        : conversation.title;

    let workingConv: Conversation = {
      ...conversation,
      workMode: effectiveWorkMode,
      title: nextTitle,
      messages: [...nextMessages, initialModelMsg],
      updatedAt: Date.now(),
    };
    onUpdateConversation(workingConv);

    if (!overrideMode) {
      setAttachments([]);
    }
    setIsBusy(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const updateAssistantMsg = (patch: Partial<ChatMessage>) => {
      workingConv = {
        ...workingConv,
        updatedAt: Date.now(),
        messages: workingConv.messages.map((m) =>
          m.id === assistantMessageId ? { ...m, ...patch } : m
        ),
      };
      onUpdateConversation(workingConv);
    };

    try {
      // Case A: Audio attachment -> automatic multi-language transcription
      if (audioAttachments.length > 0) {
        updateAssistantMsg({ statusLabel: 'جاري تفريغ الملف الصوتي وتحديد اللغة تلقائياً...' });
        const trRes = await fetch('/api/audio/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            audioData: audioAttachments[0].data,
            mimeType: audioAttachments[0].mimeType,
            sourceLanguage: 'auto',
            instruction: textToSend || undefined,
          }),
        });
        const trData = await trRes.json();
        if (!trRes.ok) throw new Error(trData.error || 'تعذر تفريغ الملف الصوتي.');
        const formattedTranscript = [
          trData.detectedLanguage ? `**اللغة المكتشفة:** ${trData.detectedLanguage}` : '',
          trData.transcript,
          trData.summary ? `\n\n**ملخص سريع:** ${trData.summary}` : '',
        ]
          .filter(Boolean)
          .join('\n\n');
        updateAssistantMsg({
          text: formattedTranscript,
          statusLabel: undefined,
        });
        return true;
      }

      // Case A2: Active Installed Plugin Runner inside Chat
      const selectedPlugin = activePluginId
        ? installedPlugins.find((p) => p.pluginId === activePluginId && p.enabled)
        : undefined;
      if (selectedPlugin) {
        updateAssistantMsg({ statusLabel: `جاري تشغيل الإضافة: ${selectedPlugin.name}...` });
        const authToken = await getOptionalIdToken();
        const pluginHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) pluginHeaders.Authorization = `Bearer ${authToken}`;
        const pluginRes = await fetch('/api/plugins/run', {
          method: 'POST',
          headers: pluginHeaders,
          signal: controller.signal,
          body: JSON.stringify({
            pluginId: selectedPlugin.pluginId,
            kind: selectedPlugin.kind,
            input: textToSend,
            promptTemplate: selectedPlugin.promptTemplate,
            endpointUrl: selectedPlugin.endpointUrl,
          }),
        });
        const pluginData = await pluginRes.json();
        if (!pluginRes.ok) throw new Error(pluginData.error || 'تعذر تنفيذ الإضافة.');
        if (pluginData.outputType === 'image' && pluginData.dataUrl) {
          const creationId = crypto.randomUUID();
          await onSaveCreation({
            id: creationId,
            type: 'image',
            title: `${selectedPlugin.name}: ${textToSend.slice(0, 36)}`,
            prompt: textToSend,
            dataUrl: pluginData.dataUrl,
            createdAt: Date.now(),
          });
          updateAssistantMsg({
            statusLabel: undefined,
            text: pluginData.output || 'تم تنفيذ الإضافة:',
            generatedMedia: {
              creationId,
              type: 'image',
              title: selectedPlugin.name,
              mimeType: 'image/svg+xml',
              inlineDataUrl: pluginData.dataUrl,
            },
          });
        } else {
          updateAssistantMsg({
            statusLabel: undefined,
            text:
              pluginData.outputType === 'text'
                ? `**نتيجة إضافة ${selectedPlugin.name}:**\n\n\`\`\`json\n${pluginData.output}\n\`\`\``
                : `**نتيجة إضافة ${selectedPlugin.name}:**\n\n${pluginData.output}`,
          });
        }
        return true;
      }

      // Case B: Instant 0ms client routing (Plan mode always goes to deep architectural chat)
      const hasNonTextFile = binaryOrDocAttachments.some((a) => !a.textContent);
      const route =
        effectiveWorkMode === 'plan'
          ? {
              intent: 'chat' as const,
              useWebSearch: GOOGLE_SEARCH_SIGNAL_RE.test(textToSend.slice(0, 4000)),
              aspectRatio: '1:1' as const,
              durationSeconds: 8,
              refinedPrompt: textToSend,
              ttsText: textToSend,
            }
          : !hasNonTextFile && (binaryOrDocAttachments.length === 0 || imageAttachments.length > 0)
            ? detectClientFastRoute(textToSend.slice(0, 12_000))
            : {
                intent: 'chat' as const,
                useWebSearch: GOOGLE_SEARCH_SIGNAL_RE.test(textToSend.slice(0, 4000)),
                aspectRatio: '1:1' as const,
                durationSeconds: 8,
                refinedPrompt: textToSend,
                ttsText: textToSend,
              };

      const intent: string = route.intent || 'chat';
      const refinedPrompt: string = route.refinedPrompt || textToSend;
      const aspectRatio: '1:1' | '16:9' | '9:16' =
        route.aspectRatio === '16:9' || route.aspectRatio === '9:16'
          ? route.aspectRatio
          : '1:1';
      const durationSec = Math.min(
        180,
        Math.max(2, Number(route.durationSeconds) || 8)
      );

      const authToken = await getOptionalIdToken();

      // Background durable memory extraction only when personal cues appear and user is authenticated
      if (authToken && MEMORY_CUE_RE.test(textToSend)) {
        fetch('/api/db/memory/extract', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ text: textToSend }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.user) onUserMemoryUpdated?.(data.user);
          })
          .catch(() => {});
      }

      // -2. EXTERNAL WEB BROWSING TOOL & LIVE BROWSER PILOT IN CHAT
      if (intent === 'browser') {
        const wantsInteractivePilot =
          /(?:انقر|اضغط|املأ|نموذج|سجل|اختبر|تأكد\s+من\s+الأزرار|المتصفح\s*الآلي|تحكم\s+في|click|fill|form|test\s+ui)/i.test(
            textToSend
          );
        const extractedUrl = route.targetUrl;

        if (wantsInteractivePilot) {
          updateAssistantMsg({
            statusLabel: 'جاري فتح المتصفح الحقيقي وتنفيذ المهمة خطوة بخطوة...',
          });
          const pilotHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          if (authToken) pilotHeaders.Authorization = `Bearer ${authToken}`;
          const sessRes = await fetch('/api/browser/session', {
            method: 'POST',
            credentials: 'include',
            headers: pilotHeaders,
            signal: controller.signal,
            body: JSON.stringify({}),
          });
          const sessData = await sessRes.json();
          if (!sessRes.ok) throw new Error(sessData.error || 'تعذر تشغيل المتصفح.');

          const taskRes = await fetch(
            `/api/browser/session/${encodeURIComponent(sessData.sessionId)}/task`,
            {
              method: 'POST',
              credentials: 'include',
              headers: pilotHeaders,
              signal: controller.signal,
              body: JSON.stringify({
                goal: textToSend,
                startUrl: extractedUrl,
              }),
            }
          );
          let snap = await taskRes.json();
          if (!taskRes.ok) throw new Error(snap.error || 'تعذر إطلاق مهمة المتصفح.');

          for (let i = 0; i < 18 && snap.status === 'running'; i += 1) {
            await new Promise((r) => setTimeout(r, 1400));
            if (controller.signal.aborted) break;
            const pollRes = await fetch(
              `/api/browser/session/${encodeURIComponent(sessData.sessionId)}`,
              { credentials: 'include', headers: pilotHeaders, signal: controller.signal }
            );
            if (pollRes.ok) {
              snap = await pollRes.json();
              updateAssistantMsg({
                statusLabel: `المتصفح يعمل (${snap.currentStep}/${snap.maxSteps})...`,
                browserTaskMeta: {
                  sessionId: snap.sessionId,
                  url: snap.currentUrl || extractedUrl || '',
                  title: snap.pageTitle || 'جلسة تصفح حية',
                  screenshotBase64: snap.screenshotBase64,
                  extractedResult: snap.extractedResult,
                  bugsFound: snap.bugsFound,
                  sourceMode: 'pilot',
                },
              });
            }
          }

          updateAssistantMsg({
            statusLabel: undefined,
            text:
              snap.finalReport ||
              `تم فتح المتصفح على الرابط ${snap.currentUrl || extractedUrl || ''} وإتمام التنفيذ (${snap.currentStep} خطوات).`,
            browserTaskMeta: {
              sessionId: snap.sessionId,
              url: snap.currentUrl || extractedUrl || '',
              title: snap.pageTitle || snap.currentUrl || 'المتصفح التفاعلي',
              screenshotBase64: snap.screenshotBase64,
              extractedResult: snap.extractedResult,
              bugsFound: [...(snap.bugsFound || []), ...(snap.consoleErrors || [])].slice(0, 8),
              sourceMode: 'pilot',
            },
          });
          return true;
        }

        // Fast External Web Browsing Tool (/api/web/browse)
        updateAssistantMsg({
          statusLabel: extractedUrl
            ? `جاري فتح وتصفح الرابط الخارجي: ${extractedUrl}`
            : 'جاري تشغيل أداة التصفح الخارجية وجلب المحتوى واللقطة...',
        });
        const browseHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) browseHeaders.Authorization = `Bearer ${authToken}`;
        const cleanedQuery = extractedUrl
          ? textToSend.replace(extractedUrl, '').trim()
          : textToSend
              .replace(/^(?:تصفح\s*(?:خارجي(?:اً)?|في\s+الويب)?|افتح\s*(?:موقع|رابط|صفحة)?|ادخل\s*على|متصفح\s*خارجي|browse)\s*/i, '')
              .trim();

        const brRes = await fetch('/api/web/browse', {
          method: 'POST',
          credentials: 'include',
          headers: browseHeaders,
          signal: controller.signal,
          body: JSON.stringify({
            url: extractedUrl || undefined,
            query: cleanedQuery || textToSend,
            includeScreenshot: true,
            summarize: true,
          }),
        });
        const brData = await brRes.json();
        if (!brRes.ok) throw new Error(brData.error || 'تعذر تصفح الرابط الخارجي.');

        updateAssistantMsg({
          statusLabel: undefined,
          text: brData.summary || `تم تصفح **${brData.title}** بنجاح:\n\n${(brData.textContent || '').slice(0, 1400)}`,
          browserTaskMeta: {
            url: brData.url,
            title: brData.title || brData.url,
            description: brData.description,
            screenshotBase64: brData.screenshotBase64,
            extractedResult: (brData.textContent || '').slice(0, 1500),
            links: Array.isArray(brData.links) ? brData.links.slice(0, 8) : [],
            bugsFound: Array.isArray(brData.consoleErrors) ? brData.consoleErrors : [],
            sourceMode: 'browse',
          },
        });
        return true;
      }

      // -1. AUTONOMOUS GITHUB AGENT IN CHAT
      if (intent === 'github') {
        updateAssistantMsg({
          statusLabel: 'جاري فحص اتصال GitHub وتجهيز وكيل التطوير المستقل...',
        });
        const ghHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) ghHeaders.Authorization = `Bearer ${authToken}`;
        const repoMatch = textToSend.match(/\b([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)\b/);
        const repoCandidate =
          repoMatch && !repoMatch[1].startsWith('http') && !repoMatch[1].includes('.')
            ? repoMatch[1]
            : repoMatch?.[1];

        let ghStatus: { connected?: boolean; repos?: Array<{ fullName: string; defaultBranch?: string }> } | null =
          null;
        try {
          const stRes = await fetch('/api/agent/github/auth-status', {
            credentials: 'include',
            headers: ghHeaders,
            signal: controller.signal,
          });
          if (stRes.ok) ghStatus = await stRes.json();
        } catch {
          ghStatus = null;
        }

        const matchedRepoObj = ghStatus?.repos?.find(
          (r) =>
            repoCandidate &&
            r.fullName.toLowerCase() === repoCandidate.toLowerCase()
        );
        const resolvedRepo = matchedRepoObj?.fullName || repoCandidate;

        if (ghStatus?.connected && resolvedRepo) {
          updateAssistantMsg({
            statusLabel: `جاري تشغيل مهندس GitHub المستقل على المستودع ${resolvedRepo}...`,
          });
          const runRes = await fetch('/api/agent/runs', {
            method: 'POST',
            credentials: 'include',
            headers: ghHeaders,
            signal: controller.signal,
            body: JSON.stringify({
              repoFullName: resolvedRepo,
              baseBranch: matchedRepoObj?.defaultBranch || 'main',
              permissionTier: 'branch_and_pr',
              mode: 'directed',
              taskPrompt: textToSend,
              autoApprovePr: true,
            }),
          });
          const runData = await runRes.json();
          if (runRes.ok && runData.runId) {
            let latestRun: { status?: string; prUrl?: string; summary?: string; branchName?: string } =
              {};
            for (let i = 0; i < 10; i += 1) {
              await new Promise((r) => setTimeout(r, 1500));
              if (controller.signal.aborted) break;
              const detRes = await fetch(
                `/api/agent/runs/${encodeURIComponent(runData.runId)}`,
                { credentials: 'include', headers: ghHeaders, signal: controller.signal }
              );
              if (detRes.ok) {
                const det = await detRes.json();
                latestRun = det.run || {};
                if (
                  latestRun.status &&
                  !['queued', 'planning', 'coding', 'testing', 'running'].includes(
                    latestRun.status
                  )
                ) {
                  break;
                }
              }
            }
            updateAssistantMsg({
              statusLabel: undefined,
              text:
                latestRun.summary ||
                `تم إطلاق مهندس GitHub المستقل على المستودع **${resolvedRepo}** ليعمل على فرع مستقل ويفتح Pull Request تلقائياً.`,
              githubAgentMeta: {
                repoFullName: resolvedRepo,
                runId: runData.runId,
                prUrl: latestRun.prUrl,
                taskSeed: textToSend,
                statusLabel: latestRun.status || 'قيد التنفيذ على الخادم',
              },
            });
            return true;
          }
        }

        updateAssistantMsg({
          statusLabel: undefined,
          text: ghStatus?.connected
            ? 'اختر المستودع من لوحة **مهندس GitHub المستقل** لتبدأ التنفيذ الآلي الكامل وإنشاء Pull Request.'
            : 'للعمل التلقائي على مستودعات GitHub بنظام Pull Request، افتح لوحة **مهندس GitHub المستقل** واربط حسابك (OAuth أو Token) وستبدأ المهمة فوراً.',
          githubAgentMeta: {
            repoFullName: resolvedRepo,
            taskSeed: textToSend,
            statusLabel: ghStatus?.connected ? 'جاهز لاختيار المستودع' : 'يتطلب ربط GitHub',
          },
        });
        return true;
      }

      // 0. FULL AI APP BUILDER PIPELINE (Multi-file + Live Streaming Progress + Live Preview)
      if (intent === 'app') {
        let previousApp: BuiltAppProject | null = null;
        for (let i = conversation.messages.length - 1; i >= 0; i--) {
          const built = conversation.messages[i].generatedMedia?.builtApp;
          if (built?.entryHtml) {
            previousApp = built;
            break;
          }
        }

        const isModifyingExisting =
          Boolean(previousApp) &&
          /(عدل|عدّل|طور|طوّر|أضف|اضف|حسّن|حسن|غيّر|غير|في التطبيق|للتطبيق|نفس التطبيق|modify|update|add\s+to)/i.test(
            textToSend
          );

        updateAssistantMsg({
          statusLabel: isModifyingExisting
            ? 'يقوم صاصا بتحديث وتطوير التطبيق...'
            : 'جاري تخطيط وبناء التطبيق...',
        });

        const appHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (authToken) appHeaders.Authorization = `Bearer ${authToken}`;

        const appRes = await fetch('/api/apps/build?stream=1', {
          method: 'POST',
          headers: appHeaders,
          signal: controller.signal,
          body: JSON.stringify({
            prompt: refinedPrompt,
            previousApp: isModifyingExisting ? previousApp : null,
            attachments: imageAttachments.map((a) => ({
              mimeType: a.mimeType,
              data: a.data,
            })),
          }),
        });
        if (!appRes.ok || !appRes.body) {
          throw new Error('تعذر بناء التطبيق حالياً.');
        }

        const appReader = appRes.body.getReader();
        const appDecoder = new TextDecoder();
        let appBuf = '';
        let appProject: BuiltAppProject | null = null;

        while (true) {
          const { done, value } = await appReader.read();
          if (done) break;
          appBuf += appDecoder.decode(value, { stream: true });
          const frames = appBuf.split('\n\n');
          appBuf = frames.pop() || '';
          for (const frame of frames) {
            const dl = frame.split('\n').find((l) => l.startsWith('data: '));
            if (!dl) continue;
            try {
              const ev = JSON.parse(dl.slice(6));
              if (ev.type === 'stage' && ev.label) {
                updateAssistantMsg({ statusLabel: ev.label });
              } else if (ev.type === 'error') {
                throw new Error(ev.message || 'تعذر بناء التطبيق.');
              } else if (ev.type === 'done' && ev.appProject) {
                appProject = ev.appProject as BuiltAppProject;
              }
            } catch (parseErr) {
              if (!(parseErr instanceof SyntaxError)) {
                throw parseErr;
              }
            }
          }
        }

        if (!appProject) throw new Error('تعذر استلام ملفات التطبيق.');
        const creationId = crypto.randomUUID();

        await onSaveCreation({
          id: creationId,
          userId: activeUser?.id,
          type: 'app',
          title: appProject.appName || textToSend.slice(0, 48),
          prompt: textToSend,
          code: appProject.entryHtml,
          language: 'html',
          files: appProject.files,
          createdAt: Date.now(),
        });

        setWorkbenchApp(appProject);
        setPreviewHtml(appProject.entryHtml);
        setWorkbenchTab('preview');
        setSelectedFileIdx(0);
        setPreviewKey((k) => k + 1);

        const appSummaryText = `تم بناء التطبيق بنجاح: **${appProject.appName || 'تطبيق صاصا'}**\n\n${appProject.summary || ''}`;
        const appFollowups = await fetchFollowUpSuggestions(
          textToSend,
          appSummaryText,
          effectiveWorkMode
        );
        updateAssistantMsg({
          statusLabel: undefined,
          text: appSummaryText,
          followUpSuggestions: appFollowups,
          generatedMedia: {
            creationId,
            type: 'app',
            title: appProject.appName || 'تطبيق صاصا',
            mimeType: 'text/html',
            suggestions: appProject.suggestions,
            builtApp: appProject,
          },
        });
        return true;
      }

      // 1. IMAGE GENERATION (100% Free SVG -> PNG)
      if (intent === 'image') {
        updateAssistantMsg({ statusLabel: 'جاري رسم الصورة وتجهيزها...' });
        const imgRes = await fetch('/api/images/svg-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: refinedPrompt,
            aspectRatio,
            referenceImage: imageAttachments[0]
              ? {
                  data: imageAttachments[0].data,
                  mimeType: imageAttachments[0].mimeType,
                }
              : null,
          }),
        });
        const imgData = await imgRes.json();
        if (!imgRes.ok) throw new Error(imgData.error || 'تعذر رسم الصورة.');

        const dims =
          aspectRatio === '16:9'
            ? { w: 1280, h: 720 }
            : aspectRatio === '9:16'
              ? { w: 720, h: 1280 }
              : { w: 1024, h: 1024 };

        let pngDataUrl = imgData.dataUrl;
        try {
          pngDataUrl = await svgDataUrlToPngDataUrl(imgData.dataUrl, dims.w, dims.h);
        } catch {
          // keep SVG fallback
        }

        const creationId = crypto.randomUUID();
        await onSaveCreation({
          id: creationId,
          type: 'image',
          title: textToSend.slice(0, 48),
          prompt: textToSend,
          dataUrl: pngDataUrl,
          aspectRatio,
          resolution: 'مجاني PNG/SVG',
          createdAt: Date.now(),
        });

        const imgFollowups = await fetchFollowUpSuggestions(
          textToSend,
          `تم إنشاء صورة (${aspectRatio}) للوصف: ${textToSend}`,
          effectiveWorkMode
        );
        updateAssistantMsg({
          statusLabel: undefined,
          text: 'تم إنشاء الصورة وفق طلبك:',
          followUpSuggestions: imgFollowups,
          generatedMedia: {
            creationId,
            type: 'image',
            title: textToSend.slice(0, 48),
            mimeType: 'image/png',
            aspectRatio,
            svgDataUrl: imgData.dataUrl,
            inlineDataUrl: pngDataUrl,
          },
        });
        return true;
      }

      // 2. VIDEO GENERATION (100% Free Scene + AI Voiceover + Stereo Music + WebM Muxer, any duration 2-180s)
      if (intent === 'video') {
        updateAssistantMsg({
          statusLabel: `جاري تصميم الفيديو والصوت (${durationSec} ثانية)...`,
        });
        const sceneRes = await fetch('/api/videos/scene-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: refinedPrompt,
            durationSeconds: durationSec,
          }),
        });
        const sceneData = await sceneRes.json();
        if (!sceneRes.ok) throw new Error(sceneData.error || 'تعذر تصميم الفيديو.');

        // Run Arabic AI voiceover narration + multi-shot visual keyframes concurrently
        const videoRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
        const recentImageUrls: string[] = imageAttachments.map((a) => a.previewUrl);
        const wantsPreviousImage =
          recentImageUrls.length === 0 &&
          /(حرك|تحريك|انيميشن|الصورة السابقة|نفس الصورة|هذه الصورة)/i.test(textToSend);

        if (wantsPreviousImage) {
          for (let i = conversation.messages.length - 1; i >= 0; i--) {
            const m = conversation.messages[i];
            if (m.generatedMedia?.type === 'image') {
              const url = resolveMediaUrl(m);
              if (url) {
                recentImageUrls.push(url);
                break;
              }
            }
            if (m.attachments && m.attachments.length > 0) {
              const firstImg = m.attachments.find((a) => a.mimeType.startsWith('image/'));
              if (firstImg?.previewUrl) {
                recentImageUrls.push(firstImg.previewUrl);
                break;
              }
            }
          }
        }

        const narrationText: string =
          (sceneData.scene?.narrationScript || '').trim() ||
          (Array.isArray(sceneData.scene?.captions)
            ? sceneData.scene.captions.slice(0, 3).join('. ')
            : '');

        const shotPrompts: string[] = Array.isArray(sceneData.scene?.shotPrompts)
          ? sceneData.scene.shotPrompts.filter(
              (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0
            )
          : [];

        const needKeyframes = recentImageUrls.length === 0 && shotPrompts.length > 0;
        if (narrationText || needKeyframes) {
          updateAssistantMsg({
            statusLabel: `جاري رسم المشاهد السينمائية وتسجيل الصوت (${durationSec} ثانية)...`,
          });
        }

        const ttsPromise = narrationText
          ? fetch('/api/audio/tts', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                text: narrationText.slice(0, 1200),
                voiceName: 'Kore',
                style: 'Clear, engaging Arabic documentary narrator voice',
              }),
            }).then(async (r) => (r.ok ? r.json() : null))
          : Promise.resolve(null);

        const keyframesPromise = needKeyframes
          ? fetch('/api/videos/keyframes-free', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                shotPrompts,
                aspectRatio: videoRatio,
                palette: {
                  bgTop: sceneData.scene?.bgTop,
                  bgBottom: sceneData.scene?.bgBottom,
                  accentColor: sceneData.scene?.accentColor,
                  secondaryColor: sceneData.scene?.secondaryColor,
                },
              }),
            }).then(async (r) => (r.ok ? r.json() : null))
          : Promise.resolve(null);

        const [ttsSettled, kfSettled] = await Promise.allSettled([
          ttsPromise,
          keyframesPromise,
        ]);

        if (ttsSettled.status === 'rejected' && (ttsSettled.reason as Error)?.name === 'AbortError') {
          throw ttsSettled.reason;
        }
        if (kfSettled.status === 'rejected' && (kfSettled.reason as Error)?.name === 'AbortError') {
          throw kfSettled.reason;
        }

        let narrationAudioDataUrl: string | undefined;
        if (ttsSettled.status === 'fulfilled' && ttsSettled.value?.audioDataUrl) {
          narrationAudioDataUrl = ttsSettled.value.audioDataUrl;
        }

        if (
          kfSettled.status === 'fulfilled' &&
          Array.isArray(kfSettled.value?.dataUrls) &&
          kfSettled.value.dataUrls.length > 0
        ) {
          recentImageUrls.push(...kfSettled.value.dataUrls);
        }

        let lastReportedPct = -10;
        updateAssistantMsg({
          statusLabel: `جاري إنتاج الفيديو بالصوت (${durationSec} ثانية)... 0%`,
        });
        const webmDataUrl = await renderSceneToWebmVideo(
          sceneData.scene,
          recentImageUrls,
          videoRatio,
          durationSec,
          (pct) => {
            if (pct - lastReportedPct >= 10 || pct === 100) {
              lastReportedPct = pct;
              updateAssistantMsg({
                statusLabel: `جاري إنتاج الفيديو بالصوت (${durationSec} ثانية)... ${pct}%`,
              });
            }
          },
          narrationAudioDataUrl
        );

        const suggestions: string[] = Array.isArray(sceneData.scene?.suggestions)
          ? sceneData.scene.suggestions
              .filter(
                (s: unknown): s is string =>
                  typeof s === 'string' && s.trim().length > 0
              )
              .slice(0, 3)
          : [];

        const creationId = crypto.randomUUID();
        await onSaveCreation({
          id: creationId,
          type: 'video',
          title: sceneData.scene?.title || textToSend.slice(0, 48),
          prompt: textToSend,
          dataUrl: webmDataUrl,
          mimeType: 'video/webm',
          aspectRatio: videoRatio,
          duration: `${durationSec}s`,
          resolution: '720p WebM + صوت',
          createdAt: Date.now(),
        });

        const vidTitle = sceneData.scene?.title || 'فيديو صاصا';
        const vidFollowups = await fetchFollowUpSuggestions(
          textToSend,
          `تم إنتاج فيديو بالصوت مدته ${durationSec} ثانية بعنوان: ${vidTitle}`,
          effectiveWorkMode
        );
        updateAssistantMsg({
          statusLabel: undefined,
          text: `تم إنتاج الفيديو بالصوت والموسيقى (**${durationSec} ثانية**): **${vidTitle}**`,
          followUpSuggestions: vidFollowups,
          generatedMedia: {
            creationId,
            type: 'video',
            title: sceneData.scene?.title || textToSend.slice(0, 48),
            mimeType: 'video/webm',
            aspectRatio: videoRatio,
            durationSeconds: durationSec,
            hasAudio: true,
            suggestions,
            inlineDataUrl: webmDataUrl,
          },
        });
        return true;
      }

      // 3. MUSIC GENERATION (100% Free Compose + WAV Synth)
      if (intent === 'music') {
        updateAssistantMsg({ statusLabel: 'جاري تأليف المقطوعة الموسيقية...' });
        const musicRes = await fetch('/api/music/compose-free', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ prompt: refinedPrompt }),
        });
        const musicData = await musicRes.json();
        if (!musicRes.ok) throw new Error(musicData.error || 'تعذر تأليف الموسيقى.');

        const wavDataUrl = await synthesizeCompositionToWav(musicData.composition);
        const lyrics = musicData.composition?.lyrics || '';

        const creationId = crypto.randomUUID();
        await onSaveCreation({
          id: creationId,
          type: 'audio',
          title: 'مقطوعة موسيقية',
          prompt: textToSend.slice(0, 80),
          dataUrl: wavDataUrl,
          mimeType: 'audio/wav',
          lyrics: lyrics || undefined,
          createdAt: Date.now(),
        });

        const musicFollowups = await fetchFollowUpSuggestions(
          textToSend,
          `تم تأليف مقطوعة موسيقية (${lyrics || textToSend})`,
          effectiveWorkMode
        );
        updateAssistantMsg({
          statusLabel: undefined,
          text: 'تم تأليف المقطوعة الموسيقية لك:',
          followUpSuggestions: musicFollowups,
          generatedMedia: {
            creationId,
            type: 'audio',
            title: 'مقطوعة موسيقية',
            mimeType: 'audio/wav',
            lyrics: lyrics || undefined,
            inlineDataUrl: wavDataUrl,
          },
        });
        return true;
      }

      // 4. TEXT TO SPEECH (100% Free TTS)
      if (intent === 'tts') {
        updateAssistantMsg({ statusLabel: 'جاري تحويل النص إلى صوت...' });
        const ttsRes = await fetch('/api/audio/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: (route.ttsText || textToSend).slice(0, 1500),
            voiceName: 'Kore',
            style: 'Clear, natural Arabic and English voice',
          }),
        });
        const ttsData = await ttsRes.json();
        if (!ttsRes.ok) throw new Error(ttsData.error || 'تعذر توليد الصوت.');

        const creationId = crypto.randomUUID();
        await onSaveCreation({
          id: creationId,
          type: 'audio',
          title: 'ملف صوتي',
          prompt: textToSend.slice(0, 80),
          dataUrl: ttsData.audioDataUrl,
          mimeType: 'audio/wav',
          createdAt: Date.now(),
        });

        const ttsFollowups = await fetchFollowUpSuggestions(
          textToSend,
          `تم تحويل النص إلى تعليق صوتي بنجاح`,
          effectiveWorkMode
        );
        updateAssistantMsg({
          statusLabel: undefined,
          text: 'تم تجهيز المقطع الصوتي:',
          followUpSuggestions: ttsFollowups,
          generatedMedia: {
            creationId,
            type: 'audio',
            title: 'ملف صوتي',
            mimeType: 'audio/wav',
            inlineDataUrl: ttsData.audioDataUrl,
          },
        });
        return true;
      }

      // 5. SMART ADAPTIVE CHAT, DEEP REASONING, CODING & FILE ANALYSIS
      const autoEnableUrl = /https?:\/\/\S+/i.test(textToSend.slice(0, 4000));
      const useSearch = effectiveSearch || Boolean(route.useWebSearch);
      updateAssistantMsg({
        statusLabel:
          effectiveWorkMode === 'plan'
            ? 'جاري التفكير العميق وتحليل المعمارية والخطة...'
            : useSearch
              ? 'جاري البحث على الويب والكتابة...'
              : 'جاري التفكير والكتابة...',
      });

      const chatHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authToken) chatHeaders.Authorization = `Bearer ${authToken}`;

      const streamPayload = JSON.stringify({
        mode: effectiveWorkMode === 'plan' ? 'code' : 'qa',
        chatWorkMode: effectiveWorkMode,
        model: effectiveWorkMode === 'plan' ? 'gemini-4-hydrogen' : 'gemini-3.5-flash-lite',
        persona: effectiveWorkMode === 'plan' ? 'architect' : 'general',
        useSearch,
        useUrlContext: autoEnableUrl,
        thinkingLevel: effectiveWorkMode === 'plan' ? 'high' : 'low',
        daysAway,
        enterpriseBotId: activeEnterpriseBotId || undefined,
        messages: nextMessages.map((m) => {
          const textFiles = (m.attachments || [])
            .filter((a) => Boolean(a.textContent))
            .map((a) => `\n\n[محتوى الملف المرفق: ${a.name}]\n\`\`\`\n${a.textContent}\n\`\`\``)
            .join('');
          return {
            role: m.role,
            text: `${m.text}${textFiles}`,
            attachments: m.attachments
              ?.filter((a) => Boolean(a.data && a.mimeType))
              .map((a) => ({
                mimeType: a.mimeType,
                data: a.data,
              })),
          };
        }),
      });

      let accumulatedText = '';
      let accumulatedThoughts = '';
      let collectedSources: GroundingSource[] | undefined;
      let receivedFollowUps = false;
      let streamHadError = false;
      let finalErrorMessage = '';

      const maxAttempts = 3;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        accumulatedText = '';
        accumulatedThoughts = '';
        streamHadError = false;
        finalErrorMessage = '';

        let response: Response;
        try {
          response = await fetch('/api/chat/stream', {
            method: 'POST',
            credentials: 'include',
            headers: chatHeaders,
            signal: controller.signal,
            body: streamPayload,
          });
        } catch (networkErr) {
          if (attempt < maxAttempts - 1) {
            updateAssistantMsg({ statusLabel: 'مشكلة مؤقتة في الاتصال بسبب ضغط الزيارات... جارٍ إعادة المحاولة.' });
            await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
            continue;
          }
          throw networkErr;
        }

        if (!response.ok || !response.body) {
          if ((response.status === 503 || response.status === 429 || response.status === 504) && attempt < maxAttempts - 1) {
            const retryAfter = Number(response.headers.get('Retry-After') || '0');
            const waitMs = retryAfter > 0 ? retryAfter * 1000 : (1200 * (attempt + 1) + Math.floor(Math.random() * 500));
            updateAssistantMsg({
              statusLabel: 'ضغط زيارات مرتفع حالياً... جارٍ إعادة المحاولة تلقائياً.',
            });
            await new Promise((r) => setTimeout(r, waitMs));
            continue;
          }
          let serverMsg = 'تعذر الاتصال بخادم ساسا حالياً بسبب ضغط الزيارات. جرّب مرة أخرى بعد لحظات.';
          try {
            const errJson = await response.clone().json();
            if (errJson?.error) serverMsg = String(errJson.error);
          } catch {}
          throw new Error(serverMsg);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const chunkLine of lines) {
            const dataLine = chunkLine
              .split('\n')
              .find((line) => line.startsWith('data: '));
            if (!dataLine) continue;

            try {
              const parsed = JSON.parse(dataLine.slice(6));
              if (parsed.type === 'thought' && parsed.text) {
                accumulatedThoughts += parsed.text;
                updateAssistantMsg({
                  thoughts: accumulatedThoughts,
                  statusLabel: accumulatedText ? undefined : 'صاصا يفكر بعمق لتحليل طلبك...',
                });
              } else if (parsed.type === 'delta' && parsed.text) {
                accumulatedText += parsed.text;
                updateAssistantMsg({
                  text: accumulatedText,
                  statusLabel: undefined,
                });
              } else if (parsed.type === 'grounding' && Array.isArray(parsed.sources)) {
                collectedSources = parsed.sources;
                updateAssistantMsg({ sources: collectedSources });
              } else if (parsed.type === 'followups' && Array.isArray(parsed.items)) {
                receivedFollowUps = true;
                updateAssistantMsg({ followUpSuggestions: parsed.items });
              } else if (parsed.type === 'stss' && parsed.status) {
                updateAssistantMsg({
                  statusLabel:
                    parsed.status === 'blocked'
                      ? 'تم حجب نمط مشبوه بواسطة درع STSS'
                      : parsed.status === 'retrying'
                        ? parsed.message || 'جاري التحويل تلقائياً لنموذج بديل مستقر...'
                        : 'جاري التحقق الأمني STSS وتوليد الإجابة...',
                });
              } else if (parsed.type === 'stss_verify' && parsed.findings > 0) {
                updateAssistantMsg({
                  statusLabel: `تم فحص الاستجابة (${parsed.findings} ملاحظة أمان)`,
                });
              } else if (parsed.type === 'error') {
                streamHadError = true;
                finalErrorMessage = parsed.message || 'حدث خطأ أثناء المعالجة.';
              }
            } catch {
              // ignore malformed JSON chunk
            }
          }
        }

        if (streamHadError && !accumulatedText.trim() && attempt === 0) {
          updateAssistantMsg({
            statusLabel: 'جاري إعادة المحاولة تلقائياً عبر نموذج احتياطي...',
          });
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        break;
      }

      if (streamHadError && !accumulatedText.trim()) {
        updateAssistantMsg({
          text: finalErrorMessage || 'حدث خطأ أثناء المعالجة.',
          statusLabel: undefined,
          error: true,
        });
      } else if (!receivedFollowUps && accumulatedText.trim() && !streamHadError) {
        const extraFollowUps = await fetchFollowUpSuggestions(
          textToSend,
          accumulatedText,
          effectiveWorkMode
        );
        if (extraFollowUps.length > 0) {
          updateAssistantMsg({ followUpSuggestions: extraFollowUps });
        }
      }
      return !(streamHadError && !accumulatedText.trim());
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        updateAssistantMsg({ statusLabel: undefined });
      } else {
        const errMsg =
          err instanceof Error ? err.message : 'تعذر تنفيذ الطلب. يرجى المحاولة مرة أخرى.';
        updateAssistantMsg({
          text: errMsg,
          statusLabel: undefined,
          error: true,
        });
      }
      return false;
    } finally {
      abortControllerRef.current = null;
      setIsBusy(false);
    }
  };

  latestHandleSendRef.current = handleSend;

  useEffect(() => {
    if (!queueHydrated || isBusy || queuePaused) return;
    const nextItem = messageQueue.find((q) => q.status !== 'processing');
    if (!nextItem || dispatchingQueueIdRef.current === nextItem.id) return;

    dispatchingQueueIdRef.current = nextItem.id;
    // Keep the item persisted on device with status='processing'; NEVER delete until finished!
    setMessageQueue((prev) =>
      prev.map((q) =>
        q.id === nextItem.id
          ? { ...q, status: 'processing', lastError: undefined }
          : q
      )
    );

    Promise.resolve(
      latestHandleSendRef.current?.(
        nextItem.text,
        nextItem.workMode,
        nextItem.attachments,
        nextItem.forceWebSearch
      )
    )
      .then((succeeded) => {
        if (succeeded) {
          setMessageQueue((prev) => prev.filter((q) => q.id !== nextItem.id));
        } else {
          setMessageQueue((prev) =>
            prev.map((q) =>
              q.id === nextItem.id
                ? {
                    ...q,
                    status: 'pending',
                    attempts: (q.attempts || 0) + 1,
                    lastError: 'توقف التنفيذ قبل الاكتمال — الرسالة ما زالت محفوظة على جهازك',
                  }
                : q
            )
          );
          setQueuePaused(true);
        }
      })
      .finally(() => {
        if (dispatchingQueueIdRef.current === nextItem.id) {
          dispatchingQueueIdRef.current = null;
        }
      });
  }, [queueHydrated, isBusy, queuePaused, messageQueue]);

  const handleSaveCodeSnippet = async (code: string, language: string) => {
    const firstLine = code.split('\n').find((l) => l.trim().length > 0) || language;
    await onSaveCreation({
      id: crypto.randomUUID(),
      type: 'code',
      title: `كود ${language.toUpperCase()}`,
      prompt: firstLine.slice(0, 80),
      code,
      language,
      createdAt: Date.now(),
    });
    showToast('تم حفظ الكود في المعرض المحفوظ.');
  };

  const composerBox = (
    <GeniusChatComposer
      workMode={workMode}
      onChangeWorkMode={handleChangeWorkMode}
      isEmptyConversation={conversation.messages.length === 0}
      isBusy={isBusy}
      attachments={attachments}
      onPickFiles={handlePickFiles}
      onRemoveAttachment={(id) =>
        setAttachments((prev) => prev.filter((a) => a.id !== id))
      }
      onCaptureScreenshot={handleCaptureScreenshot}
      capturingScreen={capturingScreen}
      forceWebSearch={forceWebSearch}
      onToggleWebSearch={() => setForceWebSearch((s) => !s)}
      onRunExternalBrowse={(targetUrlOrQuery) => {
        const isUrl = /^https?:\/\//i.test(targetUrlOrQuery);
        void handleSend(
          isUrl ? `تصفح هذا الرابط الخارجي واستخرج أهم المعلومات: ${targetUrlOrQuery}` : `تصفح خارجي عن: ${targetUrlOrQuery}`,
          'build'
        );
      }}
      onOpenBrowserWorkspace={(url) =>
        onOpenBrowserSession?.({ url: url || null })
      }
      onOpenLiveVoice={() => setLiveVoiceOpen(true)}
      installedPlugins={installedPlugins}
      activePluginId={activePluginId}
      onChangePluginId={setActivePluginId}
      enterpriseBots={enterpriseBots}
      activeEnterpriseBotId={activeEnterpriseBotId}
      onChangeEnterpriseBot={onChangeEnterpriseBot}
      seedText={composerSeed}
      onConsumeSeedText={() => setComposerSeed(null)}
      queue={messageQueue}
      queuePaused={queuePaused}
      onToggleQueuePaused={() => setQueuePaused((p) => !p)}
      onRemoveQueued={(id) =>
        setMessageQueue((prev) => prev.filter((q) => q.id !== id))
      }
      onPromoteQueued={(id) =>
        setMessageQueue((prev) => {
          const target = prev.find((q) => q.id === id);
          if (!target) return prev;
          const rest = prev.filter((q) => q.id !== id);
          // Keep currently processing item at top if one exists; put promoted item right behind it
          const processingIdx = rest.findIndex((q) => q.status === 'processing');
          if (processingIdx >= 0) {
            return [
              ...rest.slice(0, processingIdx + 1),
              target,
              ...rest.slice(processingIdx + 1),
            ];
          }
          return [target, ...rest];
        })
      }
      onEditQueued={(item) => {
        if (item.status === 'processing') return;
        setMessageQueue((prev) => prev.filter((q) => q.id !== item.id));
        setWorkMode(item.workMode);
        if (item.attachments.length > 0) {
          setAttachments(item.attachments);
        }
        setComposerSeed(item.text);
      }}
      onClearQueue={() =>
        setMessageQueue((prev) => prev.filter((q) => q.status === 'processing'))
      }
      onEnqueue={(finalText) => handleEnqueueMessage(finalText)}
      onEnhanceDraft={handleEnhanceDraft}
      onSend={(finalText) => {
        void handleSend(finalText);
      }}
      onStop={stopWork}
      onShowToast={showToast}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      <div className="flex flex-1 flex-col min-w-0 h-full">
        {toastMessage && (
          <div className="mx-auto mt-3 px-4 py-2 text-xs font-medium rounded-xl bg-slate-900 dark:bg-slate-800 text-white shadow-sm">
            {toastMessage}
          </div>
        )}

        {conversation.messages.length === 0 ? (
          /* ChatGPT-Style Centered Start Screen */
          <div className="flex-1 flex flex-col items-center justify-center px-4 py-8 overflow-y-auto">
            <div className="w-full max-w-3xl space-y-6">
              <div className="text-center space-y-4">
                <BrandLogo size="hero" showWordmark={false} />
                <h2 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white tracking-tight text-balance">
                  أهلاً، كيف يمكنني مساعدتك اليوم؟
                </h2>
              </div>

              {composerBox}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {STARTER_PROMPTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => handleSend(item.prompt)}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151A24] hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Active Chat */
          <>
            <div className="px-4 md:px-8 py-2 border-b border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                {conversation.title}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    exportConversationAsMarkdown(conversation);
                    showToast('تم تحميل المحادثة بصيغة Markdown.');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Markdown</span>
                </button>
                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={async () => {
                    if (isExportingPdf) return;
                    setIsExportingPdf(true);
                    try {
                      await exportConversationAsPdf(conversation);
                      showToast('تم تحميل المحادثة بصيغة PDF.');
                    } catch {
                      showToast('تعذر إنشاء ملف PDF حالياً.');
                    } finally {
                      setIsExportingPdf(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <FileDown className="w-3 h-3" />
                  )}
                  <span>PDF</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
              <div className="max-w-3xl mx-auto space-y-6 pb-4">
                {conversation.messages.map((msg, idx) => {
                  const isLastModel =
                    msg.role === 'model' && idx === conversation.messages.length - 1;
                  const mediaUrl = resolveMediaUrl(msg);

                  return (
                    <div key={msg.id}>
                      {msg.role === 'user' ? (
                        <div className="flex justify-start">
                          <div className="max-w-[85%] rounded-3xl px-4 py-2.5 bg-slate-100 dark:bg-[#222733] text-slate-900 dark:text-slate-100">
                            {msg.attachments && msg.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-2 mb-2">
                                {msg.attachments.map((att) =>
                                  att.mimeType.startsWith('image/') && att.previewUrl ? (
                                    <img
                                      key={att.id}
                                      src={att.previewUrl}
                                      alt={att.name}
                                      className="w-24 h-24 object-cover rounded-xl"
                                    />
                                  ) : (
                                    <span
                                      key={att.id}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-700/60 text-xs"
                                    >
                                      <FileText className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                      <span className="max-w-[160px] truncate">{att.name}</span>
                                    </span>
                                  )
                                )}
                              </div>
                            )}
                            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                              {msg.text.length > 3500 && !expandedLongMsgs[msg.id]
                                ? `${msg.text.slice(0, 2200)}\n\n... (${msg.text.length.toLocaleString('en-US')} حرف — تم طي النص الضخم للحفاظ على سرعة الشاشة)`
                                : msg.text}
                            </p>
                            {msg.text.length > 3500 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedLongMsgs((prev) => ({
                                    ...prev,
                                    [msg.id]: !prev[msg.id],
                                  }))
                                }
                                className="mt-1.5 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                {expandedLongMsgs[msg.id] ? 'طي النص الضخم' : 'عرض النص كاملاً'}
                              </button>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-7 h-7 rounded-full text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                              msg.workMode === 'plan' ? 'bg-violet-600' : 'bg-blue-600'
                            }`}
                          >
                            ص
                          </div>
                          <div className="flex-1 min-w-0 space-y-3">
                            {msg.statusLabel && (
                              <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 py-1">
                                <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                                <span>{msg.statusLabel}</span>
                              </div>
                            )}

                            {msg.thoughts && (
                              <details
                                open={msg.workMode === 'plan'}
                                className={`rounded-xl border px-3 py-2 text-xs text-slate-600 dark:text-slate-300 ${
                                  msg.workMode === 'plan'
                                    ? 'border-violet-500/35 bg-violet-500/5'
                                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131822]'
                                }`}
                              >
                                <summary className="cursor-pointer select-none inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                                  <Brain className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                                  <span>
                                    {msg.workMode === 'plan'
                                      ? 'مسار التفكير والتحليل العميق'
                                      : 'طريقة تفكير صاصا'}
                                  </span>
                                </summary>
                                <p className="mt-2 whitespace-pre-wrap leading-relaxed opacity-90">
                                  {msg.thoughts}
                                </p>
                              </details>
                            )}

                            {msg.error ? (
                              <div className="rounded-xl px-4 py-3 border border-red-500/30 bg-red-500/5 text-sm text-red-700 dark:text-red-300">
                                {msg.text}
                              </div>
                            ) : msg.text ? (
                              <MarkdownRenderer
                                content={msg.text}
                                onPreviewHtml={(html) => {
                                  setWorkbenchApp(null);
                                  setWorkbenchTab('preview');
                                  setPreviewHtml(html);
                                  setPreviewKey((k) => k + 1);
                                }}
                                onSaveCode={handleSaveCodeSnippet}
                                onRunInSandbox={(code, lang) => {
                                  onOpenInSandbox?.({
                                    language: lang,
                                    code,
                                    title: `كود ${lang.toUpperCase()} من المحادثة`,
                                  });
                                }}
                              />
                            ) : null}

                            {/* Built Application Interactive Workbench Card */}
                            {msg.generatedMedia?.type === 'app' && msg.generatedMedia.builtApp && (
                              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141923] p-4 space-y-3.5 max-w-xl">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                      <Layers className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                                        {msg.generatedMedia.builtApp.appName}
                                      </h4>
                                      <p className="text-xs text-slate-500 dark:text-slate-400">
                                        تطبيق ويب تفاعلي متكامل · {msg.generatedMedia.builtApp.files.length} ملفات
                                      </p>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300" dir="ltr">
                                  {msg.generatedMedia.builtApp.files.map((f) => (
                                    <span
                                      key={f.path}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white dark:bg-[#1B2230] border border-slate-200 dark:border-slate-700"
                                    >
                                      <FileCode2 className="w-3 h-3 text-blue-500" />
                                      {f.path}
                                    </span>
                                  ))}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const app = msg.generatedMedia!.builtApp!;
                                      setWorkbenchApp(app);
                                      setPreviewHtml(app.entryHtml);
                                      setWorkbenchTab('preview');
                                      setSelectedFileIdx(0);
                                      setPreviewKey((k) => k + 1);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    <Play className="w-3.5 h-3.5" />
                                    <span>تشغيل التطبيق</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const app = msg.generatedMedia!.builtApp!;
                                      setWorkbenchApp(app);
                                      setPreviewHtml(app.entryHtml);
                                      setWorkbenchTab('files');
                                      setSelectedFileIdx(0);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                                  >
                                    <Code2 className="w-3.5 h-3.5" />
                                    <span>تصفح الملفات</span>
                                  </button>
                                  {onOpenInSandbox && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const app = msg.generatedMedia!.builtApp!;
                                        onOpenInSandbox({
                                          language: 'html',
                                          code: app.entryHtml,
                                          title: app.appName,
                                        });
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      <Terminal className="w-3.5 h-3.5" />
                                      <span>فتح في Sandbox IDE</span>
                                    </button>
                                  )}
                                  {onPushToGithub && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const app = msg.generatedMedia!.builtApp!;
                                        onPushToGithub({
                                          title: app.appName,
                                          summary: app.summary,
                                          files: app.files.map((f) => ({
                                            path: f.path,
                                            content: f.content,
                                          })),
                                        });
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                                    >
                                      <FolderGit2 className="w-3.5 h-3.5" />
                                      <span>دفع لـ GitHub</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const app = msg.generatedMedia!.builtApp!;
                                      const blob = new Blob([app.entryHtml], {
                                        type: 'text/html;charset=utf-8',
                                      });
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download = `${(app.appName || 'sasa-app').replace(/\s+/g, '-').slice(0, 28)}.html`;
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>تنزيل HTML</span>
                                  </button>
                                </div>

                                {msg.generatedMedia.suggestions &&
                                  msg.generatedMedia.suggestions.length > 0 && (
                                    <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                        تطويرات مقترحة للتطبيق:
                                      </p>
                                      <div className="flex flex-wrap gap-1.5">
                                        {msg.generatedMedia.suggestions.map((sugg) => (
                                          <button
                                            key={sugg}
                                            type="button"
                                            onClick={() => handleSend(sugg)}
                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#19202D] hover:border-blue-500/60 hover:text-blue-600 dark:hover:text-blue-400 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                                          >
                                            <Sparkles className="w-3 h-3 text-blue-500 shrink-0" />
                                            <span>{sugg}</span>
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                              </div>
                            )}

                            {/* Inline Generated Image / Video / Audio */}
                            {msg.generatedMedia && mediaUrl && (
                              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141923] p-3 space-y-3 max-w-xl">
                                {msg.generatedMedia.type === 'image' && (
                                  <>
                                    <img
                                      src={mediaUrl}
                                      alt={msg.generatedMedia.title}
                                      referrerPolicy="no-referrer"
                                      className="w-full max-h-[420px] object-contain rounded-xl bg-white dark:bg-[#0B0E14]"
                                    />
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          downloadDataUrl(
                                            mediaUrl,
                                            `sasa-image-${msg.createdAt}.png`
                                          )
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>تنزيل PNG</span>
                                      </button>
                                      {msg.generatedMedia.svgDataUrl && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            downloadDataUrl(
                                              msg.generatedMedia!.svgDataUrl!,
                                              `sasa-image-${msg.createdAt}.svg`
                                            )
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span>SVG</span>
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSend('حول هذه الصورة إلى فيديو متحرك')
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                                      >
                                        <Film className="w-3.5 h-3.5" />
                                        <span>تحويل إلى فيديو</span>
                                      </button>
                                    </div>
                                  </>
                                )}

                                {msg.generatedMedia.type === 'video' && (
                                  <>
                                    <video
                                      src={mediaUrl}
                                      controls
                                      playsInline
                                      preload="metadata"
                                      className="w-full max-h-[420px] rounded-xl bg-black"
                                    />
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          downloadDataUrl(
                                            mediaUrl,
                                            `sasa-video-${msg.createdAt}.webm`
                                          )
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                        <span>تنزيل الفيديو WebM</span>
                                      </button>
                                      <span className="text-xs text-slate-500 dark:text-slate-400">
                                        {msg.generatedMedia.hasAudio ? 'بالصوت والموسيقى · ' : ''}
                                        {msg.generatedMedia.aspectRatio || '16:9'} ·{' '}
                                        {msg.generatedMedia.durationSeconds || 8} ثانية
                                      </span>
                                    </div>
                                    {msg.generatedMedia.suggestions &&
                                      msg.generatedMedia.suggestions.length > 0 && (
                                        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                            اقتراحات صاصا لتطوير الفيديو:
                                          </p>
                                          <div className="flex flex-wrap gap-1.5">
                                            {msg.generatedMedia.suggestions.map((sugg) => (
                                              <button
                                                key={sugg}
                                                type="button"
                                                disabled={isBusy}
                                                onClick={() => handleSend(sugg)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#19202D] hover:border-blue-500/60 hover:text-blue-600 dark:hover:text-blue-400 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                                              >
                                                <Sparkles className="w-3 h-3 text-blue-500 shrink-0" />
                                                <span>{sugg}</span>
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}
                                  </>
                                )}

                                {msg.generatedMedia.type === 'audio' && (
                                  <>
                                    <audio controls src={mediaUrl} className="w-full" />
                                    {msg.generatedMedia.lyrics && (
                                      <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                                        {msg.generatedMedia.lyrics}
                                      </p>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        downloadDataUrl(
                                          mediaUrl,
                                          `sasa-audio-${msg.createdAt}.wav`
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                      <span>تنزيل WAV</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            )}

                            {/* External Web Browsing Tool & Browser Pilot Card */}
                            {msg.browserTaskMeta && (
                              <div className="rounded-2xl border border-cyan-500/35 bg-slate-50 dark:bg-[#121926] p-3.5 space-y-3 max-w-2xl">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Compass className="w-4 h-4 text-cyan-500 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                        {msg.browserTaskMeta.title}
                                      </div>
                                      {msg.browserTaskMeta.url && (
                                        <div
                                          dir="ltr"
                                          className="text-[11px] font-mono text-cyan-600 dark:text-cyan-400 truncate text-left"
                                        >
                                          {msg.browserTaskMeta.url}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {msg.browserTaskMeta.url && (
                                      <a
                                        href={msg.browserTaskMeta.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                                      >
                                        <ExternalLink className="w-3 h-3" />
                                        <span>فتح خارجياً</span>
                                      </a>
                                    )}
                                    {onOpenBrowserSession && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenBrowserSession({
                                            sessionId: msg.browserTaskMeta?.sessionId || null,
                                            url: msg.browserTaskMeta?.url || null,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
                                      >
                                        <Globe className="w-3 h-3" />
                                        <span>فتح في المتصفح الآلي الكامل</span>
                                      </button>
                                    )}
                                  </div>
                                </div>

                                {msg.browserTaskMeta.screenshotBase64 && (
                                  <img
                                    src={`data:image/jpeg;base64,${msg.browserTaskMeta.screenshotBase64}`}
                                    alt={msg.browserTaskMeta.title}
                                    className="w-full max-h-[340px] object-contain rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950"
                                  />
                                )}

                                {msg.browserTaskMeta.links && msg.browserTaskMeta.links.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                      أبرز الروابط المستخرجة من الصفحة:
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                      {msg.browserTaskMeta.links.slice(0, 6).map((lnk) => (
                                        <a
                                          key={lnk.href}
                                          href={lnk.href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#192232] hover:border-cyan-500/60 text-[11px] text-slate-700 dark:text-slate-200 max-w-[230px] truncate"
                                        >
                                          <ExternalLink className="w-3 h-3 text-cyan-500 shrink-0" />
                                          <span className="truncate">{lnk.text}</span>
                                        </a>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {msg.browserTaskMeta.bugsFound && msg.browserTaskMeta.bugsFound.length > 0 && (
                                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-600 dark:text-amber-300 space-y-0.5 font-mono">
                                    <div className="font-sans font-bold">ملاحظات وأخطاء مرصودة في الصفحة:</div>
                                    {msg.browserTaskMeta.bugsFound.slice(0, 4).map((b, bi) => (
                                      <div key={bi} className="truncate">• {b}</div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Autonomous GitHub Agent Card */}
                            {msg.githubAgentMeta && (
                              <div className="rounded-2xl border border-emerald-500/35 bg-slate-50 dark:bg-[#111A24] p-3.5 space-y-2.5 max-w-xl">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <Bot className="w-4 h-4 text-emerald-500 shrink-0" />
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                        {msg.githubAgentMeta.repoFullName
                                          ? `مستودع ${msg.githubAgentMeta.repoFullName}`
                                          : 'مهندس GitHub المستقل'}
                                      </div>
                                      {msg.githubAgentMeta.statusLabel && (
                                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                                          {msg.githubAgentMeta.statusLabel}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {msg.githubAgentMeta.prUrl && (
                                      <a
                                        href={msg.githubAgentMeta.prUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                                      >
                                        <GitPullRequest className="w-3.5 h-3.5" />
                                        <span>عرض Pull Request</span>
                                      </a>
                                    )}
                                    {onOpenGithubAgent && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenGithubAgent(msg.githubAgentMeta!.taskSeed)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold cursor-pointer"
                                      >
                                        <FolderGit2 className="w-3.5 h-3.5" />
                                        <span>فتح مهندس GitHub المستقل</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}

                            {msg.sources && msg.sources.length > 0 && (
                              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                                <span className="text-slate-500">المصادر:</span>
                                {msg.sources.map((src, sIdx) => (
                                  <React.Fragment key={src.uri}>
                                    <a
                                      href={src.uri}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline max-w-[240px] truncate"
                                    >
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{src.title}</span>
                                    </a>
                                    {sIdx < msg.sources!.length - 1 && (
                                      <span className="text-slate-400" aria-hidden="true">
                                        ·
                                      </span>
                                    )}
                                  </React.Fragment>
                                ))}
                              </div>
                            )}

                            {msg.text &&
                              !msg.error &&
                              !(isBusy && isLastModel) && (
                                <div className="space-y-2.5">
                                  {msg.workMode === 'plan' && !msg.generatedMedia && (
                                    <div className="rounded-2xl border border-violet-500/30 bg-violet-500/5 p-3 flex flex-wrap items-center justify-between gap-2">
                                      <div className="text-xs text-slate-700 dark:text-slate-200">
                                        <span className="font-bold text-violet-600 dark:text-violet-400">
                                          خطة جاهزة للتنفيذ:
                                        </span>{' '}
                                        يمكنك اعتماد هذه الخطة لينتقل صاصا إلى وضع البناء وينفذها بالكامل فوراً.
                                      </div>
                                      <div className="flex flex-wrap items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleSend(
                                              `نفّذ الخطة المعتمدة التالية وبنِ الحل الكامل بأعلى جودة بدون اختصار:\n\n${msg.text.slice(0, 8000)}`,
                                              'build'
                                            )
                                          }
                                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
                                        >
                                          <Hammer className="w-3.5 h-3.5" />
                                          <span>اعتمد الخطة وابدأ البناء</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setComposerSeed(
                                              'راجع الخطة السابقة وعمّق التحليل في الحالات الحدية والمخاطر واقترح تحسيناً أقوى.'
                                            )
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-violet-500/35 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 text-xs font-semibold cursor-pointer"
                                        >
                                          <Brain className="w-3.5 h-3.5" />
                                          <span>تعميق الخطة</span>
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {msg.followUpSuggestions &&
                                    msg.followUpSuggestions.length > 0 && (
                                      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131822] p-3 space-y-2">
                                        <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                          <Sparkles className="w-3.5 h-3.5 text-blue-500" />
                                          <span>
                                            اقتراحات ذكية للتطوير والتحسين والإصلاح بناءً على مهمتك:
                                          </span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                          {msg.followUpSuggestions.map((sugg) => {
                                            const Icon =
                                              sugg.kind === 'fix'
                                                ? Wrench
                                                : sugg.kind === 'improve'
                                                  ? Zap
                                                  : sugg.kind === 'deepen'
                                                    ? Brain
                                                    : Rocket;
                                            const kindLabel =
                                              sugg.kind === 'fix'
                                                ? 'إصلاح وتدقيق'
                                                : sugg.kind === 'improve'
                                                  ? 'تحسين الجودة'
                                                  : sugg.kind === 'deepen'
                                                    ? 'تعميق إضافي'
                                                    : 'تطوير ميزة';
                                            const accentText =
                                              sugg.kind === 'fix'
                                                ? 'text-amber-500'
                                                : sugg.kind === 'improve'
                                                  ? 'text-emerald-500'
                                                  : sugg.kind === 'deepen'
                                                    ? 'text-violet-500'
                                                    : 'text-blue-500';

                                            return (
                                              <div
                                                key={sugg.id}
                                                className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#19202D] p-2.5 flex flex-col justify-between gap-2 hover:border-blue-500/50 transition-colors"
                                              >
                                                <div className="space-y-1">
                                                  <div
                                                    className={`inline-flex items-center gap-1 text-[10px] font-bold ${accentText}`}
                                                  >
                                                    <Icon className="w-3 h-3" />
                                                    <span>{kindLabel}</span>
                                                  </div>
                                                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 leading-snug">
                                                    {sugg.title}
                                                  </div>
                                                </div>
                                                <div className="flex items-center justify-between gap-1.5 pt-1">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      handleSend(
                                                        sugg.prompt,
                                                        sugg.recommendedMode || workMode
                                                      )
                                                    }
                                                    className="flex-1 px-2.5 py-1 rounded-lg bg-blue-600/10 hover:bg-blue-600 hover:text-white text-blue-600 dark:text-blue-400 text-[11px] font-bold transition-colors cursor-pointer text-center"
                                                  >
                                                    {isBusy ? 'أضف للطابور' : 'تنفيذ الآن'}
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => setComposerSeed(sugg.prompt)}
                                                    title="تعديل في المحرر قبل الإرسال"
                                                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                                                  >
                                                    <PenLine className="w-3 h-3" />
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}

                                  {!msg.generatedMedia && (
                                    <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyMessage(msg.id, msg.text)}
                                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                                      >
                                        {copiedMsgId === msg.id ? (
                                          <>
                                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                                            <span>تم النسخ</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>نسخ</span>
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSpeakMessage(msg.id, msg.text)}
                                        className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                                      >
                                        <Volume2 className="w-3.5 h-3.5" />
                                        <span>
                                          {speakingMsgId === msg.id ? 'إيقاف' : 'استماع'}
                                        </span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={scrollEndRef} />
              </div>
            </div>

            <div className="px-4 md:px-8 pb-4 pt-2">{composerBox}</div>
          </>
        )}
      </div>

      {/* Live App Workbench & Multi-File Explorer Drawer */}
      {previewHtml !== null && (
        <div className="w-full md:w-[48%] lg:w-[46%] border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141D] flex flex-col shrink-0 h-full">
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-0">
              <Code2 className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="truncate">
                {workbenchApp?.appName || 'المعاينة الحية'}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {workbenchApp && workbenchApp.files.length > 0 && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 ml-1.5">
                  <button
                    type="button"
                    onClick={() => setWorkbenchTab('preview')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      workbenchTab === 'preview'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    المعاينة
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchTab('files')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                      workbenchTab === 'files'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    الملفات ({workbenchApp.files.length})
                  </button>
                </div>
              )}

              {workbenchTab === 'preview' && (
                <>
                  <button
                    type="button"
                    onClick={() => setWorkbenchViewport('desktop')}
                    className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                      workbenchViewport === 'desktop'
                        ? 'bg-slate-200 dark:bg-slate-800 text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="عرض سطح المكتب"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchViewport('tablet')}
                    className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                      workbenchViewport === 'tablet'
                        ? 'bg-slate-200 dark:bg-slate-800 text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="عرض تابلت"
                  >
                    <Tablet className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchViewport('mobile')}
                    className={`p-1.5 rounded-lg cursor-pointer hidden sm:inline-flex ${
                      workbenchViewport === 'mobile'
                        ? 'bg-slate-200 dark:bg-slate-800 text-blue-600 dark:text-blue-400'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                    }`}
                    title="عرض جوال"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewKey((k) => k + 1)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="إعادة تشغيل"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setPreviewHtml(null);
                  setWorkbenchApp(null);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {workbenchTab === 'files' && workbenchApp && workbenchApp.files.length > 0 ? (
            <div className="flex-1 flex flex-col min-h-0 bg-slate-950 text-slate-100">
              <div className="flex items-center gap-1 px-3 py-2 bg-slate-900 border-b border-slate-800 overflow-x-auto" dir="ltr">
                {workbenchApp.files.map((file, idx) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedFileIdx(idx)}
                    className={`px-3 py-1 rounded-md text-xs font-mono whitespace-nowrap cursor-pointer ${
                      idx === selectedFileIdx
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    {file.path}
                  </button>
                ))}
              </div>
              {workbenchApp.files[selectedFileIdx] && (
                <>
                  <div className="flex items-center justify-between px-4 py-1.5 bg-slate-900/60 border-b border-slate-800 text-[11px] text-slate-400">
                    <span className="font-mono">{workbenchApp.files[selectedFileIdx].path}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(
                          workbenchApp.files[selectedFileIdx].content
                        );
                        setCopiedFileOk(true);
                        setTimeout(() => setCopiedFileOk(false), 1600);
                      }}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedFileOk ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ الملف</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre dir="ltr" className="flex-1 overflow-auto p-4 text-[12.5px] leading-6 font-mono text-slate-100 m-0">
                    <code>{workbenchApp.files[selectedFileIdx].content}</code>
                  </pre>
                </>
              )}
            </div>
          ) : (
            <div className="flex-1 bg-slate-100 dark:bg-[#0B0E14] flex justify-center overflow-auto">
              <iframe
                key={previewKey}
                title="معاينة التطبيق الحية"
                srcDoc={previewHtml}
                sandbox="allow-scripts allow-forms allow-modals"
                className={`h-full border-0 bg-white transition-all duration-200 ${
                  workbenchViewport === 'mobile'
                    ? 'w-[390px] max-w-full shadow-xl'
                    : workbenchViewport === 'tablet'
                      ? 'w-[768px] max-w-full shadow-xl'
                      : 'w-full'
                }`}
              />
            </div>
          )}

          <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>بيئة تشغيل ومعاينة معزولة</span>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([previewHtml], { type: 'text/html;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `${(workbenchApp?.appName || 'sasa-app').replace(/\s+/g, '-').slice(0, 28)}.html`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>تنزيل HTML</span>
            </button>
          </div>
        </div>
      )}

      <LiveVoiceModal
        open={liveVoiceOpen}
        onClose={(voiceTurns) => {
          setLiveVoiceOpen(false);
          if (voiceTurns && voiceTurns.length > 0) {
            const formatted = voiceTurns
              .map((t) => `**${t.role === 'user' ? 'أنت' : 'صاصا'}:** ${t.text}`)
              .join('\n\n');
            const summaryMsg: ChatMessage = {
              id: crypto.randomUUID(),
              role: 'model',
              text: `### ملخص المحادثة الصوتية المباشرة\n\n${formatted}`,
              createdAt: Date.now(),
            };
            onUpdateConversation({
              ...conversation,
              title:
                conversation.messages.length === 0
                  ? 'محادثة صوتية مباشرة'
                  : conversation.title,
              messages: [...conversation.messages, summaryMsg],
              updatedAt: Date.now(),
            });
          }
        }}
      />
    </div>
  );
};
