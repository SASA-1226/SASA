import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Loader2,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { BillingStatusSnapshot, WalletSubscriptionItem } from '../types/sasa';

interface OrangeCashModalProps {
  open: boolean;
  onClose: () => void;
  billingStatus: BillingStatusSnapshot;
  isSignedIn: boolean;
  onRefreshStatus: () => Promise<void>;
  onOpenAuth: () => void;
}

const PRO_CAPABILITIES = [
  'محول الأفكار إلى واجهات تطبيقات تفاعلية جاهزة (Text-to-UI)',
  'مصحح الأخطاء الذاتي وكاشف الأكواد المسروقة وحقوق الملكية',
  'محاكي الأداء واستهلاك البطارية والذاكرة RAM قبل التشغيل',
  'مولد سيناريوهات اختبار QA التلقائية قبل الإطلاق',
  'مدرب الكود التعليمي صوت وصورة + المستشار المالي + التسويق الفيروسي',
];

const FREE_CAPABILITIES = [
  'المحادثة الذكية، البحث الحي في الويب، وتوليد الصور والفيديو والصوت',
  'محرك الأكواد الحي (HTML / JS / Python Pyodide)',
  'محرك الخرائط الذهنية التفاعلية وإدارة وقت المطور (مصطفى محمد وفريقه)',
  'نظام المعرفة الموثق (RAG) ومقارنة النماذج ومركز الهندسة والاختبارات',
];

