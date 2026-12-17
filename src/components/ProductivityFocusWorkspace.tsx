import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Coffee,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

interface FocusTask {
  id: string;
  title: string;
  assignee: string;
  estimateMin: number;
  priority: 'high' | 'medium' | 'low';
  done: boolean;
}

interface ScheduleSlot {
  timeSlot: string;
  taskTitle: string;
  assignee: string;
  mode: string;
  durationMin: number;
  reason: string;
}

interface ProductivityPlan {
  productivityDiagnosis: string;
  recommendedWorkBlockMin: number;
  recommendedBreakMin: number;
  nextBreakTip: string;
  schedule: ScheduleSlot[];
  teamTips: string[];
}

const STORAGE_KEY = 'sasamind_focus_state_v1';

const DEFAULT_TASKS: FocusTask[] = [
  {
    id: 't1',
    title: 'تطوير واجهات السيرفر وتجربة الأداء',
    assignee: 'مصطفى محمد',
    estimateMin: 50,
    priority: 'high',
    done: false,
  },
  {
    id: 't2',
    title: 'مراجعة اختبارات الجودة QA للنماذج',
    assignee: 'أحمد علي',
    estimateMin: 35,
    priority: 'high',
    done: false,
  },
  {
    id: 't3',
    title: 'تحسين تجربة المستخدم والخطوط العربية',
    assignee: 'سارة حسن',
    estimateMin: 40,
    priority: 'medium',
    done: false,
  },
];

