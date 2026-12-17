import React, { useState } from 'react';
import {
  Bug,
  Check,
  Copy,
  Download,
  Globe,
  Image as ImageIcon,
  Languages,
  Loader2,
  Play,
  Plus,
  Puzzle,
  ShieldCheck,
  Sparkles,
  Terminal,
  ToggleLeft,
  ToggleRight,
  Trash2,
  Webhook,
  Zap,
} from 'lucide-react';
import { InstalledPlugin } from '../types/sasa';
import { authFetch, getOptionalIdToken } from '../lib/firebase';
import { MarkdownRenderer } from './MarkdownRenderer';

export interface StoreCatalogItem {
  pluginId: string;
  name: string;
  description: string;
  category: string;
  kind: 'builtin';
  inputPlaceholder: string;
  extraLabel?: string;
}

export const BUILTIN_PLUGIN_CATALOG: StoreCatalogItem[] = [
  {
    pluginId: 'bug_auditor',
    name: 'مدقق الأخطاء والأمن',
    description: 'يفحص الكود ويكتشف الثغرات الأمنية (XSS/Injection) والأخطاء المنطقية ويصلحها تلقائياً.',
    category: 'الأمان والجودة',
    kind: 'builtin',
    inputPlaceholder: 'الصق الكود المطلوب تدقيقه أمنياً وبرمجياً...',
  },
  {
    pluginId: 'image_gen',
    name: 'مولد الصور والشعارات',
    description: 'يولّد رسومات وشعارات متجهة SVG/PNG فورية بناءً على وصفك النصي.',
    category: 'التصميم والإبداع',
    kind: 'builtin',
    inputPlaceholder: 'صف الصورة أو الشعار المطلوب رسمه...',
  },
  {
    pluginId: 'translator',
    name: 'المترجم التقني الفوري',
    description: 'يترجم الوثائق والأكواد والواجهات بين العربية والإنجليزية والفرنسية بدقة احترافية.',
    category: 'اللغات والترجمة',
    kind: 'builtin',
    inputPlaceholder: 'اكتب النص أو الواجهة المطلوب ترجمتها...',
    extraLabel: 'اللغة الهدف (مثال: الإنجليزية / الفرنسية)',
  },
  {
    pluginId: 'perf_optimizer',
    name: 'محسّن الأداء والسرعة',
    description: 'يحلل الخوارزميات ويقلل التعقيد الزمني والذاكرة لإنتاج كود أسرع.',
    category: 'هندسة البرمجيات',
    kind: 'builtin',
    inputPlaceholder: 'الصق الدالة أو الكود المطلوب تسريعه...',
  },
  {
    pluginId: 'api_tests',
    name: 'مولد اختبارات QA & API',
    description: 'ينشئ اختبارات وحدات وحالات حدية شاملة لأي دالة أو واجهة برمجية.',
    category: 'الاختبار والجودة',
    kind: 'builtin',
    inputPlaceholder: 'الصق الدالة أو مسار API لتوليد الاختبارات...',
  },
];

function getPluginIcon(pluginId: string, kind: InstalledPlugin['kind']) {
  if (kind === 'webhook') return Webhook;
  if (pluginId === 'bug_auditor') return Bug;
  if (pluginId === 'image_gen') return ImageIcon;
  if (pluginId === 'translator') return Languages;
  if (pluginId === 'perf_optimizer') return Zap;
  if (pluginId === 'api_tests') return ShieldCheck;
  return Sparkles;
}

interface PluginsWorkspaceProps {
  installedPlugins: InstalledPlugin[];
  onPluginsChange: (plugins: InstalledPlugin[]) => void;
  isSignedIn: boolean;
}

