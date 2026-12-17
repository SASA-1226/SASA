import React, { useRef, useState } from 'react';
import {
  Building2,
  FileText,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { EnterpriseBot } from '../types/sasa';
import { authFetch } from '../lib/firebase';
import { MarkdownRenderer } from './MarkdownRenderer';

interface EnterpriseWorkspaceProps {
  bots: EnterpriseBot[];
  onBotsChange: (bots: EnterpriseBot[]) => void;
  isSignedIn: boolean;
  onOpenAuth: () => void;
  onUseBotInMainChat: (botId: string) => void;
}

interface TestTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  citedDocs?: string[];
}

export const EnterpriseWorkspace: React.FC<EnterpriseWorkspaceProps> = ({
  bots,
  onBotsChange,
  isSignedIn,
  onOpenAuth,
  onUseBotInMainChat,
}) => {
  const [selectedBotId, setSelectedBotId] = useState<string>(() => bots[0]?.id || '');
  const [creatingNew, setCreatingNew] = useState(bots.length === 0);

  const activeBot = !creatingNew
    ? bots.find((b) => b.id === selectedBotId) || bots[0] || null
    : null;

  const [name, setName] = useState(activeBot?.name || 'مساعد خدمة العملاء');
  const [companyName, setCompanyName] = useState(activeBot?.companyName || '');
  const [systemTone, setSystemTone] = useState(
    activeBot?.systemTone || 'احترافي وودود ودقيق وفق سياسات الشركة'
  );
  const [welcomeMessage, setWelcomeMessage] = useState(
    activeBot?.welcomeMessage || 'مرحباً بك! يسعدني الإجابة عن كافة استفساراتك حول خدماتنا.'
  );
  const [strictGrounding, setStrictGrounding] = useState(
    activeBot ? activeBot.strictGrounding : true
  );

  const [savingBot, setSavingBot] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [manualDocTitle, setManualDocTitle] = useState('');
  const [manualDocText, setManualDocText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const [testHistory, setTestHistory] = useState<TestTurn[]>([]);
  const [testInput, setTestInput] = useState('');
  const [chatting, setChatting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectExistingBot = (bot: EnterpriseBot) => {
    setCreatingNew(false);
    setSelectedBotId(bot.id);
    setName(bot.name);
    setCompanyName(bot.companyName);
    setSystemTone(bot.systemTone);
    setWelcomeMessage(bot.welcomeMessage);
    setStrictGrounding(bot.strictGrounding);
    setTestHistory([]);
    setNotice(null);
  };

  const startNewBot = () => {
    setCreatingNew(true);
    setSelectedBotId('');
    setName('مساعد خدمة العملاء');
    setCompanyName('');
    setSystemTone('احترافي وودود ودقيق وفق سياسات الشركة');
    setWelcomeMessage('مرحباً بك! كيف يمكنني مساعدتك اليوم؟');
    setStrictGrounding(true);
    setTestHistory([]);
    setNotice(null);
  };

  const handleSaveBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !name.trim() || savingBot) return;
    setSavingBot(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/enterprise/bots', {
        method: 'POST',
        body: JSON.stringify({
          id: activeBot?.id,
          name: name.trim(),
          companyName: companyName.trim(),
          systemTone: systemTone.trim(),
          welcomeMessage: welcomeMessage.trim(),
          strictGrounding,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ مساعد الشركة.');
      const savedBot = data.bot as EnterpriseBot;
      const exists = bots.some((b) => b.id === savedBot.id);
      const next = exists
        ? bots.map((b) => (b.id === savedBot.id ? savedBot : b))
        : [savedBot, ...bots];
      onBotsChange(next);
      setCreatingNew(false);
      setSelectedBotId(savedBot.id);
      setNotice(`تم حفظ نسخة صاصا الخاصة بشركة «${savedBot.companyName}» بنجاح.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.');
    } finally {
      setSavingBot(false);
    }
  };

  const handleDeleteBot = async (botId: string) => {
    try {
      const res = await authFetch(`/api/enterprise/bots/${encodeURIComponent(botId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('تعذر حذف المساعد.');
      const remaining = bots.filter((b) => b.id !== botId);
      onBotsChange(remaining);
      if (remaining.length > 0) {
        selectExistingBot(remaining[0]);
      } else {
        startNewBot();
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر الحذف.');
    }
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || !activeBot || uploadingDoc) return;
    setUploadingDoc(true);
    setNotice(null);
    try {
      let updatedBot = activeBot;
      for (const file of Array.from(files).slice(0, 5)) {
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        let payload: { title: string; mimeType: string; contentText?: string; base64Data?: string };
        if (isPdf) {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const str = typeof reader.result === 'string' ? reader.result : '';
              const comma = str.indexOf(',');
              resolve(comma >= 0 ? str.slice(comma + 1) : str);
            };
            reader.onerror = () => reject(new Error('تعذر قراءة ملف PDF.'));
            reader.readAsDataURL(file);
          });
          payload = { title: file.name, mimeType: 'application/pdf', base64Data };
        } else {
          const contentText = await file.text();
          payload = {
            title: file.name,
            mimeType: file.type || 'text/plain',
            contentText,
          };
        }

        const res = await authFetch(
          `/api/enterprise/bots/${encodeURIComponent(activeBot.id)}/docs`,
          {
            method: 'POST',
            body: JSON.stringify(payload),
          }
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `تعذر رفع ${file.name}`);
        updatedBot = data.bot as EnterpriseBot;
      }

      onBotsChange(bots.map((b) => (b.id === updatedBot.id ? updatedBot : b)));
      setNotice('تم تدريب المساعد على مستندات الشركة المرفوعة بنجاح.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر معالجة الملفات المرفوعة.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleAddManualDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBot || !manualDocTitle.trim() || !manualDocText.trim() || uploadingDoc) return;
    setUploadingDoc(true);
    setNotice(null);
    try {
      const res = await authFetch(
        `/api/enterprise/bots/${encodeURIComponent(activeBot.id)}/docs`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: manualDocTitle.trim(),
            mimeType: 'text/plain',
            contentText: manualDocText.trim(),
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ المستند.');
      const updated = data.bot as EnterpriseBot;
      onBotsChange(bots.map((b) => (b.id === updated.id ? updated : b)));
      setManualDocTitle('');
      setManualDocText('');
      setNotice('تمت إضافة المستند إلى قاعدة معرفة الشركة بنجاح.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر إضافة المستند.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!activeBot) return;
    try {
      const res = await authFetch(`/api/enterprise/docs/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('تعذر حذف المستند.');
      const updated: EnterpriseBot = {
        ...activeBot,
        docs: activeBot.docs.filter((d) => d.id !== docId),
      };
      onBotsChange(bots.map((b) => (b.id === updated.id ? updated : b)));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر حذف المستند.');
    }
  };

  const handleTestChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBot || !testInput.trim() || chatting) return;
    const msgText = testInput.trim();
    const userTurn: TestTurn = { id: crypto.randomUUID(), role: 'user', text: msgText };
    const nextHistory = [...testHistory, userTurn];
    setTestHistory(nextHistory);
    setTestInput('');
    setChatting(true);

    try {
      const res = await authFetch('/api/enterprise/chat', {
        method: 'POST',
        body: JSON.stringify({
          botId: activeBot.id,
          message: msgText,
          history: testHistory.map((t) => ({ role: t.role, text: t.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر الرد.');
      setTestHistory((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'model',
          text: data.reply,
          citedDocs: Array.isArray(data.citedDocs) ? data.citedDocs : [],
        },
      ]);
    } catch (err) {
      setTestHistory((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: 'model',
          text: err instanceof Error ? err.message : 'تعذر الحصول على رد.',
        },
      ]);
    } finally {
      setChatting(false);
    }
  };

  if (!isSignedIn) {
    return (
      <div className="h-full flex items-center justify-center p-6 bg-white dark:bg-[#0E1117]">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#121721] p-7 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl sasa-accent-soft flex items-center justify-center">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            نظام التدريب المخصص للشركات (Enterprise)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            للحفاظ على خصوصية ملفات شركتك وعزل بياناتها بأمان تام في حسابك السحابي، يرجى تسجيل الدخول أولاً لإنشاء نسختك الخاصة من صاصا.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl sasa-accent-bg text-white text-xs font-bold cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>تسجيل الدخول والمتابعة</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6 bg-white dark:bg-[#0E1117]">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 sasa-accent-text" />
              <span>تدريب صاصا المخصص للشركات (Enterprise Fine-Tuning)</span>
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              ارفع مستندات شركتك الخاصة (PDF، كتالوجات، سياسات، أسعار) لتدريب نسخة معزولة وآمنة ترد على عملائك بدقة تامة.
            </p>
          </div>

          <button
            type="button"
            onClick={startNewBot}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء مساعد شركة جديد</span>
          </button>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
            >
              إغلاق
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Bots List + Settings */}
          <div className="lg:col-span-5 space-y-4">
            {bots.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  النسخ المدربة ({bots.length})
                </div>
                <div className="space-y-1.5">
                  {bots.map((b) => (
                    <div
                      key={b.id}
                      onClick={() => selectExistingBot(b)}
                      className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                        activeBot?.id === b.id && !creatingNew
                          ? 'border-blue-500 bg-blue-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {b.companyName} — {b.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {b.docs.length} مستندات معرفة · {b.strictGrounding ? 'تقييد صارم' : 'مرن'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteBot(b.id);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                        title="حذف المساعد"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form
              onSubmit={handleSaveBot}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeBot ? 'تعديل هوية مساعد الشركة' : 'إنشاء مساعد شركة جديد'}
                </h3>
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">اسم الشركة / العلامة</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="مثال: شركة النور للتقنية"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">اسم المساعد</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: سارة - خدمة العملاء"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">أسلوب ونبرة الرد</label>
                <input
                  type="text"
                  value={systemTone}
                  onChange={(e) => setSystemTone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-500">رسالة الترحيب بالعملاء</label>
                <input
                  type="text"
                  value={welcomeMessage}
                  onChange={(e) => setWelcomeMessage(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-[#0D121B] border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictGrounding}
                  onChange={(e) => setStrictGrounding(e.target.checked)}
                  className="mt-0.5 accent-blue-600"
                />
                <div className="text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    تقييد الإجابات بمستندات الشركة فقط (Zero Hallucination)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    يمنع المساعد من تخمين أي أسعار أو سياسات غير موجودة في الملفات المرفوعة.
                  </div>
                </div>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={savingBot || !companyName.trim()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {savingBot && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{activeBot ? 'حفظ التعديلات' : 'إنشاء المساعد الآن'}</span>
                </button>
                {activeBot && (
                  <button
                    type="button"
                    onClick={() => onUseBotInMainChat(activeBot.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>تفعيل بالمحادثة</span>
                  </button>
                )}
              </div>
            </form>
          </div>

          {/* Knowledge Base Upload + Customer Chat Simulator */}
          <div className="lg:col-span-7 space-y-5">
            {!activeBot ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                أدخل اسم الشركة واسم المساعد واضغط «إنشاء المساعد الآن» لفتح رفع الملفات وتجربة الردود.
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        قاعدة معرفة «{activeBot.companyName}» ({activeBot.docs.length} ملفات)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        يدعم ملفات PDF، TXT، MD، CSV، JSON، أو الإدخال المباشر لسياسات الشركة والأسعار.
                      </p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.txt,.md,.csv,.json,.html"
                      onChange={(e) => {
                        handleUploadFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingDoc}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {uploadingDoc ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingDoc ? 'جاري الفهرسة...' : 'رفع ملفات الشركة'}</span>
                    </button>
                  </div>

                  {activeBot.docs.length > 0 && (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {activeBot.docs.map((doc) => (
                        <div
                          key={doc.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-[#0D121B] border border-slate-200/80 dark:border-slate-800 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {doc.title}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono shrink-0">
                              ({doc.charCount.toLocaleString()} حرف)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteDoc(doc.id)}
                            className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={handleAddManualDoc}
                    className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <input
                      type="text"
                      value={manualDocTitle}
                      onChange={(e) => setManualDocTitle(e.target.value)}
                      placeholder="أو أضف مستنداً نصياً مباشرة: مثال (سياسة الاسترجاع والأسعار 2026)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                    <div className="flex gap-2">
                      <textarea
                        rows={2}
                        value={manualDocText}
                        onChange={(e) => setManualDocText(e.target.value)}
                        placeholder="الصق تفاصيل المنتجات أو الأسعار أو الأسئلة الشائعة للشركة..."
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        disabled={uploadingDoc || !manualDocTitle.trim() || !manualDocText.trim()}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        حفظ النص
                      </button>
                    </div>
                  </form>
                </div>

                {/* Live Customer Test Chat */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] flex flex-col overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-[#151B27]">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                      <Sparkles className="w-4 h-4 sasa-accent-text" />
                      <span>معاينة محادثة العملاء لـ «{activeBot.companyName}»</span>
                    </div>
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                      معزول وآمن
                    </span>
                  </div>

                  <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
                    <div className="rounded-2xl rounded-tr-sm bg-slate-100 dark:bg-[#1A2130] px-3.5 py-2.5 text-xs text-slate-800 dark:text-slate-200 max-w-[85%]">
                      {activeBot.welcomeMessage}
                    </div>

                    {testHistory.map((turn) => (
                      <div
                        key={turn.id}
                        className={`flex flex-col ${
                          turn.role === 'user' ? 'items-start' : 'items-end'
                        }`}
                      >
                        <div
                          className={`rounded-2xl px-3.5 py-2.5 text-xs max-w-[88%] ${
                            turn.role === 'user'
                              ? 'sasa-accent-bg text-white'
                              : 'bg-slate-100 dark:bg-[#1A2130] text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {turn.role === 'model' ? (
                            <MarkdownRenderer content={turn.text} />
                          ) : (
                            <span>{turn.text}</span>
                          )}
                        </div>
                        {turn.citedDocs && turn.citedDocs.length > 0 && (
                          <div className="mt-1 text-[10px] text-slate-400">
                            المصادر المعتمدة: {turn.citedDocs.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={handleTestChat}
                    className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={testInput}
                      onChange={(e) => setTestInput(e.target.value)}
                      placeholder="جرّب سؤال عميل (مثال: ما هي أسعار الباقات أو سياسة الاسترجاع؟)..."
                      className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0D121B] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={chatting || !testInput.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                    >
                      {chatting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>إرسال</span>
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
