import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  Download,
  FileText,
  GitBranch,
  ListTree,
  Loader2,
  MessageSquare,
  Network,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SavedCreation } from '../types/sasa';

interface MindMapChild {
  id: string;
  title: string;
  details: string;
  priority: 'core' | 'secondary' | string;
  subItems: string[];
}

interface MindMapBranch {
  id: string;
  title: string;
  category: string;
  colorKey: string;
  summary: string;
  children: MindMapChild[];
}

interface MindMapData {
  title: string;
  summary: string;
  branches: MindMapBranch[];
}

interface MindMapWorkspaceProps {
  onSaveCreation: (creation: SavedCreation) => Promise<void>;
  onBuildInChat: (promptText: string) => void;
}

const BRANCH_COLORS: Record<string, { stroke: string; fill: string; text: string }> = {
  blue: { stroke: '#3b82f6', fill: '#1e3a8a', text: '#dbeafe' },
  emerald: { stroke: '#10b981', fill: '#064e3b', text: '#d1fae5' },
  violet: { stroke: '#8b5cf6', fill: '#4c1d95', text: '#ede9fe' },
  amber: { stroke: '#f59e0b', fill: '#78350f', text: '#fef3c7' },
  rose: { stroke: '#f43f5e', fill: '#881337', text: '#ffe4e6' },
  cyan: { stroke: '#06b6d4', fill: '#164e63', text: '#cffafe' },
};

const COLOR_KEYS = ['blue', 'emerald', 'violet', 'amber', 'rose', 'cyan'];

const SAMPLE_SOURCES = [
  {
    label: 'منصة توصيل وطلبات',
    text: 'فكرة مشروع بناء منصة متكاملة لتوصيل الطلبات السريعة: تتضمن تطبيق عملاء للطلب وتتبع السائق لحظياً على الخريطة، تطبيق سائقين لقبول الطلبات وإدارة الأرباح والمحفظة، ولوحة تحكم للمتاجر والمطاعم لتحديث القوائم وحالة الطلب. النظام يحتاج إلى بوابة دفع إلكتروني، إشعارات فورية WebSockets، قاعدة بيانات PostgreSQL للطلبات، وذاكرة تخزين مؤقت Redis لتحديد أقرب سائق متاح.',
  },
  {
    label: 'منصة تعليمية تفاعلية',
    text: 'مخطط منصة تعليم إلكتروني متقدمة: تشمل حسابات الطلاب والمدربين، بث الدروس المسجلة والمباشرة، اختبارات ذكية تلقائية مع شهادات موثقة، منتدى أسئلة للطلاب، نظام اشتراكات شهرية وكوبونات خصم، ولوحة تحليلات لمتابعة نسب الإكمال ومعدلات التفاعل لكل دورة.',
  },
  {
    label: 'مقال هندسة وكلاء الذكاء',
    text: 'تعتمد أنظمة وكلاء الذكاء الاصطناعي الحديثة على أربعة ركائز أساسية: أولاً الذاكرة القصيرة وطويلة المدى لاسترجاع سياق المستخدم (RAG + Vector Embeddings)، ثانياً التخطيط وتقسيم المهام المعقدة إلى خطوات صغيرة قابلة للتحقق، ثالثاً استدعاء الأدوات الخارجية وواجهات البرمجة بأمان عبر فحص المدخلات والصلاحيات، ورابعاً طبقة التقييم المستمر لقياس دقة الإجابات ومنع الهلوسة قبل تسليم النتيجة النهائية.',
  },
];

function wrapLabel(text: string, maxChars = 22): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxChars);
    }
    if (lines.length >= 2) break;
  }
  if (current && lines.length < 2) lines.push(current);
  return lines.length > 0 ? lines : [text.slice(0, maxChars)];
}

