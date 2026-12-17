import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Columns2,
  Columns3,
  Copy,
  Check,
  Loader2,
  Play,
  Square,
  Timer,
} from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ModelOption {
  id: string;
  label: string;
  tierNote: string;
}

const COMPARE_MODELS: ModelOption[] = [
  { id: 'gemini-3.5-flash-lite::low', label: 'Flash Lite 3.5', tierNote: 'فائق السرعة (مجاني)' },
  { id: 'gemini-4-hydrogen::low', label: 'Hydrogen 4 سريع', tierNote: 'متوازن (مجاني)' },
  { id: 'gemini-4-hydrogen::high', label: 'Hydrogen 4 عميق', tierNote: 'استدلال عميق (مجاني)' },
];

const BENCHMARK_PROMPTS = [
  {
    title: 'اختبار برمجة وخوارزميات',
    prompt: 'اكتب دالة TypeScript فعالة لاكتشاف أطول سلسلة فرعية بدون تكرار أحرف مع تحليل التعقيد الزمني والمكاني.',
  },
  {
    title: 'اختبار استدلال ومنطق',
    prompt: 'لدينا 3 صناديق مغلقة بملصقات خاطئة جميعها: (تفاح)، (برتقال)، (تفاح وبرتقال). كيف نحدد محتوى كل صندوق بسحب ثمرة واحدة فقط؟ اشرح بالمنطق.',
  },
  {
    title: 'اختبار شرح علمي مبسط',
    prompt: 'قارن بين RAG و Fine-Tuning في 4 نقاط عملية واضحة لمدير منتج يبني مساعداً ذكياً لخدمة العملاء.',
  },
];

interface ColumnState {
  modelId: string;
  status: 'idle' | 'streaming' | 'done' | 'error';
  text: string;
  error?: string;
  startedAt: number | null;
  firstTokenMs: number | null;
  totalMs: number | null;
}

function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