export const PluginsWorkspace: React.FC<PluginsWorkspaceProps> = ({
  installedPlugins,
  onPluginsChange,
  isSignedIn,
}) => {
  const [selectedPluginId, setSelectedPluginId] = useState<string>(() => {
    const firstEnabled = installedPlugins.find((p) => p.enabled);
    return firstEnabled?.pluginId || BUILTIN_PLUGIN_CATALOG[0].pluginId;
  });
  const [runnerInput, setRunnerInput] = useState('');
  const [runnerExtra, setRunnerExtra] = useState('');
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<{
    outputType: 'markdown' | 'text' | 'image';
    output: string;
    dataUrl?: string;
  } | null>(null);
  const [copiedResult, setCopiedResult] = useState(false);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customKind, setCustomKind] = useState<'custom_prompt' | 'webhook'>('custom_prompt');
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customPrompt, setCustomPrompt] = useState('');
  const [customWebhookUrl, setCustomWebhookUrl] = useState('');
  const [busyPluginId, setBusyPluginId] = useState<string | null>(null);
  const [storeNotice, setStoreNotice] = useState<string | null>(null);

  const activeInstalled = installedPlugins.find((p) => p.pluginId === selectedPluginId);
  const activeCatalog = BUILTIN_PLUGIN_CATALOG.find((c) => c.pluginId === selectedPluginId);
  const activeDisplayName = activeInstalled?.name || activeCatalog?.name || 'أداة ذكية';

  const handleInstallPlugin = async (payload: {
    pluginId: string;
    name: string;
    description: string;
    category: string;
    kind: 'builtin' | 'custom_prompt' | 'webhook';
    endpointUrl?: string;
    promptTemplate?: string;
  }) => {
    setBusyPluginId(payload.pluginId);
    setStoreNotice(null);
    try {
      const token = await getOptionalIdToken();
      if (isSignedIn && token) {
        const res = await authFetch('/api/plugins/install', {
          method: 'POST',
          body: JSON.stringify({ ...payload, enabled: true }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تثبيت الإضافة.');
        onPluginsChange(data.plugins);
      } else {
        const exists = installedPlugins.some((p) => p.pluginId === payload.pluginId);
        const next: InstalledPlugin[] = exists
          ? installedPlugins.map((p) =>
              p.pluginId === payload.pluginId ? { ...p, ...payload, enabled: true } : p
            )
          : [
              {
                id: crypto.randomUUID(),
                ...payload,
                enabled: true,
                createdAt: Date.now(),
              },
              ...installedPlugins,
            ];
        onPluginsChange(next);
      }
      setSelectedPluginId(payload.pluginId);
      setStoreNotice(`تم تثبيت «${payload.name}» بنجاح.`);
    } catch (err) {
      setStoreNotice(err instanceof Error ? err.message : 'تعذر تثبيت الإضافة.');
    } finally {
      setBusyPluginId(null);
    }
  };

  const handleTogglePlugin = async (plugin: InstalledPlugin) => {
    setBusyPluginId(plugin.pluginId);
    try {
      const token = await getOptionalIdToken();
      if (isSignedIn && token) {
        const res = await authFetch(`/api/plugins/${encodeURIComponent(plugin.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ enabled: !plugin.enabled }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر تحديث الإضافة.');
        onPluginsChange(data.plugins);
      } else {
        onPluginsChange(
          installedPlugins.map((p) =>
            p.id === plugin.id ? { ...p, enabled: !p.enabled } : p
          )
        );
      }
    } catch (err) {
      setStoreNotice(err instanceof Error ? err.message : 'تعذر تحديث الحالة.');
    } finally {
      setBusyPluginId(null);
    }
  };

  const handleUninstallPlugin = async (plugin: InstalledPlugin) => {
    setBusyPluginId(plugin.pluginId);
    try {
      const token = await getOptionalIdToken();
      if (isSignedIn && token) {
        const res = await authFetch(`/api/plugins/${encodeURIComponent(plugin.id)}`, {
          method: 'DELETE',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'تعذر إزالة الإضافة.');
        onPluginsChange(data.plugins);
      } else {
        onPluginsChange(installedPlugins.filter((p) => p.id !== plugin.id));
      }
    } catch (err) {
      setStoreNotice(err instanceof Error ? err.message : 'تعذر إلغاء التثبيت.');
    } finally {
      setBusyPluginId(null);
    }
  };

  const handleCreateCustomPlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    if (customKind === 'custom_prompt' && !customPrompt.trim()) {
      setStoreNotice('يرجى كتابة تعليمات الأداة المخصصة.');
      return;
    }
    if (customKind === 'webhook' && !customWebhookUrl.trim().startsWith('https://')) {
      setStoreNotice('يجب أن يبدأ رابط الأداة الخارجية بـ https:// للأمان.');
      return;
    }

    const slug = `custom_${Date.now()}`;
    await handleInstallPlugin({
      pluginId: slug,
      name: customName.trim(),
      description: customDesc.trim() || 'إضافة مخصصة أنشأها المستخدم',
      category: customKind === 'webhook' ? 'تكامل خارجي HTTPS' : 'أداة ذكية مخصصة',
      kind: customKind,
      endpointUrl: customKind === 'webhook' ? customWebhookUrl.trim() : undefined,
      promptTemplate: customKind === 'custom_prompt' ? customPrompt.trim() : undefined,
    });

    setCustomName('');
    setCustomDesc('');
    setCustomPrompt('');
    setCustomWebhookUrl('');
    setShowCustomForm(false);
  };

  const handleRunPlugin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runnerInput.trim() || running) return;
    setRunning(true);
    setRunError(null);
    setRunResult(null);
    try {
      const token = await getOptionalIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/plugins/run', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          pluginId: selectedPluginId,
          kind: activeInstalled?.kind || 'builtin',
          input: runnerInput.trim(),
          promptTemplate: activeInstalled?.promptTemplate,
          endpointUrl: activeInstalled?.endpointUrl,
          extra: runnerExtra.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تشغيل الإضافة.');
      setRunResult(data);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'تعذر تشغيل الإضافة.');
    } finally {
      setRunning(false);
    }
  };

  const customPlugins = installedPlugins.filter((p) => p.kind !== 'builtin');

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 bg-white dark:bg-[#0E1117]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Puzzle className="w-5 h-5 sasa-accent-text" />
              <span>متجر الإضافات والأدوات (AI Plugin Store)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ثبّت أدوات جاهزة أو أضف أدواتك المخصصة وواجهات HTTPS لتوسيع قدرات صاصا في المحادثة والتطوير.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCustomForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-semibold cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة أداة مخصصة / Webhook</span>
          </button>
        </div>

        {storeNotice && (
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-700 dark:text-blue-300 flex items-center justify-between">
            <span>{storeNotice}</span>
            <button
              type="button"
              onClick={() => setStoreNotice(null)}
              className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        {showCustomForm && (
          <form
            onSubmit={handleCreateCustomPlugin}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#141923] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                تثبيت أداة مخصصة جديدة
              </h3>
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#0B0E14]">
                <button
                  type="button"
                  onClick={() => setCustomKind('custom_prompt')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    customKind === 'custom_prompt'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  أداة أوامر ذكية
                </button>
                <button
                  type="button"
                  onClick={() => setCustomKind('webhook')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                    customKind === 'webhook'
                      ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  رابط خارجي HTTPS
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="اسم الإضافة (مثال: مدقق SEO أو أداة تسعير)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder="وصف مختصر لوظيفة الأداة"
                className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            {customKind === 'custom_prompt' ? (
              <textarea
                rows={3}
                required
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="اكتب التعليمات البرمجية أو التحليلية التي تنفذها الأداة على أي مدخل يرسله المستخدم..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            ) : (
              <div className="space-y-1.5">
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={customWebhookUrl}
                  onChange={(e) => setCustomWebhookUrl(e.target.value)}
                  placeholder="https://api.example.com/webhook"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131B] text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  يرسل الخادم طلب POST بصيغة JSON بأمان بعد التحقق من أن الرابط خارجي مشفر (HTTPS) وليس شبكة داخلية.
                </p>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCustomForm(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-semibold cursor-pointer"
              >
                تثبيت الأداة
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Store Catalog + Installed Custom Extensions */}
          <div className="lg:col-span-5 space-y-4">
            <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              الأدوات المتاحة في المتجر ({BUILTIN_PLUGIN_CATALOG.length + customPlugins.length})
            </h3>

            <div className="space-y-2.5">
              {BUILTIN_PLUGIN_CATALOG.map((item) => {
                const installed = installedPlugins.find((p) => p.pluginId === item.pluginId);
                const Icon = getPluginIcon(item.pluginId, 'builtin');
                const isSelected = selectedPluginId === item.pluginId;
                return (
                  <div
                    key={item.pluginId}
                    onClick={() => {
                      setSelectedPluginId(item.pluginId);
                      setRunResult(null);
                      setRunError(null);
                    }}
                    className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/5 dark:bg-blue-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl sasa-accent-soft flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{item.category}</div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div
                      className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {installed ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busyPluginId === item.pluginId}
                            onClick={() => handleTogglePlugin(installed)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              installed.enabled
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                            }`}
                          >
                            {installed.enabled ? (
                              <ToggleRight className="w-4 h-4" />
                            ) : (
                              <ToggleLeft className="w-4 h-4" />
                            )}
                            <span>{installed.enabled ? 'مفعّلة' : 'معطّلة'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyPluginId === item.pluginId}
                            onClick={() => handleUninstallPlugin(installed)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                            title="إزالة الإضافة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busyPluginId === item.pluginId}
                          onClick={() =>
                            handleInstallPlugin({
                              pluginId: item.pluginId,
                              name: item.name,
                              description: item.description,
                              category: item.category,
                              kind: 'builtin',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg sasa-accent-bg text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {busyPluginId === item.pluginId ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Plus className="w-3 h-3" />
                          )}
                          <span>تثبيت في صاصا</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPluginId(item.pluginId);
                          setRunResult(null);
                          setRunError(null);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold sasa-accent-text hover:underline cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>تجربة وتشغيل</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              {customPlugins.map((cp) => {
                const Icon = getPluginIcon(cp.pluginId, cp.kind);
                const isSelected = selectedPluginId === cp.pluginId;
                return (
                  <div
                    key={cp.id}
                    onClick={() => {
                      setSelectedPluginId(cp.pluginId);
                      setRunResult(null);
                      setRunError(null);
                    }}
                    className={`rounded-2xl border p-4 transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/5 dark:bg-blue-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {cp.name}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{cp.category}</div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                            {cp.description}
                          </p>
                          {cp.endpointUrl && (
                            <div dir="ltr" className="text-[11px] font-mono text-slate-400 truncate mt-1">
                              {cp.endpointUrl}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div
                      className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePlugin(cp)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            cp.enabled
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500'
                          }`}
                        >
                          {cp.enabled ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
                          <span>{cp.enabled ? 'مفعّلة' : 'معطّلة'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUninstallPlugin(cp)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedPluginId(cp.pluginId)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold sasa-accent-text hover:underline cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>تشغيل</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Plugin Runner */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            <form
              onSubmit={handleRunPlugin}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 sasa-accent-text" />
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    تشغيل الأداة: {activeDisplayName}
                  </h3>
                </div>
                {activeInstalled && (
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    مثبّتة
                  </span>
                )}
              </div>

              {activeCatalog?.extraLabel && (
                <input
                  type="text"
                  value={runnerExtra}
                  onChange={(e) => setRunnerExtra(e.target.value)}
                  placeholder={activeCatalog.extraLabel}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              )}

              <textarea
                rows={7}
                dir="auto"
                value={runnerInput}
                onChange={(e) => setRunnerInput(e.target.value)}
                placeholder={
                  activeCatalog?.inputPlaceholder ||
                  'اكتب النص أو الكود المطلوب تمريره إلى الأداة...'
                }
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs leading-relaxed text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5" />
                  <span>النتائج تنفّذ وتُعرض مباشرة هنا</span>
                </span>
                <button
                  type="submit"
                  disabled={running || !runnerInput.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {running ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span>{running ? 'جاري التنفيذ...' : 'تشغيل الأداة الآن'}</span>
                </button>
              </div>
            </form>

            {runError && (
              <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
                {runError}
              </div>
            )}

            {runResult && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    نتيجة تنفيذ {activeDisplayName}
                  </span>
                  <div className="flex items-center gap-2">
                    {runResult.dataUrl ? (
                      <button
                        type="button"
                        onClick={() => {
                          const a = document.createElement('a');
                          a.href = runResult.dataUrl!;
                          a.download = `sasa-plugin-${selectedPluginId}.svg`;
                          a.click();
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium sasa-accent-text hover:underline cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>تنزيل SVG</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(runResult.output);
                          setCopiedResult(true);
                          setTimeout(() => setCopiedResult(false), 1600);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        {copiedResult ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                            <span>تم النسخ</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>نسخ النتيجة</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {runResult.outputType === 'image' && runResult.dataUrl ? (
                  <div className="flex flex-col items-center gap-3">
                    <img
                      src={runResult.dataUrl}
                      alt={activeDisplayName}
                      className="max-h-[380px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400">{runResult.output}</p>
                  </div>
                ) : runResult.outputType === 'text' ? (
                  <pre
                    dir="ltr"
                    className="p-3 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto whitespace-pre-wrap"
                  >
                    {runResult.output}
                  </pre>
                ) : (
                  <MarkdownRenderer content={runResult.output} />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
