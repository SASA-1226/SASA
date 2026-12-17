import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  Flame,
  HardDriveDownload,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';

interface TelemetryData {
  timestamp: number;
  uptimeSec: number;
  cpuPercent: number;
  cpuCores: number;
  loadAvg1m: number;
  ramUsedMb: number;
  ramTotalMb: number;
  ramPercent: number;
  processRssMb: number;
  heapUsedMb: number;
  eventLoopLagMs: number;
  gpuStatus: string;
  activeUsersCount: number;
  concurrentRequests: number;
  queueLength: number;
  maxQueueDepth: number;
  shedRequestsCount: number;
  deduplicatedRequestsCount: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  errorRatePercent: number;
  totalRequests: number;
  failedRequests: number;
  measuredAvailabilityPercent: number;
  availabilityTargets: Array<{ phase: string; targetPercent: string; status: string }>;
  dbPool: {
    dbConnected: boolean;
    totalCount: number;
    idleCount: number;
    waitingCount: number;
    maxConnections: number;
    minConnections: number;
    statementTimeoutMs: number;
    totalQueries: number;
    failedQueries: number;
    lastLatencyMs: number;
  };
  instances: Array<{
    id: string;
    zone: string;
    status: string;
    activeConnections: number;
    totalHandled: number;
    errorCount: number;
    ewmaLatencyMs: number;
  }>;
  autoScaler: {
    minReplicas: number;
    maxReplicas: number;
    currentReplicas: number;
    lastScaleAction: string;
  };
  providerCircuits: Array<{
    model: string;
    state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
    consecutiveFailures: number;
    totalCalls: number;
    totalFailures: number;
    lastError: string | null;
  }>;
  alerts: Array<{
    id: string;
    severity: 'critical' | 'warning' | 'info';
    metric: string;
    message: string;
  }>;
}

interface ChaosReport {
  executedAt: number;
  totalScenarios: number;
  passedScenarios: number;
  maxTestedRps: number;
  maxConcurrentBurst: number;
  measuredAvailabilityAfterFaults: number;
  scenarios: Array<{
    id: string;
    title: string;
    passed: boolean;
    durationMs: number;
    metrics: Record<string, string | number | boolean>;
    details: string;
  }>;
}

interface BackupVerifyResult {
  integrityVerified: boolean;
  sha256: string;
  bytes: number;
  counts: Record<string, number>;
  verifiedAt: number;
}

