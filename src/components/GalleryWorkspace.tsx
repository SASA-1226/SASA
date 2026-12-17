import React, { useState } from 'react';
import {
  Code2,
  Copy,
  Check,
  Download,
  FileDown,
  FileText,
  Film,
  FolderGit2,
  Image as ImageIcon,
  Loader2,
  Terminal,
  Trash2,
  FolderOpen,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';
import { formatRelativeTime } from '../lib/storage';
import { exportCodeAsMarkdown, exportCodeAsPdf } from '../lib/exporters';
import { creationMatchesQuery } from '../lib/search';

interface GalleryWorkspaceProps {
  creations: SavedCreation[];
  initialSearchQuery?: string;
  onDeleteCreation: (id: string) => Promise<void>;
  onAnimateImage: (dataUrl: string, prompt: string) => void;
  onNavigateToStudio: (target: 'images' | 'videos' | 'code' | 'audio') => void;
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
}

export const GalleryWorkspace: React.FC<GalleryWorkspaceProps> = ({
  creations,
  initialSearchQuery = '',
  onDeleteCreation,
  onAnimateImage,
  onNavigateToStudio,
  onOpenInSandbox,
  onPushToGithub,
}) => {
  const [filter, setFilter] = useState<'all' | 'app' | 'image' | 'video' | 'audio' | 'code'>('all');
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);

  React.useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  const filtered = creations.filter(
    (item) =>
      (filter === 'all' ? true : item.type === filter) &&
      creationMatchesQuery(item, searchQuery)
  );

  const handleCopyCode = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownload = (item: SavedCreation) => {
    if ((item.type === 'code' || item.type === 'app') && item.code) {
      const isApp = item.type === 'app';
      const blob = new Blob([item.code], {
        type: isApp ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = isApp
        ? `${(item.title || 'sasa-app').replace(/\s+/g, '-').slice(0, 32)}.html`
        : `sasa-${item.language || 'code'}.txt`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
    if (item.dataUrl) {
      const ext =
        item.type === 'video'
          ? item.mimeType?.includes('webm')
            ? 'webm'
            : 'mp4'
          : item.type === 'audio'
            ? item.mimeType?.includes('wav')
              ? 'wav'
              : 'mp3'
            : 'png';
      const a = document.createElement('a');
      a.href = item.dataUrl;
      a.download = `sasa-${item.type}-${item.createdAt}.${ext}`;
      a.click();
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              معرض الأعمال المحفوظة
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              جميع الصور والفيديوهات والمقاطع الصوتية والأكواد التي أنشأتها مع صاصا محفوظة محلياً في متصفحك.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="تصفية بالكلمات المفتاحية..."
                className="w-48 sm:w-56 pr-8 pl-7 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'app', label: 'التطبيقات' },
                  { id: 'image', label: 'الصور' },
                  { id: 'video', label: 'الفيديوهات' },
                  { id: 'audio', label: 'الصوت والموسيقى' },
                  { id: 'code', label: 'الأكواد' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-12 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center mb-4 text-slate-400">
              <FolderOpen className="w-7 h-7" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              لا توجد أعمال محفوظة في هذا القسم بعد
            </h3>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              عند توليد صورة أو فيديو أو مقطع صوتي أو حفظ كود سيظهر تلقائياً هنا لسهولة الرجوع إليه وتنزيله.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateToStudio('images')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>إنشاء صورة</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToStudio('videos')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Film className="w-3.5 h-3.5" />
                <span>صناعة فيديو</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToStudio('audio')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>استوديو الصوت</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateToStudio('code')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>مختبر البرمجة</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {item.type === 'image' && item.dataUrl && (
                    <div className="aspect-video bg-slate-100 dark:bg-[#0B0E14] overflow-hidden">
                      <img
                        src={item.dataUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  {item.type === 'video' && item.dataUrl && (
                    <div className="aspect-video bg-black overflow-hidden">
                      <video
                        src={item.dataUrl}
                        controls
                        playsInline
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  {item.type === 'audio' && item.dataUrl && (
                    <div className="p-4 bg-slate-100 dark:bg-[#0B0E14] border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3">
                      <div className="flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400">
                        <Volume2 className="w-4 h-4" />
                        <span>{item.title}</span>
                      </div>
                      <audio controls src={item.dataUrl} className="w-full" />
                    </div>
                  )}
                  {(item.type === 'code' || item.type === 'app') && item.code && (
                    <div
                      dir="ltr"
                      className="h-44 bg-slate-950 p-3.5 overflow-hidden text-xs font-mono text-slate-300 border-b border-slate-800"
                    >
                      {item.type === 'app' && (
                        <div className="mb-2 text-[11px] font-sans text-blue-400 font-semibold" dir="rtl">
                          تطبيق ويب متكامل {item.files ? `· ${item.files.length} ملفات` : ''}
                        </div>
                      )}
                      <pre className="whitespace-pre-wrap break-words opacity-90">
                        {item.code.slice(0, 420)}
                      </pre>
                    </div>
                  )}

                  <div className="p-4">
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 tabular-nums mb-1.5">
                      <span>
                        {item.type === 'app'
                          ? 'تطبيق'
                          : item.type === 'image'
                            ? 'صورة'
                            : item.type === 'video'
                              ? 'فيديو'
                              : item.type === 'audio'
                                ? 'صوت'
                                : item.language?.toUpperCase() || 'كود'}
                      </span>
                      {item.aspectRatio && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.aspectRatio}</span>
                        </>
                      )}
                      {item.duration && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.duration}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                      {item.prompt || item.title}
                    </h3>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {item.type === 'image' && item.dataUrl && (
                      <button
                        type="button"
                        onClick={() => onAnimateImage(item.dataUrl!, item.prompt)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Film className="w-3.5 h-3.5" />
                        <span>تحريك</span>
                      </button>
                    )}
                    {(item.type === 'code' || item.type === 'app') && item.code && onOpenInSandbox && (
                      <button
                        type="button"
                        onClick={() => {
                          const langRaw = (item.language || '').toLowerCase();
                          const lang: 'html' | 'javascript' | 'python' =
                            langRaw === 'python' || langRaw === 'py'
                              ? 'python'
                              : langRaw === 'javascript' || langRaw === 'js'
                                ? 'javascript'
                                : 'html';
                          onOpenInSandbox({
                            language: item.type === 'app' ? 'html' : lang,
                            code: item.code!,
                            title: item.title,
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                      >
                        <Terminal className="w-3.5 h-3.5" />
                        <span>تشغيل</span>
                      </button>
                    )}
                    {(item.type === 'code' || item.type === 'app') && item.code && onPushToGithub && (
                      <button
                        type="button"
                        onClick={() =>
                          onPushToGithub({
                            title: item.title,
                            summary: item.prompt,
                            files:
                              item.files && item.files.length > 0
                                ? item.files.map((f) => ({ path: f.path, content: f.content }))
                                : [
                                    {
                                      path:
                                        item.language === 'python'
                                          ? 'main.py'
                                          : item.language === 'javascript'
                                            ? 'index.js'
                                            : 'index.html',
                                      content: item.code!,
                                    },
                                  ],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title="دفع إلى GitHub"
                      >
                        <FolderGit2 className="w-3.5 h-3.5" />
                        <span>GitHub</span>
                      </button>
                    )}
                    {item.type === 'code' && item.code && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyCode(item.id, item.code!)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          {copiedId === item.id ? (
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
                          onClick={() =>
                            exportCodeAsMarkdown(
                              item.code!,
                              item.language || 'text',
                              item.title
                            )
                          }
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          title="تصدير Markdown"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>MD</span>
                        </button>
                        <button
                          type="button"
                          disabled={exportingPdfId === item.id}
                          onClick={async () => {
                            setExportingPdfId(item.id);
                            try {
                              await exportCodeAsPdf(
                                item.code!,
                                item.language || 'text',
                                item.title
                              );
                            } finally {
                              setExportingPdfId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
                          title="تصدير PDF"
                        >
                          {exportingPdfId === item.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileDown className="w-3.5 h-3.5" />
                          )}
                          <span>PDF</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownload(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تنزيل</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteCreation(item.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                    title="حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
