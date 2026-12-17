import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';

interface AIKnowledgeHubProps {
  onAskSasa: (prompt: string, targetWorkspace?: 'chat' | 'code' | 'images' | 'videos') => void;
}

type TopicCategory = 'all' | 'architecture' | 'multimodal' | 'engineering' | 'safety';

interface AITopic {
  id: string;
  category: Exclude<TopicCategory, 'all'>;
  title: string;
  englishName: string;
  summary: string;
  keyConcepts: string[];
  practicalUse: string;
  deepPrompt: string;
  targetWorkspace?: 'chat' | 'code' | 'images' | 'videos';
}

const AI_TOPICS: AITopic[] = [
  {
    id: 'transformers-llm',
    category: 'architecture',
    title: 'النماذج اللغوية الكبيرة والمحولات',
    englishName: 'LLMs & Transformer Architecture',
    summary:
      'العمود الفقري للذكاء الاصطناعي الحديث؛ تعتمد على آلية الانتباه الذاتي (Self-Attention) لفهم العلاقات السياقية بين الكلمات والرموز عبر نوافذ سياق ضخمة.',
    keyConcepts: [
      'Self-Attention & Multi-Head Attention',
      'Tokenization & Context Window',
      'Mixture of Experts (MoE)',
      'KV Cache & Quantization (INT8 / FP8)',
    ],
    practicalUse: 'فهم النصوص، التلخيص، الترجمة، كتابة الأكواد، وبناء المساعدين الأذكياء.',
    deepPrompt:
      'اشرح لي بتفصيل علمي مبسط كيف تعمل معمارية Transformers وآلية Self-Attention وMixture of Experts، مع مثال رقمي يوضح كيف يتنبأ النموذج بالكلمة التالية.',
  },
  {
    id: 'reasoning-cot',
    category: 'architecture',
    title: 'الاستدلال العميق والتفكير المتسلسل',
    englishName: 'Test-Time Compute & Chain-of-Thought',
    summary:
      'تقنية تسمح للنماذج بتخصيص وقت حوسبة إضافي قبل الإجابة لتفكيك المسائل المعقدة، التحقق من الفرضيات، واكتشاف الأخطاء المنطقية ذاتياً.',
    keyConcepts: [
      'Chain-of-Thought (CoT)',
      'Test-Time Scaling',
      'Tree of Thoughts & Self-Consistency',
      'Thinking Budgets & Levels',
    ],
    practicalUse: 'الرياضيات المتقدمة، تصحيح الأخطاء البرمجية المعقدة، والتخطيط الاستراتيجي.',
    deepPrompt:
      'اشرح الفرق بين النماذج السريعة ونماذج الاستدلال العميق (Reasoning Models)، وكيف يعمل Test-Time Compute في تحسين دقة البرمجة والرياضيات.',
  },
  {
    id: 'diffusion-vision',
    category: 'multimodal',
    title: 'توليد الصور ونماذج الانتشار الكامن',
    englishName: 'Latent Diffusion & Multimodal Vision',
    summary:
      'تحويل الوصف النصي إلى صور واقعية عبر إزالة الضوضاء تدريجياً داخل فضاء كامن مضغوط، مع توجيه دلالي يضمن تطابق العناصر والأسلوب.',
    keyConcepts: [
      'Latent Diffusion & Denoising U-Net / DiT',
      'CLIP & Cross-Attention Conditioning',
      'Classifier-Free Guidance (CFG)',
      'Inpainting, ControlNet & Image Editing',
    ],
    practicalUse: 'تصميم المنتجات، الإعلانات، الرسوم التوضيحية، وتعديل الصور بالذكاء الاصطناعي.',
    deepPrompt:
      'اشرح كيف تنشئ نماذج الذكاء الاصطناعي الصور من الصفر باستخدام Diffusion Transformers، وما دور Cross-Attention في ربط النص بالصورة.',
  },
  {
    id: 'video-synthesis',
    category: 'multimodal',
    title: 'توليد الفيديو والفيزياء البصرية',
    englishName: 'Spatiotemporal Video Generation',
    summary:
      'دمج الانتباه المكاني والزماني لتوليد إطارات متسقة زمنياً تحاكي حركة الكاميرا والإضاءة والفيزياء الواقعية من نص أو صورة.',
    keyConcepts: [
      'Spatiotemporal Attention',
      '3D Variational Autoencoders (3D VAE)',
      'Image-to-Video Keyframe Interpolation',
      'Temporal Consistency & Camera Control',
    ],
    practicalUse: 'إنتاج الإعلانات السريعة، تحريك التصاميم الثابتة، وتمديد المشاهد السينمائية.',
    deepPrompt:
      'ما التحديات الهندسية في توليد الفيديو بالذكاء الاصطناعي مقارنة بالصور الثابتة، وكيف تحافظ النماذج الحديثة على ثبات الشخصيات والحركة؟',
  },
  {
    id: 'ai-agents',
    category: 'engineering',
    title: 'الوكلاء الذكيون واستدعاء الأدوات',
    englishName: 'Autonomous AI Agents & Tool Calling',
    summary:
      'تحويل النموذج من مجيب سلبي إلى وكيل قادر على التخطيط، استدعاء واجهات البرمجة، البحث في الويب، وتنفيذ مهام متعددة الخطوات.',
    keyConcepts: [
      'ReAct Loop (Reason + Act)',
      'Function Calling & Structured Schemas',
      'Short-Term & Long-Term Agent Memory',
      'Multi-Agent Orchestration',
    ],
    practicalUse: 'أتمتة سير العمل، تحليل البيانات الحية، وخدمة العملاء المتكاملة.',
    deepPrompt:
      'صمّم لي بنية معمارية متكاملة لوكيل ذكاء اصطناعي (AI Agent) يستخدم Function Calling والذاكرة لحل مهام حقيقية مع مثال عملي.',
  },
  {
    id: 'rag-embeddings',
    category: 'engineering',
    title: 'الاسترجاع المعزز والتضمينات المتجهة',
    englishName: 'RAG & Multimodal Vector Embeddings',
    summary:
      'ربط النموذج اللغوي بقاعدة معرفية خارجية محدثة عبر تحويل النصوص والصور إلى متجهات رقمية للبحث الدلالي وتقليل الهلوسة.',
    keyConcepts: [
      'Dense Vector Embeddings & Cosine Similarity',
      'Semantic Chunking & Overlap',
      'Hybrid Search (BM25 + Vector) & Reranking',
      'Citation Grounding',
    ],
    practicalUse: 'محركات بحث الشركات، المساعدون القانونيون والطبيون، وقراءة المستندات الخاصة.',
    deepPrompt:
      'اشرح خطوات بناء نظام RAG احترافي في بيئة الإنتاج، وكيف نجمع بين البحث الدلالي والبحث بالكلمات المفتاحية مع إعادة الترتيب (Reranking).',
  },
  {
    id: 'prompt-engineering',
    category: 'engineering',
    title: 'هندسة الأوامر وبناء المخرجات المهيكلة',
    englishName: 'Prompt Engineering & Structured Outputs',
    summary:
      'فن صياغة التعليمات والسياق والقيود للحصول على نتائج متسقة وعالية الدقة، مع فرض قوالب JSON صارمة للتكامل البرمجي.',
    keyConcepts: [
      'Zero-Shot vs Few-Shot Learning',
      'System Instructions & Role Framing',
      'JSON Schema Enforcement',
      'Task Decomposition & Self-Critique',
    ],
    practicalUse: 'رفع جودة أي تطبيق ذكاء اصطناعي دون إعادة تدريب النموذج.',
    deepPrompt:
      'قدّم لي دليلاً عملياً شاملاً لأهم تقنيات هندسة الأوامر الاحترافية (Few-Shot، التفكيك، والتحقق الذاتي) مع أمثلة قبل وبعد التحسين.',
  },
  {
    id: 'finetuning-rlhf',
    category: 'architecture',
    title: 'التدريب والضبط الدقيق ومواءمة السلوك',
    englishName: 'Fine-Tuning, LoRA & RLHF / DPO',
    summary:
      'تخصيص النماذج لمجالات محددة وتقليل تكلفتها عبر تقنيات الضبط الفعال للمعاملات ومواءمة الإجابات مع تفضيلات البشر.',
    keyConcepts: [
      'Supervised Fine-Tuning (SFT)',
      'LoRA & QLoRA Adapters',
      'RLHF & Direct Preference Optimization (DPO)',
      'Synthetic Data & Benchmark Evals',
    ],
    practicalUse: 'تدريب نماذج متخصصة في اللهجات العربية أو القطاعات الطبية والقانونية.',
    deepPrompt:
      'متى نستخدم هندسة الأوامر، ومتى نستخدم RAG، ومتى نحتاج إلى Fine-Tuning باستخدام LoRA؟ اعقد مقارنة عملية بالتكلفة والدقة.',
  },
  {
    id: 'speech-music-ai',
    category: 'multimodal',
    title: 'الذكاء الصوتي وتأليف الموسيقى العصبي',
    englishName: 'Neural TTS, ASR & Generative Music',
    summary:
      'نمذجة الموجات الصوتية عبر رموز صوتية عصبية لتحويل النص إلى كلام طبيعي متعدد النبرات، وتفريغ الكلام، وتأليف المقطوعات الموسيقية.',
    keyConcepts: [
      'Neural Audio Codecs & Acoustic Tokens',
      'Automatic Speech Recognition (ASR / Conformer)',
      'Prosody, Backchanneling & Multi-Speaker TTS',
      'Latent Audio Diffusion for Music',
    ],
    practicalUse: 'الكتب الصوتية، البودكاست الآلي، الدبلجة، وتفريغ الاجتماعات.',
    deepPrompt:
      'كيف تحول نماذج TTS الحديثة النص إلى صوت بشري بنبرات وعواطف طبيعية، وكيف تعمل نماذج تفريغ الصوت متعددة اللغات؟',
  },
  {
    id: 'ai-safety-ethics',
    category: 'safety',
    title: 'أمان الذكاء الاصطناعي والحوكمة الرقمية',
    englishName: 'AI Safety, Prompt Defense & Watermarking',
    summary:
      'حماية الأنظمة الذكية من اختراق الأوامر، كشف التحيزات، حماية خصوصية البيانات، ووضع علامات مائية غير مرئية للمحتوى المولّد.',
    keyConcepts: [
      'Prompt Injection & Jailbreak Defense',
      'Hallucination Mitigation & Grounding',
      'Digital Watermarking (SynthID)',
      'Red Teaming & Guardrails',
    ],
    practicalUse: 'تأمين تطبيقات الذكاء الاصطناعي المؤسسية وبناء منتجات موثوقة.',
    deepPrompt:
      'ما أخطر الثغرات الأمنية في تطبيقات النماذج اللغوية مثل Prompt Injection وتسريب البيانات، وكيف نحصّن تطبيقاتنا ضدها؟',
  },
];