export const HaMonitoringWorkspace: React.FC = () => {
  const [telemetry, setTelemetry] = useState<TelemetryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningChaos, setRunningChaos] = useState(false);
  const [chaosReport, setChaosReport] = useState<ChaosReport | null>(null);
  const [verifyingBackup, setVerifyingBackup] = useState(false);
  const [backupResult, setBackupResult] = useState<BackupVerifyResult | null>(null);

  const loadTelemetry = useCallback(async () => {
    try {
      const res = await apiFetch('/api/ha/telemetry');
      if (res.ok) {
        setTelemetry((await res.json()) as TelemetryData);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTelemetry();
    const id = window.setInterval(loadTelemetry, 5000);
    return () => window.clearInterval(id);
  }, [loadTelemetry]);

  const handleRunChaos = async () => {
    setRunningChaos(true);
    try {
      const res = await apiFetch('/api/ha/chaos-test', { method: 'POST' });
      if (res.ok) {
        setChaosReport((await res.json()) as ChaosReport);
        await loadTelemetry();
      }
    } finally {
      setRunningChaos(false);
    }
  };

  const handleVerifyBackup = async () => {
    setVerifyingBackup(true);
    try {
      const res = await apiFetch('/api/ha/backup/verify-restore', { method: 'POST' });
      if (res.ok) {
        setBackupResult((await res.json()) as BackupVerifyResult);
      }
    } finally {
      setVerifyingBackup(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 md:p-6 bg-white dark:bg-[#0E1117] text-slate-900 dark:text-slate-100">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono text-emerald-500 font-semibold">
              <Server className="w-4 h-4" />
              <span>ZERO-DOWNTIME HA · AUTO-SCALING · CIRCUIT BREAKER · BACKPRESSURE</span>
            </div>
            <h1 className="text-lg md:text-xl font-bold">
              لوحة التوافر العالي والمراقبة واختبارات الأعطال (Zero-Downtime HA)
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleVerifyBackup}
              disabled={verifyingBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
            >
              {verifyingBackup ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <HardDriveDownload className="w-3.5 h-3.5" />
              )}
              <span>فحص واستعادة النسخة الاحتياطية</span>
            </button>
            <button
              type="button"
              onClick={handleRunChaos}
              disabled={runningChaos}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              {runningChaos ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Flame className="w-3.5 h-3.5" />
              )}
              <span>تشغيل اختبارات الضغط والأعطال (8 سيناريوهات)</span>
            </button>
            <button
              type="button"
              onClick={loadTelemetry}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="تحديث فوري"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Active Alerts */}
        {telemetry && telemetry.alerts.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4" />
              <span>تنبيهات المراقبة النشطة ({telemetry.alerts.length})</span>
            </div>
            {telemetry.alerts.map((al) => (
              <div key={al.id} className="text-xs">
                • [{al.metric}] {al.message}
              </div>
            ))}
          </div>
        )}

        {/* Core 11 Monitoring Metrics Grid */}
        {telemetry && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 font-mono tabular-nums">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">استهلاك المعالج CPU</div>
                <div className="mt-1 text-lg font-bold">
                  {telemetry.cpuPercent}%{' '}
                  <span className="text-xs text-slate-400">({telemetry.cpuCores} cores)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">الذاكرة RAM / Heap</div>
                <div className="mt-1 text-lg font-bold">
                  {telemetry.ramPercent}%{' '}
                  <span className="text-xs text-slate-400">({telemetry.heapUsedMb} MB heap)</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">زمن الاستجابة p50 / p95</div>
                <div className="mt-1 text-lg font-bold">
                  {telemetry.p50LatencyMs} / {telemetry.p95LatencyMs} ms
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">نسبة التوافر المقاسة</div>
                <div className="mt-1 text-lg font-bold text-emerald-500">
                  {telemetry.measuredAvailabilityPercent}%
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">المستخدمون النشطون / التزامن</div>
                <div className="mt-1 text-base font-bold">
                  {telemetry.activeUsersCount} نشط · {telemetry.concurrentRequests} متزامن
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">طول الطابور Queue / Shed</div>
                <div className="mt-1 text-base font-bold">
                  {telemetry.queueLength} / {telemetry.maxQueueDepth} · صد {telemetry.shedRequestsCount}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">اتصالات Cloud SQL Pool</div>
                <div className="mt-1 text-base font-bold">
                  {telemetry.dbPool.totalCount}/{telemetry.dbPool.maxConnections} ·{' '}
                  <span className={telemetry.dbPool.dbConnected ? 'text-emerald-500' : 'text-red-500'}>
                    {telemetry.dbPool.dbConnected ? `${telemetry.dbPool.lastLatencyMs}ms` : 'منقطع'}
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4">
                <div className="text-[11px] font-sans text-slate-400">معدل الأخطاء / Event Loop</div>
                <div className="mt-1 text-base font-bold">
                  {telemetry.errorRatePercent}% · {telemetry.eventLoopLagMs}ms lag
                </div>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              GPU: {telemetry.gpuStatus} · الطلبات المكررة الممنوعة (Idempotency):{' '}
              {telemetry.deduplicatedRequestsCount} · آخر تحجيم: {telemetry.autoScaler.lastScaleAction}
            </div>

            {/* Load Balancer Replicas & AI Provider Circuit Breakers */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                <h2 className="text-xs font-bold flex items-center gap-2">
                  <Activity className="w-4 h-4 text-blue-500" />
                  <span>موزع الأحمال والنسخ التلقائية ({telemetry.autoScaler.currentReplicas} / {telemetry.autoScaler.maxReplicas})</span>
                </h2>
                <div className="space-y-2 text-xs font-mono tabular-nums">
                  {telemetry.instances.map((inst) => (
                    <div
                      key={inst.id}
                      className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/70 pb-2 last:border-0"
                    >
                      <div>
                        <span className="font-bold">{inst.id}</span>{' '}
                        <span className="text-slate-400">({inst.zone})</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span>{inst.totalHandled} req</span>
                        <span>{inst.ewmaLatencyMs}ms</span>
                        <span
                          className={
                            inst.status === 'healthy' ? 'text-emerald-500 font-bold' : 'text-red-500 font-bold'
                          }
                        >
                          {inst.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-3">
                <h2 className="text-xs font-bold flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-500" />
                  <span>حالة مزودي نماذج الذكاء الاصطناعي (Circuit Breakers)</span>
                </h2>
                <div className="space-y-2 text-xs font-mono tabular-nums">
                  {telemetry.providerCircuits.map((cb) => (
                    <div
                      key={cb.model}
                      className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800/70 pb-2 last:border-0"
                    >
                      <span className="font-semibold">{cb.model}</span>
                      <div className="flex items-center gap-3">
                        <span>calls: {cb.totalCalls}</span>
                        <span>fails: {cb.totalFailures}</span>
                        <span
                          className={
                            cb.state === 'CLOSED'
                              ? 'text-emerald-500 font-bold'
                              : cb.state === 'HALF_OPEN'
                                ? 'text-amber-500 font-bold'
                                : 'text-red-500 font-bold'
                          }
                        >
                          {cb.state}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {/* DB Backup Verification Output */}
        {backupResult && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs space-y-1.5">
            <div className="font-bold flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <Database className="w-4 h-4" />
              <span>
                التحقق من النسخة الاحتياطية لـ Cloud SQL:{' '}
                {backupResult.integrityVerified ? 'سليمة ومطابقة 100%' : 'يوجد اختلاف'}
              </span>
            </div>
            <div className="font-mono text-[11px] break-all">
              SHA-256: {backupResult.sha256} · الحجم: {backupResult.bytes} bytes
            </div>
          </div>
        )}

        {/* Chaos Test Results */}
        {chaosReport && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>
                  نتائج محاكاة الأعطال والضغط: {chaosReport.passedScenarios} / {chaosReport.totalScenarios} ناجحة
                </span>
              </div>
              <div className="font-mono text-xs tabular-nums text-slate-400">
                أقصى إنتاجية مقاسة: <strong className="text-emerald-500">{chaosReport.maxTestedRps} req/s</strong> ·
                دفعة {chaosReport.maxConcurrentBurst} طلب · التوافر بعد الأعطال:{' '}
                {chaosReport.measuredAvailabilityAfterFaults}%
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {chaosReport.scenarios.map((sc) => (
                <div
                  key={sc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{sc.title}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-mono font-bold ${
                        sc.passed ? 'text-emerald-500' : 'text-red-500'
                      }`}
                    >
                      {sc.passed ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {sc.durationMs}ms
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300">{sc.details}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Availability Targets & Cost Summary */}
        {telemetry && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#131720] p-5 space-y-3 text-xs">
            <h2 className="font-bold text-sm">خارطة أهداف التوافر والتكلفة الهندسية</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {telemetry.availabilityTargets.map((t) => (
                <div key={t.phase} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1117] p-3">
                  <div className="font-bold">{t.phase}</div>
                  <div className="text-[11px] text-slate-400 mt-1">{t.status}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              التكلفة الشهرية التقديرية: الوضع الحالي للمعاينة 0–15 دولار (دون سيرفرات GPU غير مبررة)، وتكلفة التوسع المتعدد النسخ في الإنتاج (10 آلاف مستخدم مع Cloud SQL Pooling و Cloud Run Min-2 Autoscale) تتراوح بين 45 و110 دولار شهرياً.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
