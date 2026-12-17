import React from 'react';
import { Crown, Lock, MessageSquare, Wallet } from 'lucide-react';

interface ProPaywallBannerProps {
  toolTitle: string;
  orangeCashNumber: string;
  onOpenOrangeCash: () => void;
  onBackToFreeChat: () => void;
}

export const ProPaywallBanner: React.FC<ProPaywallBannerProps> = ({
  toolTitle,
  orangeCashNumber,
  onOpenOrangeCash,
  onBackToFreeChat,
}) => {
  return (
    <div className="h-full w-full flex items-center justify-center p-6 overflow-y-auto bg-white dark:bg-[#0E1117]">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#131720] p-6 md:p-8 space-y-5 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500">
          <Lock className="w-6 h-6" />
        </div>

        <div className="space-y-2">
          <div className="text-xs font-mono font-bold uppercase tracking-wider text-amber-500">
            SasaMind Pro · ميزة حصرية مدفوعة
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{toolTitle}</h2>
          <p className="text-xs md:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
            هذه الأداة المتقدمة جزء من باقة <strong className="text-amber-500">SasaMind Pro</strong>{' '}
            المخصصة للمطورين ورواد الأعمال. يمكنك تفعيل الاشتراك فوراً عبر محفظة{' '}
            <strong>أورنج كاش</strong>، أو الاستمرار في استخدام الأدوات الأساسية المجانية.
          </p>
        </div>

        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 flex flex-wrap items-center justify-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-orange-600 dark:text-orange-400">
            <Wallet className="w-4 h-4" />
            <span>محفظة أورنج كاش:</span>
          </span>
          <span
            dir="ltr"
            className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white"
          >
            {orangeCashNumber}
          </span>
          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            · ابتداءً من 199 ج.م / شهر
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onOpenOrangeCash}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold cursor-pointer"
          >
            <Crown className="w-4 h-4" />
            <span>التفعيل عبر أورنج كاش ({orangeCashNumber})</span>
          </button>

          <button
            type="button"
            onClick={onBackToFreeChat}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>العودة للأدوات المجانية</span>
          </button>
        </div>
      </div>
    </div>
  );
};