export const OrangeCashModal: React.FC<OrangeCashModalProps> = ({
  open,
  onClose,
  billingStatus,
  isSignedIn,
  onRefreshStatus,
  onOpenAuth,
}) => {
  const [selectedPlan, setSelectedPlan] = useState<'pro_monthly' | 'pro_quarterly' | 'pro_yearly'>(
    'pro_monthly'
  );
  const [senderNumber, setSenderNumber] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedWallet, setCopiedWallet] = useState(false);

  const [adminSubs, setAdminSubs] = useState<WalletSubscriptionItem[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const walletNumber = billingStatus.orangeCashNumber || '01214899889';
  const selectedPlanObj =
    billingStatus.plans.find((p) => p.id === selectedPlan) || {
      id: 'pro_monthly',
      label: 'الباقة الشهرية',
      amountEgp: 199,
      durationDays: 30,
    };

  const fetchAdminQueue = useCallback(async () => {
    if (!billingStatus.isDeveloper || !isSignedIn) return;
    setLoadingAdmin(true);
    try {
      const res = await authFetch('/api/billing/admin/subscriptions');
      if (res.ok) {
        const data = (await res.json()) as { subscriptions?: WalletSubscriptionItem[] };
        setAdminSubs(data.subscriptions || []);
      }
    } catch {
      // ignore non-developer errors
    } finally {
      setLoadingAdmin(false);
    }
  }, [billingStatus.isDeveloper, isSignedIn]);

  useEffect(() => {
    if (open && billingStatus.isDeveloper && isSignedIn) {
      fetchAdminQueue();
    }
  }, [open, billingStatus.isDeveloper, isSignedIn, fetchAdminQueue]);

  if (!open) return null;

  const handleCopyWallet = async () => {
    try {
      await navigator.clipboard.writeText(walletNumber);
      setCopiedWallet(true);
      setTimeout(() => setCopiedWallet(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmitReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const payload = JSON.stringify({
        planTier: selectedPlan,
        senderNumber: senderNumber.trim(),
        transactionRef: transactionRef.trim(),
        notes: notes.trim(),
      });
      const res = isSignedIn
        ? await authFetch('/api/billing/orange-cash/submit', {
            method: 'POST',
            body: payload,
          })
        : await fetch('/api/billing/orange-cash/submit', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تسجيل طلب التحويل.');
      }
      setFeedback({
        kind: 'ok',
        text: data.message || `تم تسجيل طلب التحويل إلى ${walletNumber} بنجاح.`,
      });
      setTransactionRef('');
      setNotes('');
      await onRefreshStatus();
      if (billingStatus.isDeveloper) await fetchAdminQueue();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'تعذر إرسال بيانات التحويل.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminReview = async (subscriptionId: string, decision: 'active' | 'rejected') => {
    setReviewingId(subscriptionId);
    try {
      const res = await authFetch('/api/billing/admin/review', {
        method: 'POST',
        body: JSON.stringify({ subscriptionId, decision }),
      });
      if (res.ok) {
        await Promise.all([fetchAdminQueue(), onRefreshStatus()]);
      }
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="الترقية إلى SasaMind Pro عبر أورنج كاش"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                الاشتراك الاحترافي SasaMind Pro · محفظة أورنج كاش
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                الأدوات الأساسية مجانية بالكامل، والأدوات الهندسية الحصرية تفتح فور تفعيل الاشتراك
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current Status Strip */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D111A] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck
                className={`w-5 h-5 ${billingStatus.isPro ? 'text-emerald-500' : 'text-amber-500'}`}
              />
              <div className="text-xs">
                <span className="font-semibold">حالة الحساب الحالية: </span>
                <span
                  className={`font-bold ${
                    billingStatus.isPro ? 'text-emerald-500' : 'text-amber-500'
                  }`}
                >
                  {billingStatus.isDeveloper
                    ? 'حساب المطوّر (Pro مفعّل تلقائياً)'
                    : billingStatus.isPro
                      ? 'اشتراك SasaMind Pro مفعّل'
                      : 'الخطة المجانية (الأدوات الحصرية مغلقة)'}
                </span>
              </div>
            </div>
            {!isSignedIn && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                سجّل الدخول لربط اشتراكك بحسابك الدائم
              </button>
            )}
          </div>

          {/* Free vs Pro Split */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  الجزء المجاني المفتوح للجميع
                </h3>
                <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  0 EGP
                </span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {FREE_CAPABILITIES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-amber-500/40 bg-amber-500/[0.04] p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-amber-600 dark:text-amber-400">
                  مزايا SasaMind Pro الحصرية
                </h3>
                <span className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                  أورنج كاش
                </span>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-200 leading-relaxed">
                {PRO_CAPABILITIES.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Official Orange Cash Wallet Card */}
          <div className="rounded-xl border border-orange-500/40 bg-gradient-to-l from-orange-500/10 to-amber-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-orange-600 dark:text-orange-400">
                <Wallet className="w-4 h-4" />
                <span>التحويل المباشر عبر محفظة أورنج كاش (Orange Cash)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                حوّل قيمة الباقة المختارة من محفظتك أو عبر كود{' '}
                <span dir="ltr" className="font-mono font-semibold">
                  #7115*
                </span>{' '}
                إلى الرقم الرسمي التالي ثم أدخل رقم المرجع:
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                dir="ltr"
                className="px-3.5 py-2 rounded-lg border border-orange-500/40 bg-white dark:bg-[#0D111A] font-mono text-base font-bold tracking-wider tabular-nums text-orange-600 dark:text-orange-400"
              >
                {walletNumber}
              </span>
              <button
                type="button"
                onClick={handleCopyWallet}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold cursor-pointer"
              >
                {copiedWallet ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedWallet ? 'تم النسخ' : 'نسخ الرقم'}</span>
              </button>
            </div>
          </div>

          {/* Plan Selection + Transfer Verification Form */}
          <form onSubmit={handleSubmitReceipt} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-2">1. اختر الباقة المطلوبة</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {billingStatus.plans.map((plan) => {
                  const active = selectedPlan === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlan(plan.id)}
                      className={`text-right p-3 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'border-orange-500 bg-orange-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="text-xs font-bold">{plan.label}</div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="font-mono text-base font-bold tabular-nums text-orange-600 dark:text-orange-400">
                          {plan.amountEgp} ج.م
                        </span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {plan.durationDays} يوم
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1.5">
                  2. رقم المحفظة المحوّل منها (11 رقم)
                </label>
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    dir="ltr"
                    required
                    value={senderNumber}
                    onChange={(e) => setSenderNumber(e.target.value)}
                    placeholder="012xxxxxxxx"
                    className="w-full pr-9 pl-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111A] font-mono text-xs text-left focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5">
                  3. رقم مرجع عملية التحويل (من رسالة أورنج كاش)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="مثال: OC84920144"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111A] font-mono text-xs text-left focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                ملاحظة اختيارية للمطور (تُحفظ مشفرة بـ AES-256)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="مثال: تم التحويل الساعة 4:30 عصراً"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D111A] text-xs focus:outline-none focus:border-orange-500"
              />
            </div>

            {feedback && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  feedback.kind === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
                }`}
              >
                {feedback.text}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                المبلغ المطلوب:{' '}
                <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {selectedPlanObj.amountEgp} EGP
                </span>{' '}
                · إلى{' '}
                <span dir="ltr" className="font-mono tabular-nums">
                  {walletNumber}
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>تأكيد وإرسال طلب التفعيل</span>
              </button>
            </div>
          </form>

          {/* User's Submitted Wallet Requests */}
          {billingStatus.subscriptions.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                سجل طلبات التحويل الخاصة بك
              </h3>
              <div className="space-y-1.5">
                {billingStatus.subscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="font-semibold">{sub.transactionRef}</span>
                      <span className="text-slate-400">·</span>
                      <span>{sub.amountEgp} ج.م</span>
                      <span className="text-slate-400">·</span>
                      <span dir="ltr">{sub.senderNumber}</span>
                    </div>
                    <span
                      className={`font-semibold ${
                        sub.status === 'active'
                          ? 'text-emerald-500'
                          : sub.status === 'rejected'
                            ? 'text-red-500'
                            : 'text-amber-500'
                      }`}
                    >
                      {sub.status === 'active'
                        ? 'مفعّل'
                        : sub.status === 'rejected'
                          ? 'مرفوض'
                          : 'قيد المراجعة'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Developer Review Queue */}
          {billingStatus.isDeveloper && (
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  لوحة المطوّر: مراجعة تحويلات أورنج كاش ({walletNumber})
                </h3>
                <button
                  type="button"
                  onClick={fetchAdminQueue}
                  disabled={loadingAdmin}
                  className="text-[11px] font-semibold text-blue-500 hover:underline cursor-pointer"
                >
                  {loadingAdmin ? 'جاري التحديث...' : 'تحديث السجل'}
                </button>
              </div>
              {adminSubs.length === 0 ? (
                <p className="text-[11px] text-slate-400">لا توجد طلبات تحويل مسجلة بعد.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {adminSubs.map((sub) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="font-mono text-[11px] tabular-nums">
                          مرجع: <strong>{sub.transactionRef}</strong> · من:{' '}
                          <span dir="ltr">{sub.senderNumber}</span> · {sub.amountEgp} EGP
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {sub.userEmail || sub.userUid} · الحالة:{' '}
                          <span
                            className={
                              sub.status === 'active'
                                ? 'text-emerald-500 font-semibold'
                                : sub.status === 'rejected'
                                  ? 'text-red-500 font-semibold'
                                  : 'text-amber-500 font-semibold'
                            }
                          >
                            {sub.status}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {sub.status !== 'active' && (
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => handleAdminReview(sub.id, 'active')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>تفعيل</span>
                          </button>
                        )}
                        {sub.status !== 'rejected' && (
                          <button
                            type="button"
                            disabled={reviewingId === sub.id}
                            onClick={() => handleAdminReview(sub.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-500/40 text-red-500 hover:bg-red-500/10 text-[11px] font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>رفض</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
