import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Film,
  GraduationCap,
  Loader2,
  Pause,
  Play,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { SavedCreation } from '../types/sasa';
import { apiFetch } from '../lib/firebase';

interface TutorialStep {
  stepNumber: number;
  lineRange: string;
  codeSlice: string;
  title: string;
  explanation: string;
  spokenNarration: string;
  keyTakeaway: string;
}

interface RecapQuiz {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

interface TutorialCourse {
  title: string;
  summary: string;
  steps: TutorialStep[];
  recapQuiz: RecapQuiz;
}

interface CodeTutorialWorkspaceProps {
  creations: SavedCreation[];
}

const SAMPLE_TUTORIAL_CODE = `async function fetchUserOrders(userId) {
  if (!userId) {
    throw new Error('معرّف المستخدم مطلوب');
  }
  const response = await fetch('/api/orders?userId=' + encodeURIComponent(userId));
  if (!response.ok) {
    return [];
  }
  const orders = await response.json();
  return orders.filter((order) => order.status === 'paid');
}`;

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export const CodeTutorialWorkspace: React.FC<CodeTutorialWorkspaceProps> = ({ creations }) => {
  const [code, setCode] = useState(SAMPLE_TUTORIAL_CODE);
  const [language, setLanguage] = useState('javascript');
  const [audienceLevel, setAudienceLevel] = useState<'beginner' | 'intermediate' | 'senior'>('intermediate');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [course, setCourse] = useState<TutorialCourse | null>(null);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoWalkthrough, setAutoWalkthrough] = useState(false);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const walkthroughAbortRef = useRef(false);

