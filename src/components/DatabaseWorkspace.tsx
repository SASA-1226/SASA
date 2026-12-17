import React, { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Check,
  Cloud,
  Database,
  Download,
  Loader2,
  LogIn,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Conversation,
  DatabaseSnapshot,
  DeveloperProfile,
  SavedCreation,
  UserRecord,
} from '../types/sasa';
import { authFetch } from '../lib/firebase';
import { formatRelativeTime } from '../lib/storage';
import { WeeklyUsageChart } from './WeeklyUsageChart';

interface DatabaseWorkspaceProps {
  activeUser: UserRecord | null;
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onRefreshSession?: () => Promise<void>;
  localConversations?: Conversation[];
  localCreations?: SavedCreation[];
  onOpenConversation: (conversationId: string) => void;
  onDeveloperUpdated?: (profile: DeveloperProfile) => void;
}

export const DatabaseWorkspace: React.FC<DatabaseWorkspaceProps> = ({
  activeUser,
  isSignedIn,
  onOpenAuth,
  onRefreshSession,
  localConversations = [],
  localCreations = [],
  onOpenConversation,
  onDeveloperUpdated,
}) => {
  const [snapshot, setSnapshot] = useState<DatabaseSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'users' | 'conversations' | 'creations'>('users');
  const [searchQuery, setSearchQuery] = useState('');

  // Developer profile form
  const [devForm, setDevForm] = useState<DeveloperProfile>({
    developerName: 'المطور صاصا',
    developerEmail: 'sasamo123.1@gmail.com',
    developerRole: '',
    developerBio: '',
    updatedAt: Date.now(),
  });
  const [savingDev, setSavingDev] = useState(false);
  const [savedDevOk, setSavedDevOk] = useState(false);

  // Current user profile edit
  const [profileName, setProfileName] = useState(activeUser?.name || '');
  const [profileNotes, setProfileNotes] = useState(activeUser?.notes || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Long-term memory facts
  const [factKey, setFactKey] = useState('');
  const [factValue, setFactValue] = useState('');
  const [savingFact, setSavingFact] = useState(false);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const notify = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 2600);
  };

  useEffect(() => {
    if (activeUser) {
      setProfileName(activeUser.name);
      setProfileNotes(activeUser.notes || '');
    }
  }, [activeUser]);

  const loadSnapshot = useCallback(async () => {
    if (!isSignedIn) {
      setSnapshot(null);
      return;
    }
    setLoading(true);
    try {
      const res = await authFetch('/api/db/snapshot');
      if (res.ok) {
        const data = (await res.json()) as DatabaseSnapshot;
        setSnapshot(data);
        setDevForm(data.developerProfile);
      }
    } catch {
      // ignore unauthenticated state
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const handleSaveDeveloper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || activeUser?.role !== 'developer') return;
    setSavingDev(true);
    try {
      const res = await authFetch('/api/db/developer', {
        method: 'PUT',
        body: JSON.stringify(devForm),
      });
      if (res.ok) {
        const data = await res.json();
        setDevForm(data.developerProfile);
        onDeveloperUpdated?.(data.developerProfile);
        setSavedDevOk(true);
        setTimeout(() => setSavedDevOk(false), 2000);
        await loadSnapshot();
      } else {
        const err = await res.json().catch(() => ({}));
        notify(err.error || 'تعديل بيانات المطوّر متاح لحساب المطوّر فقط.');
      }
    } finally {
      setSavingDev(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || savingProfile) return;
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/db/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: profileName.trim(),
          notes: profileNotes.trim(),
        }),
      });
      if (res.ok) {
        await onRefreshSession?.();
        await loadSnapshot();
        notify('تم تحديث بيانات الحساب بنجاح.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddMemoryFact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn || !factKey.trim() || !factValue.trim() || savingFact) return;
    setSavingFact(true);
    try {
      const res = await authFetch('/api/db/memory', {
        method: 'POST',
        body: JSON.stringify({ key: factKey.trim(), value: factValue.trim() }),
      });
      if (res.ok) {
        setFactKey('');
        setFactValue('');
        await onRefreshSession?.();
        await loadSnapshot();
        notify('تم حفظ المعلومة في الذاكرة السحابية.');
      }
    } finally {
      setSavingFact(false);
    }
  };

  const handleDeleteMemoryFact = async (factId: string) => {
    if (!isSignedIn) return;
    const res = await authFetch(`/api/db/memory/${encodeURIComponent(factId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await onRefreshSession?.();
      await loadSnapshot();
    }
  };

  const handleDeleteConversation = async (id: string) => {
    if (!isSignedIn) return;
    await authFetch(`/api/db/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await loadSnapshot();
  };

  const handleDeleteCreation = async (id: string) => {
    if (!isSignedIn) return;
    await authFetch(`/api/db/creations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await loadSnapshot();
  };

  const handleExportJson = () => {
    const payload = snapshot || {
      conversations: localConversations,
      creations: localCreations,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sasa-cloud-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const q = searchQuery.trim().toLowerCase();
  const users = (snapshot?.users || []).filter(
    (u) =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.notes || '').toLowerCase().includes(q) ||
      u.memoryItems.some(
        (m) => m.key.toLowerCase().includes(q) || m.value.toLowerCase().includes(q)
      )
  );
  const conversations = (snapshot?.conversations || []).filter(
    (c) => !q || c.title.toLowerCase().includes(q)
  );
  const creations = (snapshot?.creations || []).filter(
    (c) =>
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.prompt.toLowerCase().includes(q) ||
      c.type.toLowerCase().includes(q)
  );

  const userMap = new Map<string, UserRecord>(
    (snapshot?.users || []).map((u) => [u.id, u])
  );
  const currentMemoryUser =
    (activeUser?.id ? userMap.get(activeUser.id) : undefined) || activeUser || users[0] || null;

  const mergedChartConversations = React.useMemo(() => {
    const byId = new Map<string, Conversation>();
    for (const c of snapshot?.conversations || []) {
      byId.set(c.id, c);
    }
    for (const c of localConversations) {
      const prev = byId.get(c.id);
      if (!prev || c.updatedAt >= prev.updatedAt) {
        byId.set(c.id, { ...c, userId: c.userId || activeUser?.id });
      }
    }
    return Array.from(byId.values());
  }, [snapshot?.conversations, localConversations, activeUser?.id]);

  const mergedChartCreations = React.useMemo(() => {
    const byId = new Map<string, SavedCreation>();
    for (const cr of snapshot?.creations || []) {
      byId.set(cr.id, cr);
    }
    for (const cr of localCreations) {
      if (!byId.has(cr.id)) {
        byId.set(cr.id, { ...cr, userId: cr.userId || activeUser?.id });
      }
    }
    return Array.from(byId.values());
  }, [snapshot?.creations, localCreations, activeUser?.id]);

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Database className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <span>الحساب السحابي والذاكرة الدائمة</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              مزامنة آمنة للمحادثات والأكواد والذاكرة الشخصية لكل مستخدم عبر حساب Google أو البريد الإلكتروني.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSignedIn && (
              <button
                type="button"
                onClick={loadSnapshot}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>تحديث</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تصدير JSON</span>
            </button>
          </div>
        </div>

        {statusNotice && (
          <div className="px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {statusNotice}
          </div>
        )}

        {/* Weekly AI & Messaging Analytics (Recharts) */}
        <WeeklyUsageChart
          conversations={mergedChartConversations}
          creations={mergedChartCreations}
          activeUserId={activeUser?.id}
          activeUserName={activeUser?.name}
        />

        {!isSignedIn ? (
          /* Sign-In Prompt Card for Cloud Sync */
          <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  سجّل دخولك لحفظ سجل المحادثات والأكواد سحابياً
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                  عند تسجيل الدخول بحساب Google أو البريد الإلكتروني تُحفظ محادثاتك ومشاريعك البرمجية وذاكرتك الشخصية في مساحة مستقلة خاصة بك للوصول إليها من أي جهاز.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              <span>تسجيل الدخول بحساب Google / البريد</span>
            </button>
          </div>
        ) : (
          <>
            {/* Current Account Profile Editor */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    إعدادات حسابك السحابي ({activeUser?.email || 'حساب موثق'})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    عدّل اسمك أو ملاحظاتك التفضيلية ليعتمدها صاصا في جميع محادثاتك ومشاريعك.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>حفظ الملف</span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    الاسم الظاهر
                  </span>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    تفضيلات وملاحظات البرمجة والتصميم
                  </span>
                  <input
                    type="text"
                    value={profileNotes}
                    onChange={(e) => setProfileNotes(e.target.value)}
                    placeholder="مثال: أفضل Tailwind CSS والكود العربي RTL"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>
            </form>

            {/* Developer Profile Card (Editable only by developer role) */}
            {activeUser?.role === 'developer' && (
              <form
                onSubmit={handleSaveDeveloper}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      بيانات المطوّر المُعرَّفة لصاصا
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      عند سؤال أي شخص في المحادثة «من طورك؟» يرد صاصا بهذه البيانات مباشرة.
                    </p>
                  </div>
                  <button
                    type="submit"
                    disabled={savingDev}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {savingDev ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : savedDevOk ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savedDevOk ? 'تم الحفظ' : 'حفظ بيانات المطوّر'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      اسم المطوّر
                    </span>
                    <input
                      type="text"
                      value={devForm.developerName}
                      onChange={(e) =>
                        setDevForm((prev) => ({ ...prev, developerName: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      الصفة / المسمى
                    </span>
                    <input
                      type="text"
                      value={devForm.developerRole}
                      onChange={(e) =>
                        setDevForm((prev) => ({ ...prev, developerRole: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      البريد الإلكتروني
                    </span>
                    <input
                      type="email"
                      dir="ltr"
                      value={devForm.developerEmail}
                      onChange={(e) =>
                        setDevForm((prev) => ({ ...prev, developerEmail: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    نبذة تعريفية عن المطوّر
                  </span>
                  <input
                    type="text"
                    value={devForm.developerBio}
                    onChange={(e) =>
                      setDevForm((prev) => ({ ...prev, developerBio: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
              </form>
            )}

            {/* Tables Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#121721] border border-slate-200 dark:border-slate-800">
                {(
                  [
                    { id: 'users', label: `الذاكرة والحسابات (${snapshot?.users.length ?? 0})` },
                    { id: 'conversations', label: `المحادثات (${snapshot?.conversations.length ?? 0})` },
                    { id: 'creations', label: `التطبيقات والأكواد (${snapshot?.creations.length ?? 0})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث داخل سجلات الحساب..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121721] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            {/* Users & Long-term Memory Table */}
            {activeTab === 'users' && (
              <div className="space-y-5">
                {currentMemoryUser && (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Brain className="w-4 h-4 text-blue-500" />
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          الذاكرة السحابية الدائمة لـ {currentMemoryUser.name}
                        </h4>
                      </div>
                      <span className="text-xs text-slate-400">
                        تاريخ الانضمام: {new Date(currentMemoryUser.createdAt).toLocaleDateString('ar-EG')}
                      </span>
                    </div>

                    <form onSubmit={handleAddMemoryFact} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        value={factKey}
                        onChange={(e) => setFactKey(e.target.value)}
                        placeholder="العنوان (مثال: المهنة / المشروع)"
                        className="md:col-span-4 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                      <input
                        type="text"
                        value={factValue}
                        onChange={(e) => setFactValue(e.target.value)}
                        placeholder="التفصيل الذي سيتذكره صاصا دائماً..."
                        className="md:col-span-6 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        disabled={!factKey.trim() || !factValue.trim() || savingFact}
                        className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>إضافة</span>
                      </button>
                    </form>

                    {currentMemoryUser.memoryItems.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        لا توجد حقائق محفوظة بعد — أضف معلومة أو تحدّث مع صاصا عن مشاريعك وسيحفظها تلقائياً هنا.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                        {currentMemoryUser.memoryItems.map((fact) => (
                          <div
                            key={fact.id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs bg-slate-50/50 dark:bg-[#0F141D]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-white ml-2">
                                {fact.key}:
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                {fact.value}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteMemoryFact(fact.id)}
                              className="p-1 rounded text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                              title="حذف المعلومة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-x-auto">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F141D] text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4 font-semibold">الاسم</th>
                        <th className="py-3 px-4 font-semibold">البريد الإلكتروني</th>
                        <th className="py-3 px-4 font-semibold">الصفة</th>
                        <th className="py-3 px-4 font-semibold">الزيارات</th>
                        <th className="py-3 px-4 font-semibold">المحادثات</th>
                        <th className="py-3 px-4 font-semibold">الأعمال</th>
                        <th className="py-3 px-4 font-semibold">الذاكرة</th>
                        <th className="py-3 px-4 font-semibold">آخر تواجد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                      {users.map((u) => {
                        const isCurrent = activeUser?.id === u.id;
                        const convCount = (snapshot?.conversations || []).filter(
                          (c) => c.userId === u.id
                        ).length;
                        const creationCount = (snapshot?.creations || []).filter(
                          (c) => c.userId === u.id
                        ).length;
                        return (
                          <tr
                            key={u.id}
                            className={
                              isCurrent
                                ? 'bg-blue-500/5'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                            }
                          >
                            <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                              {u.name}
                              {isCurrent && (
                                <span className="mr-2 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                                  · حسابك
                                </span>
                              )}
                            </td>
                            <td
                              className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono text-[11px]"
                              dir="ltr"
                            >
                              {u.email || '—'}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {u.role === 'developer' ? 'المطور' : 'مستخدم'}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {u.visitCount}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {convCount}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {creationCount}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {u.memoryItems.length} معلومة
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatRelativeTime(u.lastActiveAt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Conversations Table */}
            {activeTab === 'conversations' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F141D] text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">عنوان المحادثة</th>
                      <th className="py-3 px-4 font-semibold">المستخدم</th>
                      <th className="py-3 px-4 font-semibold">عدد الرسائل</th>
                      <th className="py-3 px-4 font-semibold">آخر تحديث</th>
                      <th className="py-3 px-4 font-semibold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {conversations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          لا توجد محادثات محفوظة لحسابك بعد.
                        </td>
                      </tr>
                    ) : (
                      conversations.map((c) => {
                        const owner = c.userId ? userMap.get(c.userId) : undefined;
                        return (
                          <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                              {c.title}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {owner?.name || activeUser?.name || '—'}
                            </td>
                            <td className="py-3 px-4 tabular-nums text-slate-600 dark:text-slate-300">
                              {c.messageCount}
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatRelativeTime(c.updatedAt)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => onOpenConversation(c.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                  <span>فتح</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteConversation(c.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Creations / Apps Table */}
            {activeTab === 'creations' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F141D] text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 font-semibold">اسم المشروع / العمل</th>
                      <th className="py-3 px-4 font-semibold">النوع</th>
                      <th className="py-3 px-4 font-semibold">المستخدم</th>
                      <th className="py-3 px-4 font-semibold">التاريخ</th>
                      <th className="py-3 px-4 font-semibold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                    {creations.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500">
                          لا توجد تطبيقات أو أكواد محفوظة لحسابك بعد.
                        </td>
                      </tr>
                    ) : (
                      creations.map((item) => {
                        const owner = item.userId ? userMap.get(item.userId) : undefined;
                        const typeLabel =
                          item.type === 'app'
                            ? 'تطبيق ويب'
                            : item.type === 'video'
                              ? 'فيديو'
                              : item.type === 'image'
                                ? 'صورة'
                                : item.type === 'audio'
                                  ? 'صوت'
                                  : 'كود';
                        return (
                          <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-white max-w-xs truncate">
                              {item.title}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {typeLabel}
                            </td>
                            <td className="py-3 px-4 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {owner?.name || activeUser?.name || '—'}
                            </td>
                            <td className="py-3 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatRelativeTime(item.createdAt)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                {item.code && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const blob = new Blob([item.code!], {
                                        type:
                                          item.type === 'app'
                                            ? 'text/html;charset=utf-8'
                                            : 'text/plain;charset=utf-8',
                                      });
                                      const url = URL.createObjectURL(blob);
                                      const a = document.createElement('a');
                                      a.href = url;
                                      a.download =
                                        item.type === 'app'
                                          ? `${item.title.slice(0, 24) || 'sasa-app'}.html`
                                          : `sasa-code.txt`;
                                      a.click();
                                      URL.revokeObjectURL(url);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium cursor-pointer"
                                  >
                                    <Download className="w-3 h-3" />
                                    <span>تنزيل</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteCreation(item.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
