import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Database,
  ExternalLink,
  FilePlus2,
  Loader2,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { authFetch } from '../lib/firebase';

interface RagChunkItem {
  id: string;
  title: string;
  sourceUrl?: string;
  publishedDate?: string;
  trustScore: number;
  chunkIndex: number;
  contentText: string;
  contentHash: string;
  createdAt: number;
}

interface RagCitationMatch extends RagChunkItem {
  relevanceScore: number;
  matchedTerms: string[];
}

interface RagContradictionItem {
  topic: string;
  claimA: string;
  sourceA: string;
  claimB: string;
  sourceB: string;
}

interface RagQueryResponse {
  answer: string;
  sufficientEvidence: boolean;
  citations: RagCitationMatch[];
  contradictions: RagContradictionItem[];
  duplicateGroups: number;
  verification?: {
    riskLevel: 'low' | 'medium' | 'high';
    trustScore: number;
    hasContradiction: boolean;
    falseConfidenceDetected: boolean;
    uncertaintyRecommended: boolean;
    warnings: string[];
  };
}

interface RagKnowledgeWorkspaceProps {
  isSignedIn: boolean;
}

export const RagKnowledgeWorkspace: React.FC<RagKnowledgeWorkspaceProps> = ({ isSignedIn }) => {
  const [chunks, setChunks] = useState<RagChunkItem[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  const [title, setTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [publishedDate, setPublishedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [trustScore, setTrustScore] = useState(88);
  const [contentText, setContentText] = useState('');
  const [ingesting, setIngesting] = useState(false);
  const [ingestFeedback, setIngestFeedback] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<string | null>(null);

  const [queryText, setQueryText] = useState('');
  const [querying, setQuerying] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<RagQueryResponse | null>(null);

  const callApi = useCallback(
    async (path: string, init: RequestInit = {}) => {
      if (isSignedIn) {
        return authFetch(path, init);
      }
      return fetch(path, {
        ...init,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(init.headers || {}),
        },
      });
    },
    [isSignedIn]
  );

  const loadChunks = useCallback(async () => {
    setLoadingDocs(true);
    try {
      const res = await callApi('/api/rag/docs');
      if (res.ok) {
        const data = (await res.json()) as { chunks?: RagChunkItem[] };
        setChunks(data.chunks || []);
      }
    } finally {
      setLoadingDocs(false);
    }
  }, [callApi]);

  useEffect(() => {
    loadChunks();
  }, [loadChunks]);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setIngestFeedback(null);
    setIngestError(null);
    setIngesting(true);
    try {
      const res = await callApi('/api/rag/docs/ingest', {
        method: 'POST',
        body: JSON.stringify({
          title,
          sourceUrl,
          publishedDate,
          trustScore,
          contentText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر فهرسة المستند.');
      setIngestFeedback(
        `تمت الفهرسة: ${data.inserted ?? 0} مقطع جديد · تم تخطي ${data.duplicatesSkipped ?? 0} مقطع مكرر (SHA-256).`
      );
      setTitle('');
      setSourceUrl('');
      setContentText('');
      await loadChunks();
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : 'حدث خطأ أثناء الفهرسة.');
    } finally {
      setIngesting(false);
    }
  };

  const handleDeleteChunk = async (id: string) => {
    const res = await callApi(`/api/rag/docs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setChunks((prev) => prev.filter((c) => c.id !== id));
    }
  };

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryText.trim()) return;
    setQueryError(null);
    setQuerying(true);
    try {
      const res = await callApi('/api/rag/query', {
        method: 'POST',
        body: JSON.stringify({ query: queryText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تنفيذ الاستعلام المعرفي.');
      setQueryResult(data as RagQueryResponse);
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : 'تعذر تنفيذ البحث.');
    } finally {
      setQuerying(false);
    }
  };

  const loadSampleCorpus = () => {
    setTitle('سياسة البنية السحابية وضمان الجودة SASA 2026');
    setSourceUrl('https://docs.sasamind.internal/architecture-2026');
    setPublishedDate('2026-06-15');
    setTrustScore(95);
    setContentText(
      'تعتمد منصة SasaMind AI في طبقة البيانات الدائمة على Cloud SQL PostgreSQL مع استعلامات محمية عبر Drizzle ORM وتشفير الملاحظات الحساسة باستخدام AES-256-GCM. الحد الافتراضي لمعدل الطلبات في بوابة API هو 120 طلب في الدقيقة لكل عنوان IP. يتم التوجيه الديناميكي بين نموذج gemini-3.5-flash-lite للمهام السريعة ونموذج gemini-4-hydrogen للتحليل البرمجي العميق. في حالة عدم كفاية الأدلة في قاعدة المعرفة، يعلن النظام ذلك صراحةً دون اختراع مصادر.'
    );
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 bg-white dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-500 font-semibold">
              <BookOpenCheck className="w-4 h-4" />
              <span>ADVANCED RAG ENGINE · BM25 + SHA-256 DEDUP + STSS</span>
            </div>
            <h1 className="text-lg md:text-xl font-bold">
              نظام المعرفة الموثق واسترجاع المصادر (RAG)
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              فهرسة المستندات وتقسيمها تلقائياً مع منع التكرار، كشف التناقضات الرقمية، وتوليد استشهادات مؤرخة ومقاسة الموثوقية.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            المقاطع المفهرسة: <strong className="text-slate-900 dark:text-white">{chunks.length}</strong>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Verified Retrieval Query + Citations */}
          <div className="lg:col-span-7 space-y-4">
            <form
              onSubmit={handleQuery}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4 space-y-3"
            >
              <label className="block text-xs font-bold">
                استعلام معرفي موثّق (لا يختلق إجابة عند نقص الأدلة)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="اسأل عن محتوى مستنداتك المفهرسة، مثل: ما هو حد معدل الطلبات في API؟"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={querying || !queryText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {querying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>استرجاع وتحقق</span>
                </button>
              </div>
              {queryError && (
                <div className="text-xs text-red-500 border border-red-500/30 bg-red-500/10 rounded-lg px-3 py-2">
                  {queryError}
                </div>
              )}
            </form>

            {queryResult && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck
                      className={`w-4 h-4 ${
                        queryResult.sufficientEvidence ? 'text-emerald-500' : 'text-amber-500'
                      }`}
                    />
                    <span>
                      {queryResult.sufficientEvidence
                        ? 'إجابة مستندة إلى مصادر موثقة'
                        : 'عدم كفاية الأدلة — تفعيل حارس الامتناع'}
                    </span>
                  </div>
                  {queryResult.verification && (
                    <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      STSS Trust:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {queryResult.verification.trustScore}%
                      </strong>{' '}
                      · Risk: {queryResult.verification.riskLevel}
                    </div>
                  )}
                </div>

                <div className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{queryResult.answer}</ReactMarkdown>
                </div>

                {queryResult.contradictions.length > 0 && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-4 h-4" />
                      <span>تم رصد تعارض رقمي بين المصادر:</span>
                    </div>
                    {queryResult.contradictions.map((c, idx) => (
                      <div key={idx} className="text-[11px] text-slate-700 dark:text-slate-200">
                        • {c.sourceA} ({c.claimA}) مقابل {c.sourceB} ({c.claimB})
                      </div>
                    ))}
                  </div>
                )}

                {queryResult.citations.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      المصادر والاستشهادات المسترجعة ({queryResult.citations.length})
                    </div>
                    <div className="space-y-2">
                      {queryResult.citations.map((cit, i) => (
                        <div
                          key={cit.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-[11px] space-y-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">
                              [مصدر {i + 1}] {cit.title}
                            </span>
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              موثوقية {cit.trustScore}% · صلة {cit.relevanceScore} ·{' '}
                              {cit.publishedDate || 'غير مؤرخ'}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                            {cit.contentText}
                          </p>
                          {cit.sourceUrl && (
                            <a
                              href={cit.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-500 hover:underline font-mono"
                            >
                              <span>{cit.sourceUrl}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Stored Chunks Index */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <Database className="w-4 h-4 text-blue-500" />
                  <span>فهرس المقاطع المخزنة في PostgreSQL</span>
                </div>
                {loadingDocs && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
              </div>

              {chunks.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  لا توجد مستندات مفهرسة بعد. أضف مستنداً من النموذج المجاور أو جرّب النموذج الجاهز.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {chunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-3 text-[11px]"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="font-bold truncate">
                          {chunk.title}{' '}
                          <span className="font-mono text-slate-400">#{chunk.chunkIndex + 1}</span>
                        </div>
                        <div className="font-mono tabular-nums text-slate-400">
                          موثوقية {chunk.trustScore}% · {chunk.publishedDate || 'بدون تاريخ'} ·{' '}
                          {chunk.contentHash.slice(0, 10)}
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-2">
                          {chunk.contentText}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteChunk(chunk.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer shrink-0"
                        title="حذف المقطع"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Document Ingestion Pipeline */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleIngest}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <FilePlus2 className="w-4 h-4 text-emerald-500" />
                  <span>إضافة وفهرسة مستند جديد</span>
                </div>
                <button
                  type="button"
                  onClick={loadSampleCorpus}
                  className="text-[11px] font-semibold sasa-accent-text hover:underline cursor-pointer"
                >
                  تعبئة مستند تجريبي
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1">عنوان المصدر / المستند</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: دليل أمن واجهات برمجة التطبيقات 2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium mb-1">تاريخ المصدر</label>
                  <input
                    type="date"
                    value={publishedDate}
                    onChange={(e) => setPublishedDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    درجة الموثوقية ({trustScore}%)
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={trustScore}
                    onChange={(e) => setTrustScore(Number(e.target.value))}
                    className="w-full mt-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1">
                  رابط المرجع (اختياري)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://example.com/spec"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] font-mono text-xs text-left focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium mb-1">
                  نص المستند (يُقسّم تلقائياً مع فحص STSS ومنع التكرار)
                </label>
                <textarea
                  required
                  rows={8}
                  value={contentText}
                  onChange={(e) => setContentText(e.target.value)}
                  placeholder="ألصق هنا الوثائق التقنية أو السياسات أو المواصفات المالية..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] text-xs leading-relaxed focus:outline-none focus:border-blue-500"
                />
              </div>

              {ingestError && (
                <div className="text-xs text-red-500 border border-red-500/30 bg-red-500/10 rounded-lg px-3 py-2">
                  {ingestError}
                </div>
              )}
              {ingestFeedback && (
                <div className="text-xs text-emerald-500 border border-emerald-500/30 bg-emerald-500/10 rounded-lg px-3 py-2">
                  {ingestFeedback}
                </div>
              )}

              <button
                type="submit"
                disabled={ingesting}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {ingesting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>تقطيع وفهرسة في قاعدة المعرفة</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