export const ModelCompareWorkspace: React.FC = () => {
  const [prompt, setPrompt] = useState('');
  const [columnCount, setColumnCount] = useState<2 | 3>(2);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [columns, setColumns] = useState<ColumnState[]>([
    {
      modelId: 'gemini-3.5-flash-lite::low',
      status: 'idle',
      text: '',
      startedAt: null,
      firstTokenMs: null,
      totalMs: null,
    },
    {
      modelId: 'gemini-4-hydrogen::low',
      status: 'idle',
      text: '',
      startedAt: null,
      firstTokenMs: null,
      totalMs: null,
    },
    {
      modelId: 'gemini-4-hydrogen::high',
      status: 'idle',
      text: '',
      startedAt: null,
      firstTokenMs: null,
      totalMs: null,
    },
  ]);

  const abortControllersRef = useRef<AbortController[]>([]);

  const visibleColumns = columns.slice(0, columnCount);
  const isRunning = visibleColumns.some((c) => c.status === 'streaming');

  const stopAll = () => {
    abortControllersRef.current.forEach((ctrl) => ctrl.abort());
    abortControllersRef.current = [];
    setColumns((prev) =>
      prev.map((col) =>
        col.status === 'streaming'
          ? {
              ...col,
              status: 'done',
              totalMs: col.startedAt ? Math.round(performance.now() - col.startedAt) : col.totalMs,
            }
          : col
      )
    );
  };

  const runSingleModel = async (
    colIndex: number,
    presetKey: string,
    promptText: string,
    controller: AbortController
  ) => {
    const startTime = performance.now();
    let firstTokenRecorded: number | null = null;
    let accumulated = '';
    const [actualModel, presetThinking] = presetKey.split('::');

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode: 'qa',
          model: actualModel,
          persona: 'general',
          useSearch: false,
          thinkingLevel: presetThinking || 'auto',
          messages: [{ role: 'user', text: promptText }],
        }),
      });

      if (!response.ok || !response.body) {
        throw new Error('تعذر الاتصال بالخادم لهذا النموذج.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamError: string | null = null;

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
            if (parsed.type === 'delta' && parsed.text) {
              if (firstTokenRecorded === null) {
                firstTokenRecorded = Math.round(performance.now() - startTime);
              }
              accumulated += parsed.text;
              setColumns((prev) =>
                prev.map((c, idx) =>
                  idx === colIndex
                    ? {
                        ...c,
                        text: accumulated,
                        firstTokenMs: firstTokenRecorded,
                      }
                    : c
                )
              );
            } else if (parsed.type === 'error') {
              streamError = parsed.message || 'تعذر الحصول على رد من هذا النموذج.';
            }
          } catch {
            // ignore malformed JSON chunk
          }
        }
      }

      const totalMs = Math.round(performance.now() - startTime);

      if (streamError && !accumulated) {
        setColumns((prev) =>
          prev.map((c, idx) =>
            idx === colIndex
              ? {
                  ...c,
                  status: 'error',
                  error: streamError || undefined,
                  totalMs,
                }
              : c
          )
        );
        return;
      }

      setColumns((prev) =>
        prev.map((c, idx) =>
          idx === colIndex
            ? {
                ...c,
                status: 'done',
                text: accumulated,
                firstTokenMs: firstTokenRecorded,
                totalMs,
              }
            : c
        )
      );
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const totalMs = Math.round(performance.now() - startTime);
      setColumns((prev) =>
        prev.map((c, idx) =>
          idx === colIndex
            ? {
                ...c,
                status: 'error',
                error: err instanceof Error ? err.message : 'فشل الاتصال بالنموذج.',
                totalMs,
              }
            : c
        )
      );
    }
  };

  const handleCompare = async (overridePrompt?: string) => {
    const promptText = (overridePrompt ?? prompt).trim();
    if (!promptText || isRunning) return;
    if (overridePrompt) setPrompt(overridePrompt);

    abortControllersRef.current.forEach((c) => c.abort());
    const controllers: AbortController[] = [];

    const nowPerf = performance.now();
    setColumns((prev) =>
      prev.map((col, idx) =>
        idx < columnCount
          ? {
              ...col,
              status: 'streaming',
              text: '',
              error: undefined,
              startedAt: nowPerf,
              firstTokenMs: null,
              totalMs: null,
            }
          : col
      )
    );

    const tasks = visibleColumns.map((col, idx) => {
      const ctrl = new AbortController();
      controllers.push(ctrl);
      return runSingleModel(idx, col.modelId, promptText, ctrl);
    });

    abortControllersRef.current = controllers;
    await Promise.all(tasks);
  };

  const fastestDoneIndex = (() => {
    let bestIdx = -1;
    let bestTime = Infinity;
    visibleColumns.forEach((c, idx) => {
      if (c.status === 'done' && c.totalMs !== null && c.totalMs < bestTime) {
        bestTime = c.totalMs;
        bestIdx = idx;
      }
    });
    return bestIdx;
  })();

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                مقارنة سرعة وجودة النماذج
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                اكتب سؤالك لمقارنة سرعة وجودة عدة نماذج مجانية في نفس اللحظة.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
              <button
                type="button"
                onClick={() => setColumnCount(2)}
                disabled={isRunning}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  columnCount === 2
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>نموذجان</span>
              </button>
              <button
                type="button"
                onClick={() => setColumnCount(3)}
                disabled={isRunning}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  columnCount === 3
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                <span>3 نماذج</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleCompare();
                }
              }}
              placeholder="اكتب سؤالاً أو مسألة برمجية لمقارنة السرعة والإجابة..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none resize-none"
            />

            {isRunning ? (
              <button
                type="button"
                onClick={stopAll}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>إيقاف</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!prompt.trim()}
                onClick={() => handleCompare()}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>قارن الآن</span>
              </button>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              أمثلة سريعة:
            </span>
            {BENCHMARK_PROMPTS.map((bp, idx) => (
              <React.Fragment key={bp.title}>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleCompare(bp.prompt)}
                  className="text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50 cursor-pointer"
                >
                  {bp.title}
                </button>
                {idx < BENCHMARK_PROMPTS.length - 1 && (
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-4 items-stretch ${
            columnCount === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
          }`}
        >
          {visibleColumns.map((col, idx) => {
            const words = countWords(col.text);
            const totalSec = col.totalMs !== null ? (col.totalMs / 1000).toFixed(2) : null;
            const ttftSec =
              col.firstTokenMs !== null ? (col.firstTokenMs / 1000).toFixed(2) : null;
            const speedWps =
              col.totalMs && col.totalMs > 0 && words > 0
                ? (words / (col.totalMs / 1000)).toFixed(1)
                : null;
            const isFastest =
              idx === fastestDoneIndex &&
              visibleColumns.filter((c) => c.status === 'done').length > 1;

            return (
              <div
                key={`col-${idx}`}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] flex flex-col min-h-[380px]"
              >
                <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={col.modelId}
                      disabled={isRunning}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setColumns((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, modelId: nextId } : c))
                        );
                      }}
                      aria-label={`نموذج العمود ${idx + 1}`}
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-[#0B0E14] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:outline-none cursor-pointer"
                    >
                      {COMPARE_MODELS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} — {m.tierNote}
                        </option>
                      ))}
                    </select>

                    {col.text && (
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(col.text);
                          setCopiedIndex(idx);
                          setTimeout(() => setCopiedIndex(null), 1600);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title="نسخ الإجابة"
                      >
                        {copiedIndex === idx ? (
                          <Check className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums min-h-[18px]">
                    {col.status === 'idle' && <span className="font-sans">جاهز</span>}
                    {col.status === 'streaming' && (
                      <span className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 font-sans">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>
                          جاري الاستقبال{ttftSec ? ` · أول استجابة ${ttftSec}ث` : '...'}
                        </span>
                      </span>
                    )}
                    {col.status === 'done' && (
                      <>
                        {isFastest && (
                          <>
                            <span className="font-sans font-semibold text-emerald-600 dark:text-emerald-400">
                              الأسرع
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        {ttftSec && <span>أول كلمة {ttftSec}s</span>}
                        {totalSec && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>الإجمالي {totalSec}s</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{words} كلمة</span>
                        {speedWps && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{speedWps} w/s</span>
                          </>
                        )}
                      </>
                    )}
                    {col.status === 'error' && (
                      <span className="font-sans text-red-600 dark:text-red-400">
                        تعذر التنفيذ{totalSec ? ` (${totalSec}s)` : ''}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-1 p-4 overflow-y-auto">
                  {col.status === 'idle' && !col.text && (
                    <div className="h-full flex flex-col items-center justify-center text-center py-12 text-slate-400">
                      <Timer className="w-7 h-7 mb-2 opacity-60" />
                      <p className="text-xs max-w-[220px]">
                        اكتب سؤالك واضغط على قارن الآن لعرض السرعة والنتيجة هنا.
                      </p>
                    </div>
                  )}

                  {col.status === 'error' && col.error && (
                    <div className="flex items-start gap-2 p-3.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{col.error}</span>
                    </div>
                  )}

                  {col.text && <MarkdownRenderer content={col.text} />}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