export const ProductivityFocusWorkspace: React.FC = () => {
  const [developerName, setDeveloperName] = useState('مصطفى محمد');
  const [teamMembers, setTeamMembers] = useState<string[]>([
    'مصطفى محمد',
    'أحمد علي',
    'سارة حسن',
  ]);
  const [newMemberName, setNewMemberName] = useState('');
  const [tasks, setTasks] = useState<FocusTask[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { tasks?: FocusTask[] };
        if (Array.isArray(parsed.tasks) && parsed.tasks.length > 0) return parsed.tasks;
      }
    } catch {
      // ignore
    }
    return DEFAULT_TASKS;
  });

  const [completedPomodoros, setCompletedPomodoros] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { completedPomodoros?: number };
        if (typeof parsed.completedPomodoros === 'number') return parsed.completedPomodoros;
      }
    } catch {
      // ignore
    }
    return 2;
  });

  const [timerMode, setTimerMode] = useState<'work' | 'break'>('work');
  const [workMinutes, setWorkMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);

  const [energyLevel, setEnergyLevel] = useState<'high' | 'medium' | 'tired'>('high');
  const [workHoursGoal, setWorkHoursGoal] = useState(6);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('مصطفى محمد');
  const [newTaskEstimate, setNewTaskEstimate] = useState(40);
  const [newTaskPriority, setNewTaskPriority] = useState<'high' | 'medium' | 'low'>('high');

  const [loadingPlan, setLoadingPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [plan, setPlan] = useState<ProductivityPlan | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ tasks, completedPomodoros, developerName, teamMembers })
      );
    } catch {
      // ignore
    }
  }, [tasks, completedPomodoros, developerName, teamMembers]);

  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (timerMode === 'work') {
            setCompletedPomodoros((c) => c + 1);
            setTimerMode('break');
            return breakMinutes * 60;
          }
          setTimerMode('work');
          return workMinutes * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, timerMode, workMinutes, breakMinutes]);

  const switchMode = (nextMode: 'work' | 'break', customMin?: number) => {
    setRunning(false);
    setTimerMode(nextMode);
    if (nextMode === 'work') {
      const m = customMin ?? workMinutes;
      setWorkMinutes(m);
      setSecondsLeft(m * 60);
    } else {
      const m = customMin ?? breakMinutes;
      setBreakMinutes(m);
      setSecondsLeft(m * 60);
    }
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    setTasks((prev) => [
      {
        id: crypto.randomUUID(),
        title: newTaskTitle.trim(),
        assignee: newTaskAssignee || developerName,
        estimateMin: Math.max(10, Math.min(240, Number(newTaskEstimate) || 30)),
        priority: newTaskPriority,
        done: false,
      },
      ...prev,
    ]);
    setNewTaskTitle('');
  };

  const handleAddMember = () => {
    const clean = newMemberName.trim();
    if (!clean || teamMembers.includes(clean)) return;
    setTeamMembers((prev) => [...prev, clean]);
    setNewMemberName('');
  };

  const handleGeneratePlan = async () => {
    if (loadingPlan) return;
    setLoadingPlan(true);
    setPlanError(null);
    try {
      const res = await fetch('/api/productivity/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          developerName,
          teamMembers,
          tasks,
          completedPomodoros,
          currentHour: new Date().getHours(),
          energyLevel,
          workHoursGoal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر توليد الخطة الإنتاجية.');
      setPlan(data as ProductivityPlan);
      if (data.recommendedWorkBlockMin && data.recommendedBreakMin) {
        setWorkMinutes(data.recommendedWorkBlockMin);
        setBreakMinutes(data.recommendedBreakMin);
        if (!running && timerMode === 'work') {
          setSecondsLeft(data.recommendedWorkBlockMin * 60);
        }
      }
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'حدث خطأ أثناء تنظيم الجدول.');
    } finally {
      setLoadingPlan(false);
    }
  };

  const teamChartData = useMemo(() => {
    const map = new Map<string, { name: string; pendingMin: number; doneMin: number }>();
    for (const member of teamMembers) {
      map.set(member, { name: member, pendingMin: 0, doneMin: 0 });
    }
    for (const t of tasks) {
      const row = map.get(t.assignee) || { name: t.assignee, pendingMin: 0, doneMin: 0 };
      if (t.done) row.doneMin += t.estimateMin;
      else row.pendingMin += t.estimateMin;
      map.set(t.assignee, row);
    }
    return Array.from(map.values());
  }, [tasks, teamMembers]);

  const minsDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsDisplay = String(secondsLeft % 60).padStart(2, '0');
  const doneCount = tasks.filter((t) => t.done).length;

  return (
    <div className="h-full overflow-y-auto px-4 md:px-8 py-6">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <h1 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2.5">
              <Timer className="w-6 h-6 sasa-accent-text shrink-0" />
              <span>مساعد التركيز وإدارة وقت المطور ({developerName} وفريقه)</span>
            </h1>
            <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400">
              مؤقت عمل عميق، توزيع مهام الفريق، واقتراح ذكي لأوقات الراحة والجدول اليومي لرفع سرعة الإنجاز.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>جلسات اليوم: <strong className="text-slate-900 dark:text-white">{completedPomodoros}</strong></span>
            <span aria-hidden="true">·</span>
            <span>المنجز: <strong className="text-emerald-600 dark:text-emerald-400">{doneCount}/{tasks.length}</strong></span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Focus Timer + Team Config */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 space-y-4 text-center">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0E1117]">
                <button
                  type="button"
                  onClick={() => switchMode('work', 25)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    timerMode === 'work' && workMinutes === 25
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  تركيز 25د
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('work', 50)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    timerMode === 'work' && workMinutes === 50
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  عمق 50د
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('break', breakMinutes)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    timerMode === 'break'
                      ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  راحة {breakMinutes}د
                </button>
              </div>

              <div
                dir="ltr"
                className="text-5xl font-extrabold font-mono tabular-nums tracking-tight text-slate-900 dark:text-white py-2"
              >
                {minsDisplay}:{secsDisplay}
              </div>

              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl sasa-accent-bg text-white text-xs font-semibold cursor-pointer"
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{running ? 'إيقاف مؤقت' : 'بدء الجلسة'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft((timerMode === 'work' ? workMinutes : breakMinutes) * 60);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>إعادة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCompletedPomodoros((c) => c + 1);
                    switchMode('break', breakMinutes);
                  }}
                  title="تسجيل جلسة مكتملة والانتقال للاستراحة"
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-medium hover:bg-emerald-500/10 cursor-pointer"
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>تسجيل + استراحة</span>
                </button>
              </div>
            </div>

            {/* Team & Energy Parameters */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Users className="w-4 h-4 sasa-accent-text" />
                <span>فريق العمل ومستوى الطاقة</span>
              </h3>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    قائد الفريق
                  </label>
                  <input
                    type="text"
                    value={developerName}
                    onChange={(e) => setDeveloperName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    حالة التركيز الحالية
                  </label>
                  <select
                    value={energyLevel}
                    onChange={(e) => setEnergyLevel(e.target.value as 'high' | 'medium' | 'tired')}
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="high">تركيز عالٍ</option>
                    <option value="medium">طاقة متوسطة</option>
                    <option value="tired">مجهد — أحتاج فواصل</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">ساعات الإنجاز اليومية المستهدفة:</span>
                <input
                  type="number"
                  min={1}
                  max={14}
                  value={workHoursGoal}
                  onChange={(e) => setWorkHoursGoal(Math.max(1, Math.min(14, Number(e.target.value) || 6)))}
                  className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs font-mono text-center"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-slate-400">
                  أعضاء الفريق: {teamMembers.join(' · ')}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    placeholder="إضافة مطور للفريق..."
                    className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddMember}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    إضافة
                  </button>
                </div>
              </div>

              {planError && (
                <div className="p-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-500">
                  {planError}
                </div>
              )}

              <button
                type="button"
                onClick={handleGeneratePlan}
                disabled={loadingPlan}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl sasa-accent-bg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {loadingPlan ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري هندسة جدول اليوم للفريق...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>تنظيم المهام واقتراح أوقات الراحة بالذكاء الاصطناعي</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Tasks + Chart + AI Schedule */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <CheckSquare className="w-4 h-4 sasa-accent-text" />
                <span>قائمة مهام السبرنت اليومية</span>
              </h3>

              <form onSubmit={handleAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="أضف مهمة برمجية جديدة..."
                  className="sm:col-span-5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs"
                />
                <select
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  className="sm:col-span-3 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs"
                >
                  {teamMembers.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={10}
                  max={240}
                  value={newTaskEstimate}
                  onChange={(e) => setNewTaskEstimate(Number(e.target.value) || 30)}
                  className="sm:col-span-2 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0E1117] text-xs font-mono text-center"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 flex items-center justify-center gap-1 px-3 py-2 rounded-xl sasa-accent-bg text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة</span>
                </button>
              </form>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {tasks.map((t) => (
                  <div key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                    <label className="flex items-center gap-2.5 min-w-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={t.done}
                        onChange={() =>
                          setTasks((prev) =>
                            prev.map((item) => (item.id === t.id ? { ...item, done: !item.done } : item))
                          )
                        }
                        className="rounded border-slate-400 cursor-pointer"
                      />
                      <span
                        className={`text-xs truncate ${
                          t.done ? 'line-through text-slate-400' : 'font-medium text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {t.title}
                      </span>
                    </label>
                    <div className="flex items-center gap-3 shrink-0 text-[11px] text-slate-400">
                      <span>{t.assignee}</span>
                      <span className="font-mono tabular-nums">{t.estimateMin}د</span>
                      <button
                        type="button"
                        onClick={() => setTasks((prev) => prev.filter((item) => item.id !== t.id))}
                        className="text-slate-400 hover:text-red-500 cursor-pointer"
                        title="حذف المهمة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Team Workload Chart */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-2">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                توزيع أحمال المهام على الفريق (بالدقائق)
              </h3>
              <div className="h-44 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={teamChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F141D',
                        borderColor: '#1E293B',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                    />
                    <Bar dataKey="pendingMin" name="قيد التنفيذ (د)" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="doneMin" name="منجز (د)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {plan && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      الخطة اليومية الذكية لـ {developerName} وفريقه
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      إيقاع مقترح: {plan.recommendedWorkBlockMin}د عمل · {plan.recommendedBreakMin}د راحة
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {plan.productivityDiagnosis}
                  </p>
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    توصية الاستراحة القادمة: {plan.nextBreakTip}
                  </p>
                </div>

                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {plan.schedule?.map((slot, i) => (
                    <div key={i} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {slot.taskTitle}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {slot.assignee} · {slot.mode} · {slot.reason}
                        </div>
                      </div>
                      <div className="text-left font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                        <div>{slot.timeSlot}</div>
                        <div>{slot.durationMin}د</div>
                      </div>
                    </div>
                  ))}
                </div>

                {plan.teamTips?.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      توصيات تسريع تسليم الفريق
                    </div>
                    <ul className="list-disc list-inside space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {plan.teamTips.map((tip, idx) => (
                        <li key={idx}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