const COMPARISON_MATRIX = [
  {
    task: 'تحليل مستندات الشركة المحدثة',
    bestApproach: 'RAG + Vector Embeddings',
    reason: 'يضمن دقة المعلومات المحدثة بدون إعادة تدريب مكلفة.',
  },
  {
    task: 'توحيد أسلوب كتابة ونبرة العلامة التجارية',
    bestApproach: 'Few-Shot Prompting أو LoRA Fine-Tuning',
    reason: 'يعلّم النموذج النمط الأسلوبي والأمثلة الدقيقة.',
  },
  {
    task: 'حل مسائل برمجية ومعمارية معقدة',
    bestApproach: 'Reasoning Model (Thinking High/XHigh)',
    reason: 'يفحص الحالات الحدية ويخطط قبل كتابة الحل.',
  },
  {
    task: 'تنفيذ مهام تتطلب بحثاً حياً وحسابات',
    bestApproach: 'AI Agent + Search / Function Calling',
    reason: 'يجمع بين المعرفة الفورية والأدوات الخارجية.',
  },
];

export const AIKnowledgeHub: React.FC<AIKnowledgeHubProps> = ({ onAskSasa }) => {
  const [category, setCategory] = useState<TopicCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Prompt Enhancer Tool state
  const [rawIdea, setRawIdea] = useState('');
  const [enhanceTarget, setEnhanceTarget] = useState<
    'chat' | 'code' | 'image' | 'video' | 'music'
  >('chat');
  const [enhancedResult, setEnhancedResult] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const filteredTopics = AI_TOPICS.filter((topic) => {
    const matchCategory = category === 'all' || topic.category === category;
    const q = searchQuery.trim().toLowerCase();
    const matchSearch =
      !q ||
      topic.title.toLowerCase().includes(q) ||
      topic.englishName.toLowerCase().includes(q) ||
      topic.summary.toLowerCase().includes(q) ||
      topic.keyConcepts.some((k) => k.toLowerCase().includes(q));
    return matchCategory && matchSearch;
  });

  const handleEnhance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawIdea.trim() || isEnhancing) return;
    setIsEnhancing(true);
    setEnhanceError(null);
    try {
      const res = await fetch('/api/prompt/enhance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: rawIdea.trim(), target: enhanceTarget }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحسين البرومبت.');
      setEnhancedResult(data.enhanced || '');
    } catch (err) {
      setEnhanceError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء تحسين الوصف.'
      );
    } finally {
      setIsEnhancing(false);
    }
  };

  const handleCopyEnhanced = async () => {
    if (!enhancedResult) return;
    try {
      await navigator.clipboard.writeText(enhancedResult);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header & Search */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-600 dark:text-blue-400 mb-2">
              <BookOpen className="w-4 h-4" />
              <span>مرجع تفاعلي متكامل</span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white text-balance">
              موسوعة ومختبر علوم الذكاء الاصطناعي
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
              تصفّح المفاهيم الأساسية والمتقدمة في الذكاء الاصطناعي الحديث، واطلب من صاصا شرح أي موضوع بالتفصيل أو حسّن أوامرك (Prompts) فوراً.
            </p>
          </div>

          <div className="relative w-full md:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن مفهوم (RAG, LoRA, Diffusion)..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#121721] pr-10 pl-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Interactive Prompt Enhancer Tool */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                مُحسِّن الأوامر الذكي (Prompt Engineer)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                اكتب فكرة بسيطة وسيحوّلها صاصا إلى أمر احترافي دقيق يناسب الهدف المطلوب.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14]">
              {(
                [
                  { id: 'chat', label: 'سؤال وبحث' },
                  { id: 'code', label: 'برمجة' },
                  { id: 'image', label: 'صور' },
                  { id: 'video', label: 'فيديو' },
                  { id: 'music', label: 'موسيقى' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEnhanceTarget(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    enhanceTarget === t.id
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleEnhance} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={rawIdea}
              onChange={(e) => setRawIdea(e.target.value)}
              placeholder="مثال: صمم لي متجر إلكتروني، أو أريد صورة رائد فضاء في القاهرة..."
              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] px-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!rawIdea.trim() || isEnhancing}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isEnhancing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>تحسين الأمر</span>
            </button>
          </form>

          {enhanceError && (
            <p className="mt-3 text-xs text-red-600 dark:text-red-400">{enhanceError}</p>
          )}

          {enhancedResult && (
            <div className="mt-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0E14] space-y-3">
              <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {enhancedResult}
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCopyEnhanced}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ الأمر</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onAskSasa(
                      enhancedResult,
                      enhanceTarget === 'code'
                        ? 'code'
                        : enhanceTarget === 'image'
                          ? 'images'
                          : enhanceTarget === 'video'
                            ? 'videos'
                            : 'chat'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <span>تجربة مع صاصا</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-[#121721] border border-slate-200 dark:border-slate-800 w-fit">
          {(
            [
              { id: 'all', label: 'جميع المجالات' },
              { id: 'architecture', label: 'البنية والتدريب' },
              { id: 'multimodal', label: 'الصور والفيديو والصوت' },
              { id: 'engineering', label: 'الوكلاء و RAG والأوامر' },
              { id: 'safety', label: 'الأمان والحوكمة' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                category === tab.id
                  ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Topics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTopics.map((topic, index) => (
            <article
              key={topic.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span className="font-mono tabular-nums">
                    {String(index + 1).padStart(2, '0')} · {topic.englishName}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {topic.title}
                </h3>
                <p className="mt-2 text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {topic.summary}
                </p>

                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    المفاهيم الأساسية
                  </div>
                  <div
                    dir="ltr"
                    className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-700 dark:text-slate-300"
                  >
                    {topic.keyConcepts.map((kc, kIdx) => (
                      <React.Fragment key={kc}>
                        <span>{kc}</span>
                        {kIdx < topic.keyConcepts.length - 1 && (
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                <div className="mt-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    التطبيق العملي:{' '}
                  </span>
                  {topic.practicalUse}
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  type="button"
                  onClick={() => onAskSasa(topic.deepPrompt, 'chat')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600/10 hover:bg-blue-600 text-blue-600 dark:text-blue-400 hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>اسأل صاصا بعمق</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>

        {/* Decision Matrix Table */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              دليل اختيار التقنية المناسبة في مشاريع الذكاء الاصطناعي
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs md:text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-[#0B0E14] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <th className="px-5 py-3 font-semibold">المهمة المطلوبة</th>
                  <th className="px-5 py-3 font-semibold">التقنية الأنسب</th>
                  <th className="px-5 py-3 font-semibold">السبب الهندسي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {COMPARISON_MATRIX.map((row) => (
                  <tr
                    key={row.task}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.task}
                    </td>
                    <td
                      dir="ltr"
                      className="px-5 py-3.5 font-mono text-xs text-blue-600 dark:text-blue-400 text-right"
                    >
                      {row.bestApproach}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                      {row.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