  const codeCreations = useMemo(
    () => creations.filter((c) => c.type === 'code' || c.type === 'app'),
    [creations]
  );

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      walkthroughAbortRef.current = true;
    };
  }, []);

  const stopNarration = () => {
    walkthroughAbortRef.current = true;
    setAutoWalkthrough(false);
    setIsSpeaking(false);
    audioRef.current?.pause();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const handleGenerateTutorial = async () => {
    if (!code.trim() || loading) return;
    stopNarration();
    setLoading(true);
    setError(null);
    setSelectedQuizIdx(null);
    try {
      const res = await apiFetch('/api/code/tutorial', {
        method: 'POST',
        body: JSON.stringify({ code, language, audienceLevel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الدرس التعليمي.');
      setCourse(data as TutorialCourse);
      setActiveStepIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء توليد الشرح.');
    } finally {
      setLoading(false);
    }
  };

  const speakStepOnce = async (step: TutorialStep): Promise<void> => {
    setIsSpeaking(true);
    const narrationText = `${step.title}. ${step.spokenNarration}`;
    try {
      const res = await apiFetch('/api/audio/tts', {
        method: 'POST',
        body: JSON.stringify({
          text: narrationText.slice(0, 1000),
          voiceName: 'Kore',
          style: 'Clear warm Arabic coding instructor explaining step by step',
        }),
      });
      const data = await res.json();
      if (res.ok && data.audioDataUrl) {
        await new Promise<void>((resolve) => {
          audioRef.current?.pause();
          const audio = new Audio(data.audioDataUrl);
          audioRef.current = audio;
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          audio.play().catch(() => resolve());
        });
        setIsSpeaking(false);
        return;
      }
    } catch {
      // fall back to browser speechSynthesis
    }

    await new Promise<void>((resolve) => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(narrationText);
        utter.lang = 'ar-EG';
        utter.rate = 0.96;
        utter.onend = () => resolve();
        utter.onerror = () => resolve();
        window.speechSynthesis.speak(utter);
      } else {
        setTimeout(resolve, 1800);
      }
    });
    setIsSpeaking(false);
  };

  const handlePlayAllWalkthrough = async () => {
    if (!course?.steps?.length) return;
    if (autoWalkthrough) {
      stopNarration();
      return;
    }
    walkthroughAbortRef.current = false;
    setAutoWalkthrough(true);
    for (let i = activeStepIdx; i < course.steps.length; i++) {
      if (walkthroughAbortRef.current) break;
      setActiveStepIdx(i);
      await speakStepOnce(course.steps[i]);
    }
    setAutoWalkthrough(false);
  };

  const handleExportTutorialVideo = async () => {
    if (!course?.steps?.length || exportingVideo) return;
    setExportingVideo(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1280;
      canvas.height = 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      const stream = canvas.captureStream(24);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });

      recorder.start();

      const drawSlide = (step: TutorialStep, progressRatio: number) => {
        ctx.fillStyle = '#0B0E14';
        ctx.fillRect(0, 0, 1280, 720);

        ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(28, 28, 1224, 664);

        ctx.fillStyle = '#F59E0B';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('SasaMind AI · Code Tutorial Studio', 56, 72);

        ctx.fillStyle = '#94A3B8';
        ctx.textAlign = 'right';
        ctx.fillText(
          `خطوة ${step.stepNumber} من ${course.steps.length} · ${step.lineRange}`,
          1224,
          72
        );

        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(step.title, 1224, 134);

        // Code box
        ctx.fillStyle = '#131720';
        ctx.fillRect(56, 170, 1168, 240);
        ctx.strokeStyle = '#1E293B';
        ctx.strokeRect(56, 170, 1168, 240);

        ctx.fillStyle = '#34D399';
        ctx.font = '20px monospace';
        ctx.textAlign = 'left';
        const codeLines = step.codeSlice.split(/\r?\n/).slice(0, 8);
        codeLines.forEach((line, li) => {
          ctx.fillText(line.slice(0, 92), 80, 212 + li * 26);
        });

        // Arabic narration box
        ctx.fillStyle = '#E2E8F0';
        ctx.font = '26px sans-serif';
        ctx.textAlign = 'right';
        const narrLines = wrapCanvasText(ctx, step.spokenNarration, 1140).slice(0, 4);
        narrLines.forEach((nl, ni) => {
          ctx.fillText(nl, 1210, 476 + ni * 38);
        });

        // Key takeaway
        ctx.fillStyle = '#FBBF24';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(`الخلاصة: ${step.keyTakeaway.slice(0, 80)}`, 1210, 650);

        // Progress bar
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(56, 678, 1168, 6);
        ctx.fillStyle = '#10B981';
        ctx.fillRect(56, 678, Math.round(1168 * progressRatio), 6);
      };

      const totalSteps = course.steps.length;
      for (let i = 0; i < totalSteps; i++) {
        const step = course.steps[i];
        const framesPerStep = 30;
        for (let f = 0; f < framesPerStep; f++) {
          const overall = (i + f / framesPerStep) / totalSteps;
          drawSlide(step, overall);
          await new Promise((r) => setTimeout(r, 70));
        }
      }

      recorder.stop();
      const webmBlob = await donePromise;
      const url = URL.createObjectURL(webmBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sasamind-tutorial-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setError('تعذر تصدير الفيديو في هذا المتصفح.');
    } finally {
      setExportingVideo(false);
    }
  };

  const activeStep = course?.steps?.[activeStepIdx];

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <GraduationCap className="w-6 h-6 sasa-accent-text shrink-0" />
              <span>محوّل الكود إلى شرح صوتي وفيديو تعليمي</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
              يحوّل أي كود برمجي إلى درس مشروح خطوة بخطوة مع قراءة صوتية عربية، اختبار فهم، وتصدير فيديو تعليمي.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Code Source */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  مستوى الشرح
                </label>
                <select
                  value={audienceLevel}
                  onChange={(e) => setAudienceLevel(e.target.value as 'beginner' | 'intermediate' | 'senior')}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="beginner">مبتدئ — شرح مبسط جداً</option>
                  <option value="intermediate">متوسط — خطوة بخطوة</option>
                  <option value="senior">متقدم — معمارية وأداء</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  استيراد مشروع محفوظ
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const found = codeCreations.find((c) => c.id === e.target.value);
                    if (!found) return;
                    const loaded =
                      found.code || found.files?.map((f) => f.content).join('\n\n') || '';
                    if (loaded) {
                      setCode(loaded);
                      if (found.language) setLanguage(found.language);
                      setCourse(null);
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">مشاريعك ({codeCreations.length})</option>
                  {codeCreations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                الكود المراد شرحه
              </label>
              <textarea
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                rows={13}
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs font-mono text-slate-900 dark:text-slate-100 resize-y leading-relaxed"
              />
            </div>

            {error && (
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-500">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerateTutorial}
              disabled={loading || !code.trim()}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري إعداد الدرس التفاعلي...</span>
                </>
              ) : (
                <>
                  <GraduationCap className="w-4 h-4" />
                  <span>تحويل الكود إلى دليل تعليمي وصوتي</span>
                </>
              )}
            </button>
          </div>

          {/* Interactive Lesson Player */}
          <div className="lg:col-span-7 space-y-4">
            {!course && !loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-[#131720]/50 p-6 flex flex-col items-center justify-center text-center space-y-2">
                <Film className="w-8 h-8 text-slate-400" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  استوديو المدرب الشخصي لشرح الكود جاهز
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  ستتمكن من التنقل بين كل مقطع، الاستماع للشرح الصوتي العربي، وحفظ الدرس كفيديو WebM.
                </p>
              </div>
            )}

            {loading && (
              <div className="h-full min-h-[380px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin sasa-accent-text" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  جاري تقسيم الكود إلى خطوات تعليمية وصياغة الشرح الصوتي...
                </p>
              </div>
            )}

            {course && !loading && (
              <>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        {course.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {course.summary}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handlePlayAllWalkthrough}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg sasa-accent-bg text-white text-xs font-semibold cursor-pointer"
                      >
                        {autoWalkthrough ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        <span>{autoWalkthrough ? 'إيقاف الدرس' : 'تشغيل الشرح الصوتي الكامل'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleExportTutorialVideo}
                        disabled={exportingVideo}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        {exportingVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                        <span>{exportingVideo ? 'جاري تسجيل الفيديو...' : 'تصدير فيديو WebM'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Step Selector Tabs */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {course.steps.map((s, idx) => (
                      <button
                        key={s.stepNumber}
                        type="button"
                        onClick={() => {
                          stopNarration();
                          setActiveStepIdx(idx);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                          idx === activeStepIdx
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : 'bg-slate-100 dark:bg-[#0E1117] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                        }`}
                      >
                        خطوة {s.stepNumber}
                      </button>
                    ))}
                  </div>
                </div>

                {activeStep && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-mono text-slate-400">
                          خطوة {activeStep.stepNumber} من {course.steps.length} · {activeStep.lineRange}
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                          {activeStep.title}
                        </h3>
                      </div>

                      <button
                        type="button"
                        onClick={() => (isSpeaking ? stopNarration() : speakStepOnce(activeStep))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {isSpeaking ? <Pause className="w-3.5 h-3.5 text-amber-500" /> : <Volume2 className="w-3.5 h-3.5 sasa-accent-text" />}
                        <span>{isSpeaking ? 'إيقاف الصوت' : 'اسمع شرح هذه الخطوة'}</span>
                      </button>
                    </div>

                    <pre
                      dir="ltr"
                      className="p-3.5 rounded-xl bg-slate-950 text-emerald-300 text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800"
                    >
                      {activeStep.codeSlice}
                    </pre>

                    <div className="space-y-2 text-xs leading-relaxed">
                      <p className="text-slate-700 dark:text-slate-200">{activeStep.explanation}</p>
                      <p className="text-amber-600 dark:text-amber-400 font-medium">
                        الخلاصة السريعة: {activeStep.keyTakeaway}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                      <button
                        type="button"
                        disabled={activeStepIdx === 0}
                        onClick={() => {
                          stopNarration();
                          setActiveStepIdx((i) => Math.max(0, i - 1));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                        <span>السابق</span>
                      </button>
                      <button
                        type="button"
                        disabled={activeStepIdx >= course.steps.length - 1}
                        onClick={() => {
                          stopNarration();
                          setActiveStepIdx((i) => Math.min(course.steps.length - 1, i + 1));
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs disabled:opacity-40 cursor-pointer"
                      >
                        <span>التالي</span>
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {course.recapQuiz && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      اختبر فهمك للدرس: {course.recapQuiz.question}
                    </div>
                    <div className="space-y-1.5">
                      {course.recapQuiz.options?.map((opt, idx) => {
                        const isPicked = selectedQuizIdx === idx;
                        const isCorrect = idx === course.recapQuiz.correctIndex;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setSelectedQuizIdx(idx)}
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              selectedQuizIdx === null
                                ? 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                                : isCorrect
                                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : isPicked
                                    ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-300'
                                    : 'border-slate-200 dark:border-slate-800 opacity-60'
                            }`}
                          >
                            <span>{opt}</span>
                            {selectedQuizIdx !== null && isCorrect && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            )}
                            {selectedQuizIdx !== null && isPicked && !isCorrect && (
                              <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    {selectedQuizIdx !== null && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {course.recapQuiz.explanation}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
