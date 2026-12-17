import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpToLine,
  Brain,
  Building2,
  Camera,
  Compass,
  Eraser,
  ExternalLink,
  FileAudio,
  FileText,
  Globe,
  Hammer,
  HardDrive,
  ListPlus,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Paperclip,
  Pause,
  PenLine,
  Play,
  Puzzle,
  Sparkles,
  Square,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  ChatWorkMode,
  EnterpriseBot,
  InstalledPlugin,
  MediaAttachment,
  QueuedChatMessage,
} from '../types/sasa';

export interface MassiveTextBlock {
  id: string;
  chars: number;
  words: number;
  previewHead: string;
  previewTail: string;
  content: string;
}

interface SlashCommandItem {
  cmd: string;
  title: string;
  desc: string;
  action: 'mode_plan' | 'mode_build' | 'toggle_web' | 'open_browse' | 'insert';
  insertText?: string;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    cmd: '/plan',
    title: 'وضع التخطيط والتحليل العميق',
    desc: 'تفعيل التفكير العميق والخطة المعمارية قبل الكود',
    action: 'mode_plan',
  },
  {
    cmd: '/build',
    title: 'وضع البناء والتنفيذ الفوري',
    desc: 'التركيز على كتابة الأكواد وبناء التطبيقات مباشرة',
    action: 'mode_build',
  },
  {
    cmd: '/fix',
    title: 'فحص وإصلاح الأخطاء',
    desc: 'إدراج أمر تشخيص الأخطاء والحالات الحدية وإصلاحها',
    action: 'insert',
    insertText: 'افحص الكود أو المسألة التالية بعمق، اكتشف كل الأخطاء والحالات الحدية، وقدّم الإصلاح الكامل: ',
  },
  {
    cmd: '/optimize',
    title: 'تحسين الأداء والسرعة',
    desc: 'إدراج أمر تحسين الأداء والذاكرة وجودة الكود',
    action: 'insert',
    insertText: 'راجع الحل أو الكود التالي وحسّن أداءه وسرعته واستهلاك الذاكرة وجعله احترافياً بدون تكرار: ',
  },
  {
    cmd: '/security',
    title: 'تدقيق وتحصين الأمان',
    desc: 'فحص الثغرات الأمنية وتطبيق أفضل ممارسات الحماية',
    action: 'insert',
    insertText: 'قم بمراجعة أمنية شاملة للكود/المعمارية التالية واكتشف الثغرات وأصلحها بالكامل: ',
  },
  {
    cmd: '/tests',
    title: 'توليد اختبارات شاملة',
    desc: 'كتابة اختبارات Unit و Integration تغطي كل الحالات',
    action: 'insert',
    insertText: 'اكتب مجموعة اختبارات شاملة (Unit & Integration Tests) تغطي المسارات الطبيعية والحالات الحدية لـ: ',
  },
  {
    cmd: '/web',
    title: 'تبديل البحث المباشر في الويب',
    desc: 'تشغيل أو إيقاف جلب أحدث البيانات من الإنترنت',
    action: 'toggle_web',
  },
  {
    cmd: '/browse',
    title: 'أداة التصفح الخارجية (Web Browsing Tool)',
    desc: 'فتح وتصفح أي رابط خارجي وسحب محتواه ولقطته مباشرة',
    action: 'open_browse',
  },
];

