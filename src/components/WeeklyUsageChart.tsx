import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, TrendingUp } from 'lucide-react';
import { Conversation, SavedCreation } from '../types/sasa';

interface WeeklyDayPoint {
  dateKey: string;
  dayLabel: string;
  fullDateLabel: string;
  messages: number;
  aiUsage: number;
  creations: number;
}

interface WeeklyUsageChartProps {
  conversations: Conversation[];
  creations: SavedCreation[];
  activeUserId?: string;
  activeUserName?: string;
}

function getLocalDateKey(timestamp: number): string {
  const d = new Date(timestamp);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    name?: string;
    value?: number;
    color?: string;
    payload?: WeeklyDayPoint;
  }>;
}

const ChartTooltipContent: React.FC<CustomTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div
      dir="rtl"
      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-[#0F141D]/95 backdrop-blur-sm px-3.5 py-2.5 shadow-lg text-xs space-y-1.5 min-w-[175px]"
    >
      <div className="font-semibold text-slate-900 dark:text-white border-b border-slate-200/80 dark:border-slate-800 pb-1">
        {point.dayLabel} · <span className="font-normal text-slate-500 dark:text-slate-400">{point.fullDateLabel}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600 dark:text-slate-300">الرسائل</span>
        <span className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400">
          {point.messages}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-600 dark:text-slate-300">استخدام الذكاء</span>
        <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
          {point.aiUsage}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-200/60 dark:border-slate-800/80">
        <span className="text-slate-500 dark:text-slate-400">تطبيقات ووسائط</span>
        <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
          {point.creations}
        </span>
      </div>
    </div>
  );
};

