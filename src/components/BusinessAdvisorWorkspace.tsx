import React, { useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/firebase';

interface BusinessAnalysisResult {
  currency: string;
  capital: number;
  country: string;
  projectTitle: string;
  verdict: string;
  verdictSummary: string;
  marketAnalysis: {
    targetAudience: string;
    localDemand: string;
    competitionLevel: string;
    competitiveEdge: string;
  };
  financials: {
    estimatedMonthlyRevenue: number;
    estimatedMonthlyCosts: number;
    estimatedMonthlyNetProfit: number;
    breakEvenMonths: number;
    roi12MonthsPercent: number;
    budgetAllocation: Array<{ item: string; amount: number; percentage: number }>;
  };
  monthlyProjection: Array<{
    month: string;
    revenue: number;
    expenses: number;
    netProfit: number;
  }>;
  risks: Array<{
    title: string;
    level: string;
    impact: string;
    mitigation: string;
  }>;
  actionPlan: string[];
}

const SAMPLE_IDEAS = [
  {
    label: 'براند قهوة مختصة أونلاين',
    idea: 'بيع حبوب قهوة مختصة محمصة أسبوعياً مع اشتراك شهري للمنازل والشركات',
    capital: '35000',
    currency: 'SAR',
    country: 'السعودية',
    model: 'متجر إلكتروني',
  },
  {
    label: 'تطبيق صيانة منزلية فورية',
    idea: 'منصة وساطة تربط الفنيين المعتمدين (سباكة، كهرباء، تكييف) بأصحاب المنازل خلال 60 دقيقة',
    capital: '180000',
    currency: 'EGP',
    country: 'مصر',
    model: 'تطبيق / SaaS',
  },
  {
    label: 'وكالة تسويق ومحتوى قصير',
    idea: 'إدارة حسابات تيك توك وريلز وإنتاج إعلانات فيديو للمطاعم والعيادات المحلية',
    capital: '15000',
    currency: 'AED',
    country: 'الإمارات',
    model: 'خدمات / وكالة',
  },
];

export const BusinessAdvisorWorkspace: React.FC = () => {
  const [idea, setIdea] = useState(SAMPLE_IDEAS[0].idea);
  const [capital, setCapital] = useState(SAMPLE_IDEAS[0].capital);
  const [currency, setCurrency] = useState(SAMPLE_IDEAS[0].currency);
  const [country, setCountry] = useState(SAMPLE_IDEAS[0].country);
  const [businessModel, setBusinessModel] = useState(SAMPLE_IDEAS[0].model);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<BusinessAnalysisResult | null>(null);

  const handleAnalyze = async () => {
    if (!idea.trim() || Number(capital) <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/business/analyze', {
        method: 'POST',
        body: JSON.stringify({
          idea,
          capital: Number(capital),
          currency,
          country,
          businessModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إجراء التحليل المالي.');
      setResult(data as BusinessAnalysisResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إجراء الدراسة.');
    } finally {
      setBusy(false);
    }
  };

  const fmtNum = (n?: number) =>
    Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-US') : '0';

  return (
    <div className="h-full flex flex-col overflow-hidden bg-white dark:bg-[#0E1117]">
      {/* Header Bar */}
      <div className="shrink-0 px-4 md:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#121721]">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Briefcase className="w-4 h-4 sasa-accent-text" />
            <span>مساعد اتخاذ القرار التجاري والمالي</span>
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            دراسة السوق محلياً، حساب الأرباح وتوزيع رأس المال، وتحذيرك من المخاطر المحتملة قبل الاستثمار.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SAMPLE_IDEAS.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setIdea(s.idea);
                setCapital(s.capital);
                setCurrency(s.currency);
                setCountry(s.country);
                setBusinessModel(s.model);
                setResult(null);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-500/50 whitespace-nowrap cursor-pointer"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Input Form */}
        <div className="w-full lg:w-[360px] shrink-0 border-b lg:border-b-0 lg:border-l border-slate-200 dark:border-slate-800 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-50/40 dark:bg-[#10151E]">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              فكرة المشروع
            </label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="اشرح ماذا تبيع، لمن، وكيف تحقق العائد..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                رأس المال المتاح
              </label>
              <input
                type="number"
                min={1}
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                dir="ltr"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] font-mono tabular-nums text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                العملة
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
              >
                <option value="SAR">ريال سعودي (SAR)</option>
                <option value="EGP">جنيه مصري (EGP)</option>
                <option value="AED">درهم إماراتي (AED)</option>
                <option value="KWD">دينار كويتي (KWD)</option>
                <option value="USD">دولار أمريكي (USD)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                السوق المحلي
              </label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
              >
                <option value="السعودية">السعودية</option>
                <option value="مصر">مصر</option>
                <option value="الإمارات">الإمارات</option>
                <option value="الكويت">الكويت</option>
                <option value="الأردن">الأردن</option>
                <option value="المغرب">المغرب</option>
                <option value="الخليج والشرق الأوسط">السوق العربي العام</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                نموذج العمل
              </label>
              <select
                value={businessModel}
                onChange={(e) => setBusinessModel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0E14] text-xs text-slate-900 dark:text-white"
              >
                <option value="متجر إلكتروني">متجر إلكتروني</option>
                <option value="تطبيق / SaaS">تطبيق / SaaS</option>
                <option value="خدمات / وكالة">خدمات / وكالة</option>
                <option value="مشروع ميداني / مطعم">مشروع ميداني / مطعم</option>
                <option value="محتوى وتعليم رقمي">تعليم ومنتجات رقمية</option>
              </select>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy || !idea.trim() || Number(capital) <= 0}
            onClick={handleAnalyze}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl sasa-accent-bg text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <TrendingUp className="w-4 h-4" />}
            <span>دراسة الجدوى والأرباح والمخاطر</span>
          </button>
        </div>

        {/* Report Panel */}
        <div className="flex-1 min-w-0 overflow-y-auto p-4 md:p-6 space-y-6 bg-white dark:bg-[#0E1117]">
          {!result && !busy && (
            <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center">
                <TrendingUp className="w-6 h-6 sasa-accent-text" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                تقييم قرارك الاستثماري بالأرقام
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                أدخل فكرة مشروعك ورأس المال المتاح واختر السوق المحلي ليحسب صاصا التدفق النقدي لـ 6 أشهر، نقطة التعادل، والمخاطر الحرجة.
              </p>
            </div>
          )}

          {busy && (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
                <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
                <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
                <div className="h-20 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              </div>
              <div className="h-64 rounded-xl bg-slate-100 dark:bg-slate-800/60" />
            </div>
          )}

          {result && !busy && (
            <div className="space-y-6">
              {/* Executive Verdict */}
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-bold text-slate-900 dark:text-white text-base">
                    {result.projectTitle}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{result.country}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    التقييم: {result.verdict}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {result.verdictSummary}
                </p>
              </div>

              {/* Financial KPI Grid (Tabular Numerals) */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-[#121721]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    الإيراد الشهري المتوقع
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {fmtNum(result.financials?.estimatedMonthlyRevenue)}{' '}
                    <span className="text-[11px] font-normal text-slate-400">{result.currency}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-[#121721]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    صافي الربح الشهري
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {fmtNum(result.financials?.estimatedMonthlyNetProfit)}{' '}
                    <span className="text-[11px] font-normal text-slate-400">{result.currency}</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-[#121721]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    استرداد رأس المال
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                    {fmtNum(result.financials?.breakEvenMonths)}{' '}
                    <span className="text-[11px] font-normal text-slate-400">شهر</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-[#121721]">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    العائد السنوي (ROI)
                  </div>
                  <div className="mt-1 text-lg font-extrabold font-mono tabular-nums sasa-accent-text">
                    {fmtNum(result.financials?.roi12MonthsPercent)}%
                  </div>
                </div>
              </div>

              {/* Recharts 6-Month Cashflow Projection */}
              {Array.isArray(result.monthlyProjection) && result.monthlyProjection.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-[#121721] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      توقعات الإيرادات والمصروفات وصافي الربح (أول 6 أشهر)
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400">{result.currency}</span>
                  </div>
                  <div className="h-64 w-full" dir="ltr">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={result.monthlyProjection}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                        <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#0f172a',
                            border: '1px solid #334155',
                            borderRadius: '10px',
                            fontSize: '12px',
                            color: '#f8fafc',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar dataKey="revenue" name="الإيرادات" fill="#2563eb" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="التكاليف" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="netProfit" name="صافي الربح" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Local Market Study + Capital Allocation */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/40 dark:bg-[#121721]">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    تحليل السوق المحلي ({result.country})
                  </h3>
                  <dl className="space-y-2.5 text-xs">
                    <div>
                      <dt className="text-[11px] text-slate-400">الجمهور المستهدف</dt>
                      <dd className="text-slate-700 dark:text-slate-200 mt-0.5">
                        {result.marketAnalysis?.targetAudience}
                      </dd>
                    </div>
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <dt className="text-[11px] text-slate-400">حجم الطلب الفعلي</dt>
                      <dd className="text-slate-700 dark:text-slate-200 mt-0.5">
                        {result.marketAnalysis?.localDemand}
                      </dd>
                    </div>
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <dt className="text-[11px] text-slate-400">المنافسة والميزة التنافسية</dt>
                      <dd className="text-slate-700 dark:text-slate-200 mt-0.5">
                        {result.marketAnalysis?.competitionLevel} — {result.marketAnalysis?.competitiveEdge}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Capital Budget Table */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/40 dark:bg-[#121721]">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    توزيع رأس المال المقترح ({fmtNum(result.capital)} {result.currency})
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 text-[11px]">
                          <th className="py-1.5 text-right font-medium">البند</th>
                          <th className="py-1.5 text-left font-medium">النسبة</th>
                          <th className="py-1.5 text-left font-medium">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                        {(result.financials?.budgetAllocation || []).map((row, idx) => (
                          <tr key={idx}>
                            <td className="py-2 text-slate-700 dark:text-slate-200">{row.item}</td>
                            <td className="py-2 text-left font-mono tabular-nums text-slate-500">
                              {row.percentage}%
                            </td>
                            <td className="py-2 text-left font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                              {fmtNum(row.amount)} {result.currency}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Risk Warnings */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                  <span>تحذيرات المخاطر وخطة التحوّط</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(result.risks || []).map((risk, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 bg-white dark:bg-[#121721]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <AlertTriangle
                            className={`w-3.5 h-3.5 shrink-0 ${
                              risk.level === 'high'
                                ? 'text-rose-500'
                                : risk.level === 'medium'
                                  ? 'text-amber-500'
                                  : 'text-slate-400'
                            }`}
                          />
                          <span>{risk.title}</span>
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            risk.level === 'high'
                              ? 'text-rose-600 dark:text-rose-400'
                              : risk.level === 'medium'
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-500'
                          }`}
                        >
                          خطر {risk.level === 'high' ? 'مرتفع' : risk.level === 'medium' ? 'متوسط' : 'منخفض'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{risk.impact}</p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        الحل الوقائي: {risk.mitigation}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Plan */}
              {Array.isArray(result.actionPlan) && result.actionPlan.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 bg-slate-50/40 dark:bg-[#121721]">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    خطة التنفيذ العملية الأولى
                  </h3>
                  <ul className="space-y-1.5">
                    {result.actionPlan.map((step, i) => (
                      <li
                        key={i}
                        className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-300"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