interface GeniusChatComposerProps {
  workMode: ChatWorkMode;
  onChangeWorkMode: (mode: ChatWorkMode) => void;
  isEmptyConversation: boolean;
  isBusy: boolean;
  attachments: MediaAttachment[];
  onPickFiles: (files: File[]) => Promise<void> | void;
  onRemoveAttachment: (id: string) => void;
  onCaptureScreenshot: () => void;
  capturingScreen: boolean;
  forceWebSearch: boolean;
  onToggleWebSearch: () => void;
  onRunExternalBrowse?: (targetUrlOrQuery: string) => void;
  onOpenBrowserWorkspace?: (initialUrl?: string) => void;
  onOpenLiveVoice: () => void;
  installedPlugins?: InstalledPlugin[];
  activePluginId: string;
  onChangePluginId: (id: string) => void;
  enterpriseBots?: EnterpriseBot[];
  activeEnterpriseBotId: string;
  onChangeEnterpriseBot?: (id: string) => void;
  seedText?: string | null;
  onConsumeSeedText?: () => void;
  queue: QueuedChatMessage[];
  queuePaused: boolean;
  onToggleQueuePaused: () => void;
  onRemoveQueued: (id: string) => void;
  onPromoteQueued: (id: string) => void;
  onEditQueued: (item: QueuedChatMessage) => void;
  onClearQueue: () => void;
  onEnqueue: (finalText: string) => void;
  onEnhanceDraft?: (text: string, mode: ChatWorkMode) => Promise<string>;
  onSend: (finalText: string) => void;
  onStop: () => void;
  onShowToast: (msg: string) => void;
}

const MASSIVE_PASTE_THRESHOLD = 45_000;

function estimateWordCountFast(text: string): number {
  const len = text.length;
  if (len === 0) return 0;
  if (len <= 120_000) {
    const trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }
  const sample = text.slice(0, 40_000).trim();
  const sampleWords = sample ? sample.split(/\s+/).length : 0;
  const avgCharsPerWord = Math.max(4.5, 40_000 / Math.max(1, sampleWords));
  return Math.max(1, Math.round(len / avgCharsPerWord));
}