export const WeeklyUsageChart: React.FC<WeeklyUsageChartProps> = ({
  conversations,
  creations,
  activeUserId,
  activeUserName,
}) => {
  const [chartType, setChartType] = useState<'area' | 'bar'>('area');
  const [scope, setScope] = useState<'all' | 'active'>('all');
  const [showMessages, setShowMessages] = useState(true);
  const [showAiUsage, setShowAiUsage] = useState(true);

  const { series, totalMessages, totalAiUsage, totalCreations, peakDayLabel } = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dayFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' });
    const fullDateFmt = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
    });

    const daysMap = new Map<string, WeeklyDayPoint>();
    const orderedKeys: string[] = [];

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = getLocalDateKey(d.getTime());
      orderedKeys.push(key);
      daysMap.set(key, {
        dateKey: key,
        dayLabel: offset === 0 ? 'اليوم' : dayFmt.format(d),
        fullDateLabel: fullDateFmt.format(d),
        messages: 0,
        aiUsage: 0,
        creations: 0,
      });
    }

    const scopedConversations =
      scope === 'active' && activeUserId
        ? conversations.filter((c) => !c.userId || c.userId === activeUserId)
        : conversations;

    const scopedCreations =
      scope === 'active' && activeUserId
        ? creations.filter((c) => !c.userId || c.userId === activeUserId)
        : creations;

    for (const conv of scopedConversations) {
      for (const msg of conv.messages || []) {
        const ts = msg.createdAt || conv.updatedAt;
        if (!ts) continue;
        const bucket = daysMap.get(getLocalDateKey(ts));
        if (!bucket) continue;
        bucket.messages += 1;
        if (msg.role === 'model' && !msg.error) {
          bucket.aiUsage += 1;
        }
      }
    }

    for (const item of scopedCreations) {
      if (!item.createdAt) continue;
      const bucket = daysMap.get(getLocalDateKey(item.createdAt));
      if (!bucket) continue;
      bucket.creations += 1;
      bucket.aiUsage += 1;
    }

    const points = orderedKeys.map((k) => daysMap.get(k)!);
    let msgSum = 0;
    let aiSum = 0;
    let crSum = 0;
    let peakPoint: WeeklyDayPoint | null = null;

    for (const p of points) {
      msgSum += p.messages;
      aiSum += p.aiUsage;
      crSum += p.creations;
      if (!peakPoint || p.messages + p.aiUsage > peakPoint.messages + peakPoint.aiUsage) {
        peakPoint = p;
      }
    }

    const peakLabel =
      peakPoint && peakPoint.messages + peakPoint.aiUsage > 0
        ? peakPoint.dayLabel
        : '—';

    return {
      series: points,
      totalMessages: msgSum,
      totalAiUsage: aiSum,
      totalCreations: crSum,
      peakDayLabel: peakLabel,
    };
  }, [conversations, creations, scope, activeUserId]);

  const handleToggleMessages = () => {
    if (showMessages && !showAiUsage) return;
    setShowMessages((v) => !v);
  };

  const handleToggleAiUsage = () => {
    if (showAiUsage && !showMessages) return;
    setShowAiUsage((v) => !v);
  };

  return (
    <section
      aria-label="تطور استخدام الذكاء الاصطناعي والرسائل خلال الأسبوع"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121721] p-5 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            تطور استخدام الذكاء الاصطناعي والرسائل خلال الأسبوع
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            إحصاء يومي فعلي للرسائل ومهام الذكاء الاصطناعي والأعمال المنتجة خلال آخر 7 أيام.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeUserId && (
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  scope === 'all'
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                كل المستخدمين
              </button>
              <button
                type="button"
                onClick={() => setScope('active')}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  scope === 'active'
                    ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {activeUserName || 'المستخدم النشط'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] border border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setChartType('area')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                chartType === 'area'
                  ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>منحنى</span>
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                chartType === 'bar'
                  ? 'bg-white dark:bg-[#1E2634] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>أعمدة</span>
            </button>
          </div>
        </div>
      </div>

      {/* Unboxed Summary Figures & Interactive Series Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200/80 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              الرسائل (7 أيام)
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {totalMessages}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              استخدام الذكاء الاصطناعي
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {totalAiUsage}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              تطبيقات ووسائط منشأة
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
              {totalCreations}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              ذروة النشاط
            </div>
            <div className="text-lg font-bold text-slate-900 dark:text-white">
              {peakDayLabel}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMessages}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-opacity cursor-pointer ${
              showMessages
                ? 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-400 opacity-60'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 shrink-0" />
            <span>الرسائل</span>
          </button>
          <button
            type="button"
            onClick={handleToggleAiUsage}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-opacity cursor-pointer ${
              showAiUsage
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-400 opacity-60'
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 shrink-0" />
            <span>استخدام الذكاء الاصطناعي</span>
          </button>
        </div>
      </div>

      {/* Recharts Interactive Container */}
      <div className="w-full h-[270px] min-w-0" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'area' ? (
            <AreaChart
              data={series}
              margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id="sasaMsgFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="sasaAiFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#64748B"
                strokeOpacity={0.18}
                vertical={false}
              />
              <XAxis
                dataKey="dayLabel"
                tick={{ fill: '#94A3B8', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<ChartTooltipContent />} />
              {showMessages && (
                <Area
                  type="monotone"
                  dataKey="messages"
                  name="الرسائل"
                  stroke="#3B82F6"
                  strokeWidth={2.5}
                  fill="url(#sasaMsgFill)"
                  activeDot={{ r: 5, strokeWidth: 0 }}
                />
              )}
              {showAiUsage && (
                <Area
                  type="monotone"
                  dataKey="aiUsage"
                  name="استخدام الذكاء الاصطناعي"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  fill="url(#sasaAiFill)"
                  activeDot={{ r: 5, strokeWidth: 0 }}
                />
              )}
            </AreaChart>
          ) : (
            <BarChart
              data={series}
              margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
              barGap={6}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="#64748B"
                strokeOpacity={0.18}
                vertical={false}
              />
              <XAxis
                dataKey="dayLabel"
                tick={{ fill: '#94A3B8', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<ChartTooltipContent />} />
              {showMessages && (
                <Bar
                  dataKey="messages"
                  name="الرسائل"
                  fill="#3B82F6"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
              )}
              {showAiUsage && (
                <Bar
                  dataKey="aiUsage"
                  name="استخدام الذكاء الاصطناعي"
                  fill="#10B981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={28}
                />
              )}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </section>
  );
};