export const MindMapWorkspace: React.FC<MindMapWorkspaceProps> = ({
  onSaveCreation,
  onBuildInChat,
}) => {
  const [sourceText, setSourceText] = useState(SAMPLE_SOURCES[0].text);
  const [detailLevel, setDetailLevel] = useState<'compact' | 'balanced' | 'developer'>('developer');
  const [viewMode, setViewMode] = useState<'visual' | 'outline'>('visual');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [mindMap, setMindMap] = useState<MindMapData | null>(null);

  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [selectedNode, setSelectedNode] = useState<{
    kind: 'root' | 'branch' | 'child';
    title: string;
    subtitle?: string;
    details: string;
    subItems?: string[];
  } | null>(null);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const [savedOk, setSavedOk] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const handleGenerate = async () => {
    if (!sourceText.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/mindmap/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceText, detailLevel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الخريطة الذهنية.');
      const nextMap = data as MindMapData;
      setMindMap(nextMap);
      setCollapsedIds({});
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setSelectedNode({
        kind: 'root',
        title: nextMap.title,
        subtitle: `${(nextMap.branches || []).length} فروع رئيسية`,
        details: nextMap.summary,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر توليد الخريطة الذهنية.');
    } finally {
      setBusy(false);
    }
  };

  // Compute clean tree coordinates inside SVG (Right-to-Left flow: Root on right, branches middle, leaves left)
  const layout = useMemo(() => {
    if (!mindMap || !Array.isArray(mindMap.branches)) return null;

    const branches = mindMap.branches;
    const leafGap = 68;
    const branchGap = 28;
    const leafW = 210;
    const leafH = 48;
    const branchW = 190;
    const branchH = 54;
    const rootW = 210;
    const rootH = 66;

    // Calculate vertical spans per branch
    const branchHeights = branches.map((b) => {
      const visibleChildren = collapsedIds[b.id] ? 0 : (b.children || []).length;
      return Math.max(branchH + 16, visibleChildren * leafGap);
    });

    const totalH = Math.max(
      460,
      branchHeights.reduce((a, h) => a + h, 0) + Math.max(0, branches.length - 1) * branchGap + 80
    );
    const totalW = 1040;

    const rootX = totalW - rootW - 40;
    const rootY = totalH / 2 - rootH / 2;
    const branchX = 520;
    const leafX = 60;

    let cursorY = 40;
    const positionedBranches = branches.map((b, idx) => {
      const span = branchHeights[idx];
      const by = cursorY + span / 2 - branchH / 2;
      const children = collapsedIds[b.id] ? [] : b.children || [];
      const childStartY = cursorY + (span - children.length * leafGap) / 2 + (leafGap - leafH) / 2;
      const positionedChildren = children.map((c, cIdx) => ({
        ...c,
        x: leafX,
        y: childStartY + cIdx * leafGap,
        w: leafW,
        h: leafH,
      }));
      cursorY += span + branchGap;
      const palette =
        BRANCH_COLORS[b.colorKey] || BRANCH_COLORS[COLOR_KEYS[idx % COLOR_KEYS.length]];
      return {
        ...b,
        palette,
        x: branchX,
        y: by,
        w: branchW,
        h: branchH,
        positionedChildren,
      };
    });

    return {
      width: totalW,
      height: totalH,
      root: { x: rootX, y: rootY, w: rootW, h: rootH },
      branches: positionedBranches,
    };
  }, [mindMap, collapsedIds]);

  const exportMarkdown = () => {
    if (!mindMap) return;
    const md = [
      `# ${mindMap.title}`,
      '',
      mindMap.summary,
      '',
      ...(mindMap.branches || []).flatMap((b) => [
        `## ${b.title} (${b.category})`,
        b.summary,
        '',
        ...(b.children || []).flatMap((c) => [
          `- **${c.title}**: ${c.details}`,
          ...(c.subItems || []).map((sub) => `  - ${sub}`),
        ]),
        '',
      ]),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mindMap.title.replace(/\s+/g, '-').slice(0, 30) || 'mindmap'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportSvg = () => {
    if (!svgRef.current || !mindMap) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mindMap.title.replace(/\s+/g, '-').slice(0, 30) || 'mindmap'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveToGallery = async () => {
    if (!mindMap || !svgRef.current) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgRef.current);
    const dataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgStr)))}`;
    await onSaveCreation({
      id: crypto.randomUUID(),
      type: 'image',
      title: `خريطة ذهنية: ${mindMap.title}`,
      prompt: sourceText.slice(0, 200),
      dataUrl,
      mimeType: 'image/svg+xml',
      createdAt: Date.now(),
    });
    setSavedOk(true);
    setTimeout(() => setSavedOk(false), 1800);
  };

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Toolbar */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Network className="w-4 h-4 sasa-accent-text" />
            <span>محرك تحويل النصوص إلى خرائط ذهنية تفاعلية</span>
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            حوّل أي مقال طويل أو فكرة مشروع إلى خريطة بصرية منسقة لتبسيط المعمارية والمكونات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_SOURCES.map((sp) => (
            <button
              key={sp.label}
              type="button"
              onClick={() => {
                setSourceText(sp.text);
                setMindMap(null);
                setSelectedNode(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500/50 whitespace-nowrap cursor-pointer"
            >
              {sp.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Source Input Panel */}
        <div className="w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              المقال أو فكرة المشروع
            </label>
            <textarea
              rows={7}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="الصق مقالاً طويلاً، متطلبات عميل، أو وصف نظام برمجي معقد..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 leading-relaxed"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
              مستوى التفصيل البصري
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0B0E14] border border-slate-200 dark:border-slate-800 text-[11px]">
              {(
                [
                  { id: 'compact', label: 'مختصر' },
                  { id: 'balanced', label: 'متوازن' },
                  { id: 'developer', label: 'للمطورين' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDetailLevel(opt.id)}
                  className={`py-1.5 rounded-lg font-semibold cursor-pointer ${
                    detailLevel === opt.id
                      ? 'sasa-accent-bg text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || !sourceText.trim()}
            onClick={handleGenerate}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <GitBranch className="w-4 h-4" />}
            <span>توليد الخريطة الذهنية التفاعلية</span>
          </button>

          {/* Node Inspector */}
          {selectedNode && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141D] p-3.5 space-y-2">
              <div className="text-[11px] font-medium text-slate-400">
                {selectedNode.subtitle || 'تفاصيل العقدة المختارة'}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {selectedNode.title}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedNode.details}
              </p>
              {Array.isArray(selectedNode.subItems) && selectedNode.subItems.length > 0 && (
                <ul className="pt-2 border-t border-slate-200/70 dark:border-slate-800 space-y-1 text-[11px] text-slate-600 dark:text-slate-300 list-disc list-inside">
                  {selectedNode.subItems.map((it, i) => (
                    <li key={i}>{it}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Interactive Canvas / Outline Panel */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-slate-50 dark:bg-[#0B0E14]">
          {mindMap && (
            <div className="shrink-0 px-4 py-2.5 bg-white dark:bg-[#121721] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setViewMode('visual')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      viewMode === 'visual'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    <Network className="w-3 h-3" />
                    <span>الخريطة البصرية</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('outline')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                      viewMode === 'outline'
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    <ListTree className="w-3 h-3" />
                    <span>العرض الهيكلي</span>
                  </button>
                </div>

                {viewMode === 'visual' && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="تكبير"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="تصغير"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      title="إعادة التمركز"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={exportSvg}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>تنزيل SVG</span>
                </button>

                <button
                  type="button"
                  onClick={exportMarkdown}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Markdown</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveToGallery}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  {savedOk ? (
                    <Check className="w-3 h-3 text-emerald-500" />
                  ) : (
                    <BookmarkPlus className="w-3 h-3" />
                  )}
                  <span>{savedOk ? 'تم الحفظ' : 'حفظ بالمعرض'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onBuildInChat(
                      `ابني لي تطبيقاً أو خطة تنفيذية كاملة بناءً على هذه الخريطة الذهنية لمشروع "${mindMap.title}":\n${mindMap.branches
                        .map((b) => `- ${b.title}: ${b.children.map((c) => c.title).join('، ')}`)
                        .join('\n')}`
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg sasa-accent-bg text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                >
                  <MessageSquare className="w-3 h-3" />
                  <span>بناء المشروع بالمحادثة</span>
                </button>
              </div>
            </div>
          )}

          {!mindMap && !busy && (
            <div className="flex-1 flex flex-col items-center justify-center text-center max-w-md mx-auto p-6 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-200/70 dark:bg-slate-800/80 flex items-center justify-center">
                <Network className="w-6 h-6 sasa-accent-text" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                حوّل التعقيد إلى خريطة واضحة
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                أدخل وصف مشروعك أو الصق أي مقال طويل لتوليد شجرة ذهنية قابلة للنقر والطيّ والتصدير.
              </p>
            </div>
          )}

          {busy && (
            <div className="flex-1 flex items-center justify-center p-8">
              <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin sasa-accent-text" />
                <span>جاري استخراج المحاور وبناء العقد البصرية...</span>
              </div>
            </div>
          )}

          {mindMap && !busy && viewMode === 'visual' && layout && (
            <div
              className="flex-1 overflow-hidden relative cursor-grab active:cursor-grabbing select-none"
              onMouseDown={(e) => {
                dragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }}
              onMouseMove={(e) => {
                if (!dragRef.current.active) return;
                setPan({
                  x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                  y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
                });
              }}
              onMouseUp={() => {
                dragRef.current.active = false;
              }}
              onMouseLeave={() => {
                dragRef.current.active = false;
              }}
            >
              <div className="w-full h-full overflow-auto flex items-center justify-center p-4">
                <svg
                  ref={svgRef}
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: 'center center',
                    transition: dragRef.current.active ? 'none' : 'transform 150ms ease',
                  }}
                  className="w-full h-auto max-w-none"
                >
                  <defs>
                    <pattern id="sasaGrid" width="28" height="28" patternUnits="userSpaceOnUse">
                      <circle cx="1" cy="1" r="1" fill="rgba(148,163,184,0.2)" />
                    </pattern>
                  </defs>
                  <rect width={layout.width} height={layout.height} fill="url(#sasaGrid)" rx="16" />

                  {/* Connectors Root -> Branches */}
                  {layout.branches.map((b) => {
                    const x1 = layout.root.x;
                    const y1 = layout.root.y + layout.root.h / 2;
                    const x2 = b.x + b.w;
                    const y2 = b.y + b.h / 2;
                    const mx = (x1 + x2) / 2;
                    return (
                      <path
                        key={`edge-root-${b.id}`}
                        d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                        fill="none"
                        stroke={b.palette.stroke}
                        strokeWidth="2.5"
                        strokeOpacity="0.8"
                      />
                    );
                  })}

                  {/* Connectors Branches -> Children */}
                  {layout.branches.flatMap((b) =>
                    b.positionedChildren.map((c) => {
                      const x1 = b.x;
                      const y1 = b.y + b.h / 2;
                      const x2 = c.x + c.w;
                      const y2 = c.y + c.h / 2;
                      const mx = (x1 + x2) / 2;
                      return (
                        <path
                          key={`edge-${b.id}-${c.id}`}
                          d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={b.palette.stroke}
                          strokeWidth="1.7"
                          strokeOpacity="0.55"
                        />
                      );
                    })
                  )}

                  {/* Root Node */}
                  <g
                    className="cursor-pointer"
                    onClick={() =>
                      setSelectedNode({
                        kind: 'root',
                        title: mindMap.title,
                        subtitle: 'الفكرة المركزية',
                        details: mindMap.summary,
                      })
                    }
                  >
                    <rect
                      x={layout.root.x}
                      y={layout.root.y}
                      width={layout.root.w}
                      height={layout.root.h}
                      rx="14"
                      fill="#1d4ed8"
                      stroke="#60a5fa"
                      strokeWidth="2"
                    />
                    {wrapLabel(mindMap.title, 20).map((line, i, arr) => (
                      <text
                        key={i}
                        x={layout.root.x + layout.root.w / 2}
                        y={layout.root.y + (arr.length === 1 ? 38 : 29 + i * 18)}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontFamily="Cairo, sans-serif"
                        fontSize="14"
                        fontWeight="700"
                      >
                        {line}
                      </text>
                    ))}
                  </g>

                  {/* Branch Nodes */}
                  {layout.branches.map((b) => {
                    const isCollapsed = Boolean(collapsedIds[b.id]);
                    return (
                      <g key={b.id}>
                        <g
                          className="cursor-pointer"
                          onClick={() => {
                            setSelectedNode({
                              kind: 'branch',
                              title: b.title,
                              subtitle: b.category,
                              details: b.summary,
                              subItems: (b.children || []).map((c) => c.title),
                            });
                          }}
                        >
                          <rect
                            x={b.x}
                            y={b.y}
                            width={b.w}
                            height={b.h}
                            rx="12"
                            fill={b.palette.fill}
                            stroke={b.palette.stroke}
                            strokeWidth="1.8"
                          />
                          {wrapLabel(b.title, 20).map((line, i, arr) => (
                            <text
                              key={i}
                              x={b.x + b.w / 2 + 8}
                              y={b.y + (arr.length === 1 ? 32 : 24 + i * 16)}
                              textAnchor="middle"
                              fill={b.palette.text}
                              fontFamily="Cairo, sans-serif"
                              fontSize="13"
                              fontWeight="700"
                            >
                              {line}
                            </text>
                          ))}
                        </g>

                        {/* Collapse Toggle Circle */}
                        <g
                          className="cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCollapsedIds((prev) => ({ ...prev, [b.id]: !prev[b.id] }));
                          }}
                        >
                          <circle
                            cx={b.x + 16}
                            cy={b.y + b.h / 2}
                            r="10"
                            fill="#0f172a"
                            stroke={b.palette.stroke}
                            strokeWidth="1.5"
                          />
                          <text
                            x={b.x + 16}
                            y={b.y + b.h / 2 + 4}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontFamily="JetBrains Mono, monospace"
                            fontSize="12"
                            fontWeight="700"
                          >
                            {isCollapsed ? '+' : '−'}
                          </text>
                        </g>

                        {/* Child Nodes */}
                        {b.positionedChildren.map((c) => (
                          <g
                            key={c.id}
                            className="cursor-pointer"
                            onClick={() =>
                              setSelectedNode({
                                kind: 'child',
                                title: c.title,
                                subtitle: `${b.title} · ${c.priority === 'core' ? 'أساسي' : 'داعم'}`,
                                details: c.details,
                                subItems: c.subItems,
                              })
                            }
                          >
                            <rect
                              x={c.x}
                              y={c.y}
                              width={c.w}
                              height={c.h}
                              rx="10"
                              fill="#0f172a"
                              stroke={b.palette.stroke}
                              strokeOpacity="0.65"
                              strokeWidth="1.2"
                            />
                            {wrapLabel(c.title, 24).map((line, i, arr) => (
                              <text
                                key={i}
                                x={c.x + c.w / 2}
                                y={c.y + (arr.length === 1 ? 28 : 21 + i * 15)}
                                textAnchor="middle"
                                fill="#e2e8f0"
                                fontFamily="IBM Plex Sans Arabic, sans-serif"
                                fontSize="11.5"
                                fontWeight="600"
                              >
                                {line}
                              </text>
                            ))}
                          </g>
                        ))}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>
          )}

          {/* Structured Outline View */}
          {mindMap && !busy && viewMode === 'outline' && (
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {mindMap.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {mindMap.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(mindMap.branches || []).map((b) => {
                  const isCollapsed = Boolean(collapsedIds[b.id]);
                  return (
                    <div
                      key={b.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-4 space-y-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedIds((prev) => ({ ...prev, [b.id]: !prev[b.id] }))
                        }
                        className="w-full flex items-center justify-between gap-2 text-right cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-slate-900 dark:text-white">
                            {b.title}
                          </div>
                          <div className="text-[11px] text-slate-400">{b.category}</div>
                        </div>
                        {isCollapsed ? (
                          <ChevronLeft className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                          <p className="text-xs text-slate-600 dark:text-slate-300">{b.summary}</p>
                          {(b.children || []).map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg bg-slate-50 dark:bg-[#0B0E14] p-2.5 space-y-1"
                            >
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                {c.title}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {c.details}
                              </p>
                              {Array.isArray(c.subItems) && c.subItems.length > 0 && (
                                <ul className="text-[11px] text-slate-600 dark:text-slate-300 list-disc list-inside pt-1">
                                  {c.subItems.map((sub, sIdx) => (
                                    <li key={sIdx}>{sub}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