export const GeniusChatComposer: React.FC<GeniusChatComposerProps> = memo(
  ({
    workMode,
    onChangeWorkMode,
    isEmptyConversation,
    isBusy,
    attachments,
    onPickFiles,
    onRemoveAttachment,
    onCaptureScreenshot,
    capturingScreen,
    forceWebSearch,
    onToggleWebSearch,
    onRunExternalBrowse,
    onOpenBrowserWorkspace,
    onOpenLiveVoice,
    installedPlugins = [],
    activePluginId,
    onChangePluginId,
    enterpriseBots = [],
    activeEnterpriseBotId,
    onChangeEnterpriseBot,
    seedText,
    onConsumeSeedText,
    queue,
    queuePaused,
    onToggleQueuePaused,
    onRemoveQueued,
    onPromoteQueued,
    onEditQueued,
    onClearQueue,
    onEnqueue,
    onEnhanceDraft,
    onSend,
    onStop,
    onShowToast,
  }) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const rafRef = useRef<number | null>(null);

    const [massiveBlocks, setMassiveBlocks] = useState<MassiveTextBlock[]>([]);
    const [stats, setStats] = useState<{ chars: number; words: number; hasText: boolean }>({
      chars: 0,
      words: 0,
      hasText: false,
    });
    const [expanded, setExpanded] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);
    const [enhancing, setEnhancing] = useState(false);
    const [slashFilter, setSlashFilter] = useState<string | null>(null);
    const [externalBrowseOpen, setExternalBrowseOpen] = useState(false);
    const [externalUrlInput, setExternalUrlInput] = useState('');

    const scheduleSyncStatsAndHeight = useCallback(() => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const el = textareaRef.current;
        if (!el) return;
        const val = el.value;
        el.style.height = 'auto';
        const maxPx = expanded ? Math.round(window.innerHeight * 0.5) : 240;
        const minPx = isEmptyConversation ? 64 : 44;
        const nextHeight = Math.min(maxPx, Math.max(minPx, el.scrollHeight));
        el.style.height = `${nextHeight}px`;

        const chars = val.length;
        const words = estimateWordCountFast(val);
        setStats({ chars, words, hasText: chars > 0 });

        if (val.startsWith('/') && !val.includes('\n') && val.length <= 24) {
          setSlashFilter(val.toLowerCase());
        } else {
          setSlashFilter(null);
        }
      });
    }, [expanded, isEmptyConversation]);

    useEffect(() => {
      scheduleSyncStatsAndHeight();
      return () => {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
        }
      };
    }, [expanded, isEmptyConversation, scheduleSyncStatsAndHeight]);

    useEffect(() => {
      if (seedText && textareaRef.current) {
        if (seedText.length > MASSIVE_PASTE_THRESHOLD) {
          const block: MassiveTextBlock = {
            id: crypto.randomUUID(),
            chars: seedText.length,
            words: estimateWordCountFast(seedText),
            previewHead: seedText.slice(0, 140).replace(/\s+/g, ' '),
            previewTail: seedText.slice(-90).replace(/\s+/g, ' '),
            content: seedText,
          };
          setMassiveBlocks((prev) => [...prev, block]);
        } else {
          textareaRef.current.value = seedText;
          scheduleSyncStatsAndHeight();
        }
        textareaRef.current.focus();
        onConsumeSeedText?.();
      }
    }, [seedText, onConsumeSeedText, scheduleSyncStatsAndHeight]);

    const totalMassiveChars = massiveBlocks.reduce((acc, b) => acc + b.chars, 0);
    const totalMassiveWords = massiveBlocks.reduce((acc, b) => acc + b.words, 0);
    const totalChars = stats.chars + totalMassiveChars;
    const totalWords = stats.words + totalMassiveWords;
    const hasPayload = stats.hasText || massiveBlocks.length > 0 || attachments.length > 0;

    const collectAndClearPayload = useCallback((): string | null => {
      const inlineText = textareaRef.current?.value.trim() || '';
      const mergedBlocks = massiveBlocks.map((b) => b.content).join('\n\n');
      const finalText = [inlineText, mergedBlocks].filter(Boolean).join('\n\n');
      if (!finalText && attachments.length === 0) return null;

      if (textareaRef.current) {
        textareaRef.current.value = '';
        textareaRef.current.style.height = isEmptyConversation ? '64px' : '44px';
      }
      setMassiveBlocks([]);
      setStats({ chars: 0, words: 0, hasText: false });
      setSlashFilter(null);
      setExpanded(false);
      return finalText;
    }, [massiveBlocks, attachments.length, isEmptyConversation]);

    const handleTriggerSendOrQueue = useCallback(() => {
      const finalText = collectAndClearPayload();
      if (finalText === null) return;
      if (isBusy) {
        onEnqueue(finalText);
      } else {
        onSend(finalText);
      }
    }, [collectAndClearPayload, isBusy, onEnqueue, onSend]);

    const handleClearText = () => {
      if (textareaRef.current) {
        textareaRef.current.value = '';
        textareaRef.current.focus();
      }
      setMassiveBlocks([]);
      setStats({ chars: 0, words: 0, hasText: false });
      setSlashFilter(null);
      scheduleSyncStatsAndHeight();
    };

    const handleEnhanceClick = async () => {
      if (!onEnhanceDraft || enhancing || !textareaRef.current) return;
      const raw = textareaRef.current.value.trim();
      if (!raw) return;
      setEnhancing(true);
      try {
        const improved = await onEnhanceDraft(raw, workMode);
        if (textareaRef.current && improved.trim()) {
          textareaRef.current.value = improved.trim();
          textareaRef.current.focus();
          scheduleSyncStatsAndHeight();
          onShowToast('تم تطوير وتحسين صياغة الطلب بنجاح.');
        }
      } catch (err) {
        onShowToast(err instanceof Error ? err.message : 'تعذر تحسين الصياغة.');
      } finally {
        setEnhancing(false);
      }
    };

    const handleApplySlashCommand = (item: SlashCommandItem) => {
      setSlashFilter(null);
      if (item.action === 'mode_plan') {
        onChangeWorkMode('plan');
        if (textareaRef.current) {
          textareaRef.current.value = '';
          textareaRef.current.focus();
        }
        onShowToast('تم التبديل إلى وضع التخطيط والتحليل العميق');
      } else if (item.action === 'mode_build') {
        onChangeWorkMode('build');
        if (textareaRef.current) {
          textareaRef.current.value = '';
          textareaRef.current.focus();
        }
        onShowToast('تم التبديل إلى وضع البناء والتنفيذ');
      } else if (item.action === 'toggle_web') {
        onToggleWebSearch();
        if (textareaRef.current) {
          textareaRef.current.value = '';
          textareaRef.current.focus();
        }
      } else if (item.action === 'open_browse') {
        setExternalBrowseOpen(true);
        if (textareaRef.current) {
          textareaRef.current.value = '';
        }
        scheduleSyncStatsAndHeight();
      } else if (item.action === 'insert' && item.insertText && textareaRef.current) {
        textareaRef.current.value = item.insertText;
        textareaRef.current.focus();
      }
      scheduleSyncStatsAndHeight();
    };

    const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imageFiles: File[] = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imageFiles.push(f);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        await onPickFiles(imageFiles);
        onShowToast('تم لصق لقطة الشاشة للتحليل البصري.');
        return;
      }

      const pastedText = e.clipboardData?.getData('text/plain') || '';
      if (pastedText.length >= MASSIVE_PASTE_THRESHOLD) {
        e.preventDefault();
        const block: MassiveTextBlock = {
          id: crypto.randomUUID(),
          chars: pastedText.length,
          words: estimateWordCountFast(pastedText),
          previewHead: pastedText.slice(0, 140).replace(/\s+/g, ' '),
          previewTail: pastedText.slice(-90).replace(/\s+/g, ' '),
          content: pastedText,
        };
        setMassiveBlocks((prev) => [...prev, block]);
        onShowToast(
          `تم تحميل النص الضخم (${pastedText.length.toLocaleString('en-US')} حرف) في الذاكرة السريعة بدون أي تعليق.`
        );
      }
    };

    const injectQuickSeed = (text: string) => {
      if (!textareaRef.current) return;
      textareaRef.current.value = text;
      textareaRef.current.focus();
      scheduleSyncStatsAndHeight();
    };

    const matchingSlashCommands =
      slashFilter !== null
        ? SLASH_COMMANDS.filter(
            (c) =>
              c.cmd.includes(slashFilter) ||
              c.title.toLowerCase().includes(slashFilter.slice(1))
          )
        : [];

    const isPlan = workMode === 'plan';

    return (
      <div
        className="w-full max-w-3xl mx-auto relative"
        onDragOver={(e) => {
          e.preventDefault();
          if (!draggingOver) setDraggingOver(true);
        }}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDraggingOver(false);
          const dropped = Array.from(e.dataTransfer.files || []);
          if (dropped.length > 0) {
            await onPickFiles(dropped);
          }
        }}
      >
        {/* Slash Commands Floating Menu */}
        {matchingSlashCommands.length > 0 && (
          <div className="mb-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141923] shadow-lg overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 text-[11px] font-bold text-slate-400 flex items-center justify-between">
              <span>أوامر سريعة ذكية (/)</span>
              <button
                type="button"
                onClick={() => setSlashFilter(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {matchingSlashCommands.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  onClick={() => handleApplySlashCommand(item)}
                  className="w-full px-3.5 py-2 text-right hover:bg-slate-50 dark:hover:bg-slate-800/50 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.desc}</div>
                  </div>
                  <span className="font-mono text-xs text-blue-500 shrink-0" dir="ltr">
                    {item.cmd}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Live Persistent Sequential Message Queue Dock */}
        {queue.length > 0 && (
          <div className="mb-2.5 rounded-2xl border border-amber-500/35 bg-amber-500/5 dark:bg-[#181C26] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
                <ListPlus className="w-4 h-4 shrink-0" />
                <span>
                  قائمة الانتظار المتسلسلة ({queue.length}) —{' '}
                  {queuePaused
                    ? 'متوقفة مؤقتاً (محفوظة على الجهاز)'
                    : 'تعمل تلقائياً بالتسلسل'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                  <HardDrive className="w-3 h-3 shrink-0" />
                  <span>محفوظة على الجهاز حتى الاكتمال</span>
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={onToggleQueuePaused}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 font-semibold cursor-pointer"
                >
                  {queuePaused ? (
                    <>
                      <Play className="w-3 h-3 text-emerald-500" />
                      <span>استئناف</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3 text-amber-500" />
                      <span>إيقاف مؤقت</span>
                    </>
                  )}
                </button>
                {queue.some((q) => q.status !== 'processing') && (
                  <button
                    type="button"
                    onClick={onClearQueue}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-500/30 text-red-500 hover:bg-red-500/10 font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>مسح المعلّقة</span>
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {queue.map((item, idx) => {
                const isProcessing = item.status === 'processing';
                const minPromoteIndex = queue[0]?.status === 'processing' ? 2 : 1;
                const canPromote = !isProcessing && idx >= minPromoteIndex;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                      isProcessing
                        ? 'border-blue-500/50 bg-blue-500/5 dark:bg-blue-950/20'
                        : item.lastError
                          ? 'border-amber-500/45 bg-amber-500/5 dark:bg-[#151821]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111620]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isProcessing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500 shrink-0" />
                      ) : (
                        <span className="font-mono tabular-nums text-[11px] font-bold text-amber-500 shrink-0">
                          #{idx + 1}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          item.workMode === 'plan' ? 'text-violet-500' : 'text-blue-500'
                        }`}
                      >
                        {item.workMode === 'plan' ? 'تخطيط' : 'بناء'} ·
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-slate-700 dark:text-slate-200">
                          {item.text || `(${item.attachments.length} ملف مرفق)`}
                        </div>
                        {isProcessing && (
                          <div className="text-[10px] font-semibold text-blue-500">
                            قيد التنفيذ الآن — تبقى محفوظة على الجهاز حتى تكتمل
                          </div>
                        )}
                        {!isProcessing && item.lastError && (
                          <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                            {item.lastError}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canPromote && (
                        <button
                          type="button"
                          onClick={() => onPromoteQueued(item.id)}
                          title="تقديم للأولوية التالية"
                          className="p-1 rounded text-slate-400 hover:text-blue-500 cursor-pointer"
                        >
                          <ArrowUpToLine className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!isProcessing && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEditQueued(item)}
                            title="إرجاع للمحرر للتعديل"
                            className="p-1 rounded text-slate-400 hover:text-emerald-500 cursor-pointer"
                          >
                            <PenLine className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemoveQueued(item.id)}
                            title="إزالة من الطابور"
                            className="p-1 rounded text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* File & Media Attachments Preview Strip */}
        {attachments.length > 0 && (
          <div className="space-y-2 mb-2.5 px-1">
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-[#1A202C]"
                >
                  {att.mimeType.startsWith('audio/') ? (
                    <div className="h-14 px-3 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <FileAudio className="w-4 h-4 text-blue-500 shrink-0" />
                      <span className="max-w-[140px] truncate">{att.name}</span>
                    </div>
                  ) : att.mimeType.startsWith('image/') && att.previewUrl ? (
                    <img src={att.previewUrl} alt={att.name} className="w-16 h-16 object-cover" />
                  ) : (
                    <div className="h-14 px-3 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span className="max-w-[140px] truncate">{att.name}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(att.id)}
                    className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                    title="إزالة المرفق"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {attachments.some((a) => a.mimeType.startsWith('image/')) && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  'اقرأ الكود أو اللقطة واكتشف الأخطاء وعدّله تلقائياً',
                  'حوّل هذا التصميم في الصورة إلى واجهة HTML + Tailwind جاهزة',
                ].map((quickPrompt) => (
                  <button
                    key={quickPrompt}
                    type="button"
                    onClick={() => injectQuickSeed(quickPrompt)}
                    className="px-2.5 py-1 rounded-lg border border-blue-500/30 bg-blue-500/10 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 cursor-pointer"
                  >
                    {quickPrompt}
                  </button>
                ))}
              </div>
            )}

            {attachments.some((a) => a.mimeType === 'application/pdf' || Boolean(a.textContent)) && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  'اقرأ هذا الملف ولخّص أهم ما فيه بشكل منظم',
                  'افحص هذا الكود أو المستند واكتشف أي أخطاء وعدّله تلقائياً',
                ].map((quickPrompt) => (
                  <button
                    key={quickPrompt}
                    type="button"
                    onClick={() => injectQuickSeed(quickPrompt)}
                    className="px-2.5 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    {quickPrompt}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main High-Craft Adaptive Composer Frame */}
        <div
          className={`relative rounded-[26px] border transition-all duration-200 bg-white dark:bg-[#141923] shadow-sm overflow-hidden ${
            draggingOver
              ? 'border-blue-500 ring-2 ring-blue-500/30'
              : isPlan
                ? 'border-violet-300/80 dark:border-violet-500/35 focus-within:border-violet-500/80 focus-within:shadow-[0_0_0_3px_rgba(139,92,246,0.12)]'
                : 'border-slate-300/90 dark:border-slate-700/80 focus-within:border-blue-500/75 focus-within:shadow-[0_0_0_3px_rgba(37,99,235,0.12)]'
          }`}
        >
          {/* Subtle top accent hair-highlight */}
          <div
            className={`h-[2px] w-full transition-colors duration-300 ${
              isPlan
                ? 'bg-gradient-to-l from-violet-500 via-indigo-500 to-fuchsia-500'
                : 'bg-gradient-to-l from-blue-600 via-cyan-500 to-emerald-500'
            }`}
          />

          {/* Top Bar: Plan vs Build Segmented Switcher + Zero-Lag Telemetry */}
          <div className="px-3.5 pt-2.5 pb-1.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/70">
            <div
              role="tablist"
              aria-label="وضع العمل في المحادثة"
              className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0E121B] border border-slate-200/80 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={workMode === 'plan'}
                onClick={() => onChangeWorkMode('plan')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  isPlan
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Brain className="w-3.5 h-3.5" />
                <span>التخطيط والتحليل العميق</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={workMode === 'build'}
                onClick={() => onChangeWorkMode('build')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  !isPlan
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Hammer className="w-3.5 h-3.5" />
                <span>وضع البناء والتنفيذ</span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400">
              {totalChars > 0 ? (
                <span className="hidden sm:inline text-slate-500 dark:text-slate-400">
                  {totalWords.toLocaleString('en-US')} كلمة · {totalChars.toLocaleString('en-US')} حرف
                </span>
              ) : (
                <span className="hidden sm:inline font-sans text-slate-400">
                  اكتب <span className="font-mono">/</span> للأوامر · أو أضف للطابور أثناء الرد
                </span>
              )}

              {(totalChars > 0 || massiveBlocks.length > 0) && (
                <button
                  type="button"
                  onClick={handleClearText}
                  title="مسح النص"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'تصغير مساحة الكتابة' : 'توسيع مساحة الكتابة'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* High-Capacity Virtualized Mega-Text Blocks */}
          {massiveBlocks.length > 0 && (
            <div className="px-4 pt-2.5 space-y-2">
              {massiveBlocks.map((block, idx) => (
                <div
                  key={block.id}
                  className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 px-3 py-2 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-bold text-emerald-600 dark:text-emerald-400">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>نص ضخم #{idx + 1} محمّل بدون تعليق</span>
                      <span className="font-mono tabular-nums text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        ({block.words.toLocaleString('en-US')} كلمة ·{' '}
                        {block.chars.toLocaleString('en-US')} حرف)
                      </span>
                    </div>
                    <p
                      dir="auto"
                      className="text-[11px] text-slate-600 dark:text-slate-400 truncate font-mono"
                    >
                      {block.previewHead} … {block.previewTail}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setMassiveBlocks((prev) => prev.filter((b) => b.id !== block.id))
                    }
                    className="p-1 rounded-md text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                    title="إزالة النص الضخم"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Inline External Web Browsing Tool Bar */}
          {externalBrowseOpen && (
            <div className="mx-3.5 mt-2.5 rounded-2xl border border-cyan-500/35 bg-cyan-500/5 dark:bg-[#101826] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-cyan-600 dark:text-cyan-400">
                  <Compass className="w-4 h-4 shrink-0" />
                  <span>أداة التصفح الخارجية (Web Browsing Tool)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setExternalBrowseOpen(false)}
                  className="p-1 rounded text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                  title="إغلاق"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  dir="auto"
                  value={externalUrlInput}
                  onChange={(e) => setExternalUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && externalUrlInput.trim()) {
                      e.preventDefault();
                      const target = externalUrlInput.trim();
                      setExternalUrlInput('');
                      setExternalBrowseOpen(false);
                      onRunExternalBrowse?.(target);
                    }
                  }}
                  placeholder="أدخل أي رابط خارجي (https://...) أو عبارة بحث لتصفحه واستخراج محتواه..."
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  disabled={!externalUrlInput.trim()}
                  onClick={() => {
                    const target = externalUrlInput.trim();
                    if (!target) return;
                    setExternalUrlInput('');
                    setExternalBrowseOpen(false);
                    onRunExternalBrowse?.(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>تصفح واستخرج الآن</span>
                </button>
                {onOpenBrowserWorkspace && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = externalUrlInput.trim();
                      onOpenBrowserWorkspace(
                        target && /^https?:\/\//i.test(target) ? target : undefined
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>المتصفح التفاعلي الكامل</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Uncontrolled Native 120fps Textarea */}
          <div className="px-4 pt-3 pb-1">
            <textarea
              ref={textareaRef}
              dir="auto"
              rows={isEmptyConversation ? 2 : 1}
              onInput={scheduleSyncStatsAndHeight}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && slashFilter !== null) {
                  setSlashFilter(null);
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleTriggerSendOrQueue();
                }
              }}
              placeholder={
                isBusy
                  ? 'صاصا يعمل حالياً — اكتب رسالتك التالية هنا وستُضاف تلقائياً لقائمة الانتظار...'
                  : isPlan
                    ? 'اشرح فكرتك أو المشكلة المعقدة ليقوم صاصا بالتحليل العميق ورسم خطة معمارية كاملة...'
                    : 'اطلب من صاصا أي شيء (تطبيقات، Python/JS، بحث ويب حي، / للأوامر، أو صوت تفاعلي)...'
              }
              className="w-full resize-none bg-transparent text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none leading-relaxed overflow-y-auto"
              style={{ minHeight: isEmptyConversation ? '64px' : '44px' }}
            />
          </div>

          {/* Bottom Control Dock */}
          <div className="px-3.5 pb-3 pt-1.5 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,audio/*,.pdf,.txt,.md,.json,.csv,.html,.css,.js,.ts,.tsx,.py,.sql,.xml,.log"
                multiple
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  if (files.length > 0) await onPickFiles(files);
                }}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="إرفاق صورة، صوت، PDF، أو ملف كود/نص"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onCaptureScreenshot}
                disabled={capturingScreen}
                title="التقاط لقطة شاشة لتحليلها بصرياً"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
              >
                {capturingScreen ? (
                  <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleWebSearch}
                title="تفعيل البحث المباشر في الويب"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                  forceWebSearch
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">بحث الويب</span>
              </button>

              {onRunExternalBrowse && (
                <button
                  type="button"
                  onClick={() => setExternalBrowseOpen((v) => !v)}
                  title="أداة التصفح الخارجية (Web Browsing Tool)"
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                    externalBrowseOpen
                      ? 'bg-cyan-600 text-white shadow-sm'
                      : 'text-cyan-700 dark:text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">متصفح خارجي</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenLiveVoice}
                title="محادثة صوتية ومرئية تفاعلية مباشرة"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/25 transition-colors cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">صوت</span>
              </button>

              {onEnhanceDraft && stats.hasText && (
                <button
                  type="button"
                  onClick={handleEnhanceClick}
                  disabled={enhancing}
                  title="تحسين وصياغة الطلب هندسياً بالذكاء الاصطناعي"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-violet-600 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 border border-violet-500/25 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {enhancing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">تحسين الطلب</span>
                </button>
              )}

              {installedPlugins.some((p) => p.enabled) && (
                <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-300 cursor-pointer">
                  <Puzzle className="w-3.5 h-3.5 shrink-0" />
                  <select
                    aria-label="تفعيل إضافة"
                    value={activePluginId}
                    onChange={(e) => onChangePluginId(e.target.value)}
                    className="bg-transparent text-[11px] focus:outline-none cursor-pointer max-w-[115px]"
                  >
                    <option value="" className="bg-white dark:bg-slate-900">
                      إضافة: تلقائي
                    </option>
                    {installedPlugins
                      .filter((p) => p.enabled)
                      .map((p) => (
                        <option key={p.id} value={p.pluginId} className="bg-white dark:bg-slate-900">
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}

              {enterpriseBots.length > 0 && onChangeEnterpriseBot && (
                <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 cursor-pointer">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <select
                    aria-label="اختيار مساعد الشركة"
                    value={activeEnterpriseBotId}
                    onChange={(e) => onChangeEnterpriseBot(e.target.value)}
                    className="bg-transparent text-[11px] focus:outline-none cursor-pointer max-w-[125px]"
                  >
                    <option value="" className="bg-white dark:bg-slate-900">
                      وضع صاصا العام
                    </option>
                    {enterpriseBots.map((b) => (
                      <option key={b.id} value={b.id} className="bg-white dark:bg-slate-900">
                        {b.companyName}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            {/* Right/Left CTA Cluster: Always allows queueing (idle or busy) + Stop */}
            <div className="flex items-center gap-1.5 shrink-0">
              {hasPayload && !isBusy && (
                <button
                  type="button"
                  onClick={() => {
                    const finalText = collectAndClearPayload();
                    if (finalText !== null) onEnqueue(finalText);
                  }}
                  title="حفظ في قائمة الانتظار على الجهاز"
                  className="h-10 px-2.5 rounded-full flex items-center gap-1 border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-400 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">للطابور</span>
                </button>
              )}

              {hasPayload && (
                <button
                  type="button"
                  onClick={handleTriggerSendOrQueue}
                  aria-label={isBusy ? 'إضافة لقائمة الانتظار' : 'إرسال'}
                  title={isBusy ? 'إضافة هذه الرسالة لقائمة الانتظار' : 'إرسال الآن'}
                  className={`h-10 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-md ${
                    isBusy
                      ? 'px-3 gap-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs'
                      : isPlan
                        ? 'w-10 bg-violet-600 hover:bg-violet-500 text-white'
                        : 'w-10 bg-blue-600 hover:bg-blue-500 text-white'
                  }`}
                >
                  {isBusy ? (
                    <>
                      <ListPlus className="w-4 h-4" />
                      <span className="hidden sm:inline">للطابور</span>
                    </>
                  ) : (
                    <ArrowUp className="w-4 h-4" />
                  )}
                </button>
              )}

              {!hasPayload && !isBusy && (
                <button
                  type="button"
                  disabled
                  aria-label="إرسال"
                  className="w-10 h-10 rounded-full flex items-center justify-center bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 opacity-50 cursor-not-allowed"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}

              {isBusy && (
                <button
                  type="button"
                  onClick={onStop}
                  aria-label="إيقاف"
                  title="إيقاف المهمة الحالية"
                  className="w-10 h-10 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center transition-all cursor-pointer shadow-sm"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
);

GeniusChatComposer.displayName = 'GeniusChatComposer';
