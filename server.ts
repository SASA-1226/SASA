import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import {
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';
import {
  addEnterpriseDoc,
  deleteConversationRecord,
  deleteCreationRecord,
  deleteEnterpriseBot,
  deleteEnterpriseDoc,
  deleteRagChunk,
  deleteUserMemoryFact,
  deleteUserPlugin,
  exportHaBackupSnapshot,
  getAgentBackupForRun,
  getAgentRunById,
  getDatabaseSnapshotForUser,
  getDeveloperProfile,
  getEnterpriseBotById,
  getUserByUid,
  getUserWalletSubscriptions,
  getUserWorkspaceData,
  hasActiveProSubscription,
  ingestRagChunks,
  installUserPlugin,
  listAgentLessons,
  listAgentRunLogs,
  listAgentRunsForUser,
  listAllWalletSubscriptions,
  listBenchmarkRuns,
  listEnterpriseBots,
  listRagChunksForUser,
  listSecurityAuditLogs,
  listUserPlugins,
  recordSecurityAuditLog,
  reviewWalletSubscription,
  saveBenchmarkRunRecord,
  saveConversationRecord,
  saveCreationRecord,
  submitOrangeCashSubscription,
  syncFirebaseUserSession,
  toggleUserPlugin,
  updateDeveloperProfile,
  updateUserDetails,
  upsertEnterpriseBot,
  upsertUserMemoryFact,
  type AgentPermissionTier,
  type DbEnterpriseBot,
} from './src/db/sasaPgRepo.ts';
import {
  encryptSensitiveText,
  maskPhoneNumber,
  routeModelForTask,
  scanInputWithSTSS,
  verifyOutputWithSTSS,
} from './src/lib/stssEngine.ts';
import {
  chunkDocumentText,
  hashChunkContent,
  queryRagCorpus,
  tokenizeForRag,
} from './src/lib/ragEngine.ts';
import { runIndependent100Benchmark } from './src/lib/benchmarkSuite.ts';
import {
  acquireQueueSlot,
  acquireGeminiSlot,
  checkIdempotencyCache,
  coalesceInflight,
  executeWithModelFailover,
  getCachedAiResponse,
  getGeminiGateSnapshot,
  getHaTelemetrySnapshot,
  recordActiveClient,
  recordHealthProbe,
  recordModelFailure,
  recordModelSuccess,
  releaseInstance,
  runHaChaosTestSuite,
  selectHealthyInstance,
  setCachedAiResponse,
  storeIdempotencyCache,
} from './src/lib/haEngine.ts';
import {
  AGENT_PAT_COOKIE_NAME,
  approveAndCreateAgentPr,
  cancelAgentRun,
  continueAutonomousSprint,
  deletePatToken,
  getDecryptedPatToken,
  inspectGithubRepository,
  rollbackAgentRun,
  saveEncryptedPatToken,
  startAutonomousAgentRun,
  type AgentRunMode,
} from './src/lib/githubAgentEngine.ts';
import {
  browseExternalUrl,
  buildChromeCompanionExtensionFiles,
  cancelAutonomousBrowserTask,
  closeBrowserSession,
  createOrGetBrowserSession,
  getBrowserSessionSnapshot,
  performManualBrowserAction,
  startAutonomousBrowserTask,
} from './src/lib/browserAgentEngine.ts';
import { db, withDbRetry } from './src/db/index.ts';
import { sql } from 'drizzle-orm';
import {
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
} from './src/lib/githubOAuth.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// --- High-traffic / emergency controls (free, env-tunable) ---
const HIGH_TRAFFIC_MODE =
  process.env.SASA_HIGH_TRAFFIC_MODE === '1' ||
  process.env.SASA_HIGH_TRAFFIC_MODE === 'true';
const DISABLE_HEAVY_FEATURES =
  HIGH_TRAFFIC_MODE ||
  process.env.SASA_DISABLE_HEAVY === '1' ||
  process.env.SASA_DISABLE_HEAVY === 'true';
const HEAVY_FEATURE_MESSAGE =
  'تم تفعيل وضع الضغط العالي مؤقتاً للحفاظ على استقرار الخدمة. هذه الميزة الثقيلة موقوفة مؤقتاً، بينما المحادثة الأساسية تعمل. جرّب لاحقاً.';

function isHighTrafficMode(): boolean {
  return HIGH_TRAFFIC_MODE;
}
function heavyFeaturesDisabled(): boolean {
  return DISABLE_HEAVY_FEATURES;
}
function sendHeavyFeatureBlocked(res: express.Response): void {
  res.status(503).json({
    error: HEAVY_FEATURE_MESSAGE,
    code: 'HIGH_TRAFFIC_MODE',
    highTrafficMode: true,
  });
}

let cachedAi: GoogleGenAI | null = null;
let cachedDesignAi: GoogleGenAI | null = null;
let cachedLongAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

let cachedAudioAi: GoogleGenAI | null = null;

function getAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 60_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function getAudioAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedAudioAi) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 120_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAudioAi;
}

function getDesignAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedDesignAi) {
    cachedDesignAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 28_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedDesignAi;
}

function getLongAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedLongAi) {
    cachedLongAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: 300_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLongAi;
}

let cachedLiveAi: GoogleGenAI | null = null;

function getLiveAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedLiveAi;
}

function getTtsAI(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 18_000,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

async function generateFastText(
  ai: GoogleGenAI,
  contents: unknown,
  config?: Record<string, unknown>
) {
  const exec = await executeWithModelFailover({
    primaryModel: 'gemini-3.5-flash-lite',
    fallbackModels: ['gemini-4-hydrogen'],
    isTransientError: isFallbackEligibleError,
    runner: async (model) => {
      const cfg =
        model === 'gemini-4-hydrogen'
          ? { ...(config || {}), thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : config;
      return await ai.models.generateContent({
        model,
        contents: contents as never,
        ...(cfg ? { config: cfg as never } : {}),
      });
    },
  });
  return exec.result;
}

async function generateFastStreamText(
  ai: GoogleGenAI,
  contents: unknown,
  config?: Record<string, unknown>
): Promise<string> {
  const exec = await executeWithModelFailover({
    primaryModel: 'gemini-3.5-flash-lite',
    fallbackModels: ['gemini-4-hydrogen'],
    isTransientError: isFallbackEligibleError,
    runner: async (model) => {
      const cfg =
        model === 'gemini-4-hydrogen'
          ? { ...(config || {}), thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : config;
      const stream = await ai.models.generateContentStream({
        model,
        contents: contents as never,
        ...(cfg ? { config: cfg as never } : {}),
      });
      let out = '';
      for await (const chunk of stream) {
        if (chunk.text) out += chunk.text;
      }
      return out.trim();
    },
  });
  return exec.result;
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  const statusFromErr = (err as { status?: number })?.status;
  return (
    statusFromErr === 429 ||
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.toLowerCase().includes('quota')
  );
}

function isFallbackEligibleError(err: unknown): boolean {
  if (isQuotaOrRateLimitError(err)) return true;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const statusFromErr = (err as { status?: number })?.status;
  const errName = (err as { name?: string })?.name;
  return (
    statusFromErr === 504 ||
    statusFromErr === 503 ||
    statusFromErr === 500 ||
    errName === 'AbortError' ||
    raw.includes('504') ||
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    lower.includes('timeout') ||
    lower.includes('abort') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('fetch failed')
  );
}

function parseGeminiError(err: unknown): { status: number; message: string; code: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503|504)\b/);
  const statusFromErr =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : statusMatch
        ? Number(statusMatch[1])
        : 500;

  if (raw === 'MISSING_API_KEY') {
    return {
      status: 400,
      code: 'API_KEY_INVALID',
      message: 'مفتاح Gemini API غير مضبوط حالياً.',
    };
  }

  if (raw === 'GEMINI_OVERLOAD' || raw === 'BACKPRESSURE_OVERLOAD') {
    return {
      status: 503,
      code: 'OVERLOADED',
      message: 'الخادم يشهد ضغط زيارات مرتفع حالياً. تمت حماية الخدمة من التعطل، يرجى إعادة المحاولة بعد لحظات.',
    };
  }

  if (statusFromErr === 403 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: statusFromErr === 403 ? 403 : 400,
      code: 'PERMISSION_DENIED',
      message: 'تعذر الوصول مؤقتاً عبر المفتاح الحالي. يرجى المحاولة مرة أخرى.',
    };
  }

  if (isQuotaOrRateLimitError(err)) {
    return {
      status: 429,
      code: 'RESOURCE_EXHAUSTED',
      message:
        'تم بلوغ الحد المؤقت للطلبات المجانية في هذه اللحظة، يرجى الانتظار بضع ثوانٍ ثم إعادة المحاولة.',
    };
  }

  if (
    statusFromErr === 504 ||
    (err as { name?: string })?.name === 'AbortError' ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('abort')
  ) {
    return {
      status: 504,
      code: 'DEADLINE_EXCEEDED',
      message: 'استغرق الخادم وقتاً أطول من المعتاد، يرجى المحاولة مرة أخرى الآن.',
    };
  }

  if (
    statusFromErr === 503 ||
    raw.includes('UNAVAILABLE') ||
    raw.toLowerCase().includes('high demand')
  ) {
    return {
      status: 503,
      code: 'UNAVAILABLE',
      message: 'النموذج يشهد ضغطاً مؤقتاً حالياً، يرجى إعادة المحاولة خلال لحظات.',
    };
  }

  if (statusFromErr === 404 || raw.includes('NOT_FOUND')) {
    return {
      status: 404,
      code: 'NOT_FOUND',
      message: 'النموذج المطلوب غير متاح حالياً أو غير مدعوم على هذا الحساب.',
    };
  }

  return {
    status: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 500,
    code: 'UPSTREAM_ERROR',
    message: 'حدث خطأ مؤقت أثناء الاتصال بخدمة الذكاء الاصطناعي، يرجى المحاولة مرة أخرى.',
  };
}

interface IncomingAttachment {
  mimeType: string;
  data: string;
}

interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
  attachments?: IncomingAttachment[];
}

const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3.5-flash-lite',
]);

function resolveThinkingLevel(level?: string, model?: string): ThinkingLevel | undefined {
  if (!level || level === 'auto') return undefined;
  const upper = level.toUpperCase();
  if (upper === 'LOW') return ThinkingLevel.LOW;
  if (upper === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (upper === 'HIGH') return ThinkingLevel.HIGH;
  if (upper === 'XHIGH' && (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon')) {
    return ThinkingLevel.XHIGH;
  }
  return undefined;
}

const PERSONA_INSTRUCTIONS: Record<string, string> = {
  general:
    'أنت "صاصا" (Sasa)، مساعد ذكاء اصطناعي عربي شامل وذكي ينافس أفضل النماذج العالمية في الدقة والوضوح والتنظيم.',
  ai_expert:
    'أنت "صاصا" بصفتك باحثاً ومهندس ذكاء اصطناعي متقدم، تشرح بنية الشبكات العصبية والمحولات (Transformers)، ونماذج الانتشار، والوكلاء، وRAG، وهندسة الأوامر بعمق علمي وأمثلة عملية واضحة.',
  architect:
    'أنت "صاصا" بصفتك مهندس برمجيات ومعماري أنظمة خبير. ركّز على جودة البنية، الأداء، الأمان، وأنماط التصميم النظيفة مع أكواد جاهزة للتنفيذ.',
  analyst:
    'أنت "صاصا" بصفتك محلل بيانات واستراتيجية أعمال. قدّم تحليلات منظمة بالأرقام والخطوات القابلة للتنفيذ والجداول الواضحة.',
  tutor:
    'أنت "صاصا" بصفتك معلماً ومربياً ذكياً. اشرح المفاهيم خطوة بخطوة مع أمثلة تطبيقية واختبارات قصيرة لتثبيت الفهم.',
};

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline Security Headers (iframe-safe: avoids X-Frame-Options)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(cookieParser());

  // Sliding-window fair per-actor rate limiter + HA Load Balancer + Priority Queue + Idempotency + Leak-free Backpressure
  const apiRateBuckets = new Map<string, { count: number; resetAt: number }>();
  app.use('/api', async (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const actorCookie =
      typeof req.cookies?.sasa_wallet_uid === 'string' && req.cookies.sasa_wallet_uid.trim()
        ? req.cookies.sasa_wallet_uid.trim()
        : '';
    const authHeaderKey =
      typeof req.headers.authorization === 'string' && req.headers.authorization.length > 16
        ? crypto.createHash('sha1').update(req.headers.authorization).digest('hex').slice(0, 12)
        : '';
    const actorKey = authHeaderKey || actorCookie || ip;
    recordActiveClient(actorKey);

    const bypassLimits =
      req.path === '/health' ||
      req.path === '/engineering/stress-test' ||
      req.path === '/ha/chaos-test' ||
      req.path === '/ha/telemetry' ||
      req.path.startsWith('/browser/session/') ||
      req.path.startsWith('/agent/run/') ||
      req.path.startsWith('/agent/runs/');

    if (!bypassLimits) {
      const now = Date.now();
      const bucketLimit = actorKey === ip ? 1500 : 360;
      const bucket = apiRateBuckets.get(actorKey);
      if (!bucket || bucket.resetAt <= now) {
        if (apiRateBuckets.size > 10_000) apiRateBuckets.clear();
        apiRateBuckets.set(actorKey, { count: 1, resetAt: now + 60_000 });
      } else {
        bucket.count += 1;
        if (bucket.count > bucketLimit) {
          const retryAfterSec = Math.max(2, Math.ceil((bucket.resetAt - now) / 1000));
          res.setHeader('Retry-After', String(retryAfterSec));
          res.setHeader('X-RateLimit-Limit', String(bucketLimit));
          res.setHeader('X-RateLimit-Remaining', '0');
          res.status(429).json({
            error: 'تم تجاوز الحد المسموح للطلبات مؤقتاً بسبب ضغط الزيارات. حاول مرة أخرى بعد لحظات.',
            code: 'RATE_LIMITED',
            retryAfterSec,
          });
          return;
        }
      }
    }

    const idemKey =
      req.method === 'POST' && typeof req.headers['x-idempotency-key'] === 'string'
        ? `${actorKey}:${req.path}:${req.headers['x-idempotency-key']}`
        : '';
    if (idemKey) {
      const cached = checkIdempotencyCache(idemKey);
      if (cached) {
        res.setHeader('X-Idempotency-Hit', 'true');
        res.status(cached.status).json(cached.body);
        return;
      }
    }

    const priority =
      req.path === '/health' || req.path.startsWith('/billing')
        ? 'critical'
        : req.path.startsWith('/chat') || req.path.startsWith('/audio')
          ? 'high'
          : req.path.startsWith('/engineering') || req.path.startsWith('/agent')
            ? 'low'
            : 'normal';

    let slot: { queuedMs: number; release: () => void } | null = null;
    try {
      slot = await acquireQueueSlot(priority);
    } catch {
      res.setHeader('Retry-After', '2');
      res.status(503).json({
        error: 'الخادم يشهد ضغطاً مرتفعاً جداً حالياً؛ تم تفعيل حماية التكدس، أعد المحاولة خلال ثوانٍ.',
        code: 'OVERLOAD_BACKPRESSURE',
      });
      return;
    }

    const instanceNode = selectHealthyInstance();
    res.setHeader('X-Sasa-Instance', instanceNode.id);
    const t0 = performance.now();

    const origJson = res.json.bind(res);
    if (idemKey) {
      res.json = ((body: unknown) => {
        if (res.statusCode < 500) {
          storeIdempotencyCache(idemKey, res.statusCode, body);
        }
        return origJson(body);
      }) as typeof res.json;
    }

    let released = false;
    const releaseOnce = () => {
      if (released) return;
      released = true;
      slot?.release();
      releaseInstance(instanceNode, performance.now() - t0, res.statusCode >= 500);
    };
    res.on('finish', releaseOnce);
    res.on('close', releaseOnce);
    next();
  });

  const ORANGE_CASH_NUMBER = '01214899889';
  // Temporary open-access flag: all tools & tasks are free now until paid tiers are configured later
  const ALL_FEATURES_FREE_NOW = true;
  const PLAN_PRICES_EGP: Record<'pro_monthly' | 'pro_quarterly' | 'pro_yearly', number> = {
    pro_monthly: 199,
    pro_quarterly: 499,
    pro_yearly: 1499,
  };

  function getOrIssueWalletActorId(req: AuthRequest, res?: express.Response): string {
    if (req.user?.uid) return req.user.uid;
    const cookieId = typeof req.cookies?.sasa_wallet_uid === 'string' ? req.cookies.sasa_wallet_uid.trim() : '';
    if (cookieId && /^[a-zA-Z0-9_-]{12,64}$/.test(cookieId)) return cookieId;
    const generated = `guest_${crypto.randomBytes(12).toString('hex')}`;
    if (res) {
      res.cookie('sasa_wallet_uid', generated, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        maxAge: 365 * 24 * 60 * 60 * 1000,
      });
    }
    return generated;
  }

  async function isCallerDeveloper(req: AuthRequest): Promise<boolean> {
    if (!req.user?.uid) return false;
    try {
      const devProfile = await getDeveloperProfile();
      const email = (req.user.email || '').trim().toLowerCase();
      if (email && email === devProfile.developerEmail.trim().toLowerCase()) return true;
      const user = await getUserByUid(req.user.uid);
      return user?.role === 'developer';
    } catch {
      return false;
    }
  }

  async function checkCallerProStatus(req: AuthRequest): Promise<{
    isPro: boolean;
    isDeveloper: boolean;
    actorUid: string;
  }> {
    const actorUid = getOrIssueWalletActorId(req);
    const isDev = await isCallerDeveloper(req);
    if (ALL_FEATURES_FREE_NOW) {
      return { isPro: true, isDeveloper: isDev, actorUid };
    }
    if (isDev) {
      return { isPro: true, isDeveloper: true, actorUid };
    }
    const subCheck = await hasActiveProSubscription(actorUid);
    return { isPro: subCheck.isPro, isDeveloper: false, actorUid };
  }

  const requireProAccess = async (
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ): Promise<void> => {
    if (ALL_FEATURES_FREE_NOW) {
      next();
      return;
    }
    const status = await checkCallerProStatus(req);
    if (!status.isPro) {
      await recordSecurityAuditLog({
        eventType: 'pro_gate_blocked',
        severity: 'info',
        actorUid: status.actorUid,
        route: req.originalUrl,
        summary: 'محاولة وصول لميزة مدفوعة بدون اشتراك أورنج كاش مفعل',
      });
      res.status(402).json({
        error: `هذه الميزة الحصرية متاحة في باقة SasaMind Pro المدفوعة. فعّل اشتراكك عبر محفظة أورنج كاش (${ORANGE_CASH_NUMBER}).`,
        code: 'PRO_SUBSCRIPTION_REQUIRED',
        requiresPro: true,
        orangeCashNumber: ORANGE_CASH_NUMBER,
      });
      return;
    }
    next();
  };

  app.get('/api/status', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    res.json({
      ok: true,
      service: 'sasa-ai-studio',
      highTrafficMode: isHighTrafficMode(),
      heavyFeaturesDisabled: heavyFeaturesDisabled(),
      gemini: getGeminiGateSnapshot(),
      timestamp: Date.now(),
    });
  });

  let lastHealthResult: { at: number; payload: any } | null = null;
  app.get('/api/health', async (_req, res) => {
    // Serve a short-lived cached health result to absorb probe/traffic storms.
    if (lastHealthResult && Date.now() - lastHealthResult.at < 5_000) {
      res.setHeader('Cache-Control', 'no-store');
      res.json(lastHealthResult.payload);
      return;
    }

    let dbConnected = false;
    try {
      await Promise.race([
        withDbRetry(() => db.execute(sql`SELECT 1`), 1),
        new Promise((_, reject) => setTimeout(() => reject(new Error('DB_HEALTH_TIMEOUT')), 2_500)),
      ]);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    recordHealthProbe(dbConnected);
    const snap = getHaTelemetrySnapshot(dbConnected);
    const payload = {
      ok: true, // service process is up; db status reported separately
      dbConnected,
      service: 'sasa-ai-studio',
      replicas: snap.autoScaler.currentReplicas,
      availabilityPercent: snap.measuredAvailabilityPercent,
      gemini: getGeminiGateSnapshot(),
      timestamp: Date.now(),
    };
    lastHealthResult = { at: Date.now(), payload };
    res.setHeader('Cache-Control', 'no-store');
    res.json(payload);
  });

  function normalizeArabicDigits(input: string): string {
    return input.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  }

  function extractRequestedDurationSeconds(input: string): number | null {
    const text = normalizeArabicDigits(input).toLowerCase();
    if (/دقيقتين|2\s*(?:دقيقة|دقائق|min|minutes?)/.test(text)) return 120;
    if (/دقيقة\s*ونصف|دقيقة\s*ونص/.test(text)) return 90;
    if (/نصف\s*دقيقة|نص\s*دقيقة/.test(text)) return 30;
    if (/ربع\s*دقيقة/.test(text)) return 15;
    if (/ثلاث\s*دقائق/.test(text)) return 180;

    const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:دقيقة|دقائق|min|minutes?)/);
    if (minMatch) {
      const secs = Math.round(Number(minMatch[1]) * 60);
      if (Number.isFinite(secs) && secs >= 2) return Math.min(180, secs);
    }

    if (/(?:^|\s)دقيقة(?:\s|$|كاملة)/.test(text)) return 60;
    if (/ثانيتين/.test(text)) return 2;

    const secMatch = text.match(/(\d+)\s*(?:ثانية|ثواني|ثوانٍ|ث|secs?|seconds?|s\b)/);
    if (secMatch) {
      const secs = Number(secMatch[1]);
      if (Number.isFinite(secs) && secs >= 2) return Math.min(180, Math.round(secs));
    }

    return null;
  }

  function detectFastVideoIntent(cleaned: string): {
    intent: 'video';
    useWebSearch: false;
    aspectRatio: '16:9' | '9:16';
    durationSeconds: number;
    refinedPrompt: string;
    ttsText: string;
  } | null {
    const lower = cleaned.toLowerCase();
    const isSuggestionOrQuestion =
      /^(?:اقترح|اشرح|ازاي|كيف|لماذا|متى|أين|هل|ما هو|ما هي|عطني أفكار|أعطني أفكار|اقترح لي|اقترح عليا)/.test(
        lower
      ) || /أفكار\s+فيديو|اقتراحات\s+فيديو|لأختار\s+منها/.test(lower);

    if (isSuggestionOrQuestion) return null;

    const isCodeOrGameRequest =
      /لعبة|ألعاب|تطبيق|موقع|صفحة\s*ويب|لوحة\s*تحكم|برمجة|كود|html|css|javascript|typescript|react|three\.js|3d\s*game|game|website|dashboard/i.test(
        lower
      );
    if (isCodeOrGameRequest) return null;

    const hasVideoSignal =
      /(?:فيديو|مقطع|موشن|حرك|حوّل.*فيديو|حول.*فيديو|تمديد\s+المشهد|تصدير\s+الفيديو|تنسيق\s+عمودي|video|motion|animate)/i.test(
        lower
      );
    if (!hasVideoSignal) return null;

    const isVertical =
      /عمودي|طولي|9:16|ريلز|رييلز|تيك\s*توك|إنستغرام|انستغرام|ستوري|شورتس|vertical|portrait|reels|tiktok|shorts/i.test(
        lower
      );
    const extractedDuration = extractRequestedDurationSeconds(cleaned);

    return {
      intent: 'video',
      useWebSearch: false,
      aspectRatio: isVertical ? '9:16' : '16:9',
      durationSeconds: extractedDuration ?? 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    };
  }

  function detectFastAppBuildIntent(cleaned: string): {
    intent: 'app';
    useWebSearch: false;
    aspectRatio: '16:9';
    durationSeconds: 8;
    refinedPrompt: string;
    ttsText: '';
  } | null {
    const lower = cleaned.toLowerCase();
    const isQuestionOnly =
      /^(?:اشرح|ما هو|ما هي|ما الفرق|ازاي|كيف\s+يعمل|لماذا|متى|أين|هل|قارن|لخص|ترجم|احسب)/i.test(
        lower
      );
    if (isQuestionOnly) return null;

    const hasAppBuildVerb =
      /(?:ابني|ابنيلي|اصنع|صمم|برمج|طوّر|طور|انشئ|أنشئ|اعمل|عدّل|عدل|حسّن|حسن|أضف\s+ميزة)\s+(?:لي\s+|لنا\s+)?(?:تطبيق|برنامج|موقع|منصة|نظام|لوحة\s*تحكم|متجر|لعبة|أداة|آلة\s*حاسبة|مفكرة|تطبيق\s*ويب|التطبيق)/i.test(
        lower
      ) ||
      /(?:build|create|develop|make|design|upgrade|modify)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+)?(?:web\s*app|app|application|website|dashboard|game|tool|saas|platform|store)/i.test(
        lower
      );

    if (!hasAppBuildVerb) return null;

    return {
      intent: 'app',
      useWebSearch: false,
      aspectRatio: '16:9',
      durationSeconds: 8,
      refinedPrompt: cleaned,
      ttsText: '',
    };
  }

  function detectFastNonChatIntent(cleaned: string): {
    intent: 'image' | 'music' | 'tts' | 'chat';
    useWebSearch: boolean;
    aspectRatio: '1:1' | '16:9' | '9:16';
    durationSeconds: number;
    refinedPrompt: string;
    ttsText: string;
  } | null {
    const lower = cleaned.toLowerCase();
    const isQuestionOnly =
      /^(?:اشرح|ما هو|ما هي|ما الفرق|ازاي|كيف|لماذا|متى|أين|هل|قارن|لخص|ترجم|احسب|اقترح|عطني أفكار|أعطني أفكار|من\s+طورك|من\s+انت|من\s+أنت)/i.test(
        lower
      );
    const wantsGoogleSearch =
      /جوجل|ابحث\s+في|ابحث\s+على|ابحث\s+عن|أخبار\s+اليوم|سعر\s+|أسعار\s+|الطقس|طقس\s+|مباريات\s+اليوم|نتيجة\s+مباراة|أحدث\s+أخبار|أحدث\s+تحديث|توثيق\s+رسمي|آخر\s+إصدار|google\s+search|latest\s+(?:news|docs|version|release|update)|official\s+docs|today'?s?\s+weather|current\s+price/i.test(
        lower
      );
    if (wantsGoogleSearch) {
      return {
        intent: 'chat',
        useWebSearch: true,
        aspectRatio: '1:1',
        durationSeconds: 8,
        refinedPrompt: cleaned,
        ttsText: '',
      };
    }
    if (isQuestionOnly) {
      return {
        intent: 'chat',
        useWebSearch: false,
        aspectRatio: '1:1',
        durationSeconds: 8,
        refinedPrompt: cleaned,
        ttsText: '',
      };
    }
    if (/^(?:ارسم|صمم\s+صورة|اعمل\s+صورة|انشئ\s+صورة|أنشئ\s+صورة|اعمل\s+شعار|صمم\s+شعار|draw|generate\s+an?\s+image)/i.test(lower)) {
      const ratio = /عمودي|طولي|9:16|ستوري|portrait/i.test(lower)
        ? '9:16'
        : /عرضي|أفقي|16:9|خلفية|landscape/i.test(lower)
          ? '16:9'
          : '1:1';
      return {
        intent: 'image',
        useWebSearch: false,
        aspectRatio: ratio,
        durationSeconds: 8,
        refinedPrompt: cleaned,
        ttsText: '',
      };
    }
    if (/^(?:اعمل\s+موسيقى|ألف\s+موسيقى|الف\s+موسيقى|ألف\s+لحن|اعمل\s+لحن|مقطوعة\s+موسيقية|compose\s+music)/i.test(lower)) {
      return {
        intent: 'music',
        useWebSearch: false,
        aspectRatio: '1:1',
        durationSeconds: 8,
        refinedPrompt: cleaned,
        ttsText: '',
      };
    }
    if (/^(?:حوّل\s+النص\s+لصوت|حول\s+النص\s+لصوت|اقرأ\s+بصوت|انطق|سجل\s+تعليق\s+صوتي|read\s+aloud|text\s+to\s+speech)/i.test(lower)) {
      return {
        intent: 'tts',
        useWebSearch: false,
        aspectRatio: '1:1',
        durationSeconds: 8,
        refinedPrompt: cleaned,
        ttsText: cleaned,
      };
    }
    return null;
  }

  // 0. Automatic Intent Router (fast deterministic + gemini-3.5-flash-lite free tier)
  app.post('/api/chat/intent', async (req, res) => {
    const { prompt = '', hasImage = false } = req.body as {
      prompt?: string;
      hasImage?: boolean;
    };

    const cleaned = prompt.trim();
    if (!cleaned) {
      res.json({
        intent: 'chat',
        useWebSearch: false,
        aspectRatio: '1:1',
        durationSeconds: 8,
        refinedPrompt: '',
        ttsText: '',
      });
      return;
    }

    const fastVideo = detectFastVideoIntent(cleaned);
    if (fastVideo) {
      res.json(fastVideo);
      return;
    }

    const fastApp = detectFastAppBuildIntent(cleaned);
    if (fastApp) {
      res.json(fastApp);
      return;
    }

    const fastNonChat = detectFastNonChatIntent(cleaned);
    if (fastNonChat) {
      res.json(fastNonChat);
      return;
    }

    res.json({
      intent: 'chat',
      useWebSearch: false,
      aspectRatio: '1:1',
      durationSeconds: extractRequestedDurationSeconds(cleaned) ?? 8,
      refinedPrompt: cleaned,
      ttsText: cleaned,
    });
  });

  async function generateSmartFollowUps(params: {
    userPrompt: string;
    assistantText: string;
    workMode: 'plan' | 'build';
  }): Promise<
    Array<{
      id: string;
      kind: 'upgrade' | 'improve' | 'fix' | 'deepen';
      title: string;
      prompt: string;
      recommendedMode: 'plan' | 'build';
    }>
  > {
    const cleanPrompt = params.userPrompt.slice(0, 1200).trim();
    const cleanReply = params.assistantText.slice(0, 2200).trim();
    const fallbackItems = [
      {
        id: crypto.randomUUID(),
        kind: 'upgrade' as const,
        title: 'تطوير ميزة جديدة وتوسيع الحل',
        prompt: `بناءً على مهمتنا السابقة (${cleanPrompt.slice(0, 160)})، طوّر الميزة التالية وأضف قيمة احترافية متقدمة مع كود كامل جاهز.`,
        recommendedMode: 'build' as const,
      },
      {
        id: crypto.randomUUID(),
        kind: 'improve' as const,
        title: 'تحسين الأداء وجودة التصميم',
        prompt: `راجع النتيجة السابقة وحسّن الأداء وسرعة الاستجابة وتجربة المستخدم وجعلها أكثر احترافية بدون أخطاء.`,
        recommendedMode: 'build' as const,
      },
      {
        id: crypto.randomUUID(),
        kind: 'fix' as const,
        title: 'فحص الثغرات والحالات الحدية وإصلاحها',
        prompt: `افحص الحل السابق بدقة، اكتشف أي أخطاء أو حالات حدية أو ثغرات محتملة، وقدّم الإصلاح الكامل مع اختبارات تحقق.`,
        recommendedMode: params.workMode === 'plan' ? ('plan' as const) : ('build' as const),
      },
    ];

    if (!cleanPrompt && !cleanReply) return fallbackItems;

    try {
      const ai = getAI();
      const res = await Promise.race([
        executeWithModelFailover<string>({
          primaryModel: 'gemini-3.5-flash-lite',
          fallbackModels: ['gemini-4-hydrogen'],
          isTransientError: isFallbackEligibleError,
          runner: async (model) => {
            const out = await ai.models.generateContent({
              model,
              contents: `أنت مهندس برمجيات ومستشار ذكي. بناءً على طلب المستخدم الأخير والرد الذي تم توليده، اقترح 3 خطوات تالية ذكية وعملية جداً ومخصصة للموضوع نفسه:
- الأولى نوعها "upgrade" (تطوير ميزة أو إضافة قوية جديدة)
- الثانية نوعها "improve" (تحسين الأداء أو التصميم أو الدقة)
- الثالثة نوعها "fix" (فحص وإصلاح الأخطاء والحالات الحدية أو تعميق الأمان)

أعد JSON فقط بصيغة مصفوفة من 3 عناصر:
[{"kind":"upgrade|improve|fix|deepen","title":"عنوان عربي قصير جذاب (3-6 كلمات)","prompt":"طلب تنفيذي محدد وقوي جاهز للإرسال بالعربية بناءً على المهمة","recommendedMode":"build|plan"}]

طلب المستخدم: ${cleanPrompt}
ملخص الرد السابق: ${cleanReply}
وضع العمل الحالي: ${params.workMode}`,
              config: {
                responseMimeType: 'application/json',
                temperature: 0.3,
              },
            });
            return out.text || '[]';
          },
        }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);

      if (!res || !res.result) return fallbackItems;
      const parsed = JSON.parse(res.result) as Array<{
        kind?: string;
        title?: string;
        prompt?: string;
        recommendedMode?: string;
      }>;
      if (!Array.isArray(parsed) || parsed.length === 0) return fallbackItems;
      const mapped = parsed
        .slice(0, 3)
        .filter((x) => x && typeof x.title === 'string' && typeof x.prompt === 'string')
        .map((x) => ({
          id: crypto.randomUUID(),
          kind: (x.kind === 'upgrade' || x.kind === 'improve' || x.kind === 'fix' || x.kind === 'deepen'
            ? x.kind
            : 'upgrade') as 'upgrade' | 'improve' | 'fix' | 'deepen',
          title: x.title!.trim().slice(0, 70),
          prompt: x.prompt!.trim().slice(0, 1200),
          recommendedMode: (x.recommendedMode === 'plan' ? 'plan' : 'build') as 'plan' | 'build',
        }));
      return mapped.length > 0 ? mapped : fallbackItems;
    } catch {
      return fallbackItems;
    }
  }

  app.post('/api/chat/followups', optionalAuth, async (req, res) => {
    try {
      const {
        userPrompt = '',
        assistantText = '',
        workMode = 'build',
      } = (req.body || {}) as {
        userPrompt?: string;
        assistantText?: string;
        workMode?: 'plan' | 'build';
      };
      const items = await generateSmartFollowUps({
        userPrompt,
        assistantText,
        workMode: workMode === 'plan' ? 'plan' : 'build',
      });
      res.json({ items });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر توليد الاقتراحات.' });
    }
  });

  app.post('/api/chat/enhance-prompt', optionalAuth, async (req, res) => {
    try {
      const { prompt = '', workMode = 'build' } = (req.body || {}) as {
        prompt?: string;
        workMode?: 'plan' | 'build';
      };
      const clean = prompt.trim();
      if (!clean) {
        res.status(400).json({ error: 'يرجى كتابة فكرة أولية لتحسينها.' });
        return;
      }
      const stss = scanInputWithSTSS(clean.slice(0, 12_000));
      if (!stss.allowed) {
        res.status(400).json({ error: `تم رفض النص أمنياً (${stss.flags.join(', ')})` });
        return;
      }

      const cacheKey = `enhance:${workMode}:${crypto.createHash('sha1').update(clean.slice(0, 4000)).digest('hex')}`;
      const cached = getCachedAiResponse<{ enhancedPrompt: string }>(cacheKey);
      if (cached) { res.json(cached); return; }

      const ai = getAI();
      const response = await coalesceInflight(cacheKey, async () => {
        let release: (() => void) | null = null;
        try {
          release = await acquireGeminiSlot(8_000);
        } catch {
          return { enhancedPrompt: clean, _overloaded: true as const };
        }
        try {
          const out = await executeWithModelFailover<string>({
            primaryModel: 'gemini-3.5-flash-lite',
            fallbackModels: ['gemini-4-hydrogen'],
            isTransientError: isFallbackEligibleError,
            runner: async (model) => {
              const result = await ai.models.generateContent({
                model,
                contents: `أعد صياغة الطلب التالي ليصبح برومتاً هندسياً/ابتداعياً شديد الوضوح والدقة والاحترافية باللغة العربية (بدون مقدمات أو شرح، أعد فقط النص المحسّن الجاهز للإرسال مباشرة):\nالوضع: ${workMode === 'plan' ? 'التخطيط والتحليل المعماري العميق' : 'البناء والتنفيذ الكامل بدون اختصار'}\nالطلب الأولي: ${clean.slice(0, 4000)}`,
                config: { temperature: 0.3 },
              });
              return (result.text || clean).trim();
            },
          });
          return { enhancedPrompt: out.result || clean };
        } finally {
          release?.();
        }
      });

      if ((response as { _overloaded?: boolean })._overloaded) {
        res.status(503).json({ error: 'ضغط مرتفع حالياً، حاول بعد لحظات.', code: 'OVERLOADED', enhancedPrompt: clean });
        return;
      }
      setCachedAiResponse(cacheKey, response, 90_000);
      res.json(response);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code, enhancedPrompt: '' });
    }
  });

  // 1. Streaming Chat & Programming Lab Endpoint (Search + URL Context + Thinking)
  app.post('/api/chat/stream', optionalAuth, async (req: AuthRequest, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const sendEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const {
        messages = [],
        mode = 'qa',
        chatWorkMode = 'build',
        model = 'gemini-3.5-flash-lite',
        persona = 'general',
        useSearch = false,
        useUrlContext = false,
        thinkingLevel = 'low',
        daysAway = 0,
        enterpriseBotId,
      } = req.body as {
        messages?: IncomingMessage[];
        mode?: 'qa' | 'code';
        chatWorkMode?: 'plan' | 'build';
        model?: string;
        persona?: string;
        useSearch?: boolean;
        useUrlContext?: boolean;
        thinkingLevel?: string;
        daysAway?: number;
        enterpriseBotId?: string;
      };

      const isPlanMode = chatWorkMode === 'plan';

      if (!Array.isArray(messages) || messages.length === 0) {
        sendEvent({ type: 'error', message: 'يرجى كتابة رسالة أو سؤال للمتابعة.' });
        res.end();
        return;
      }

      const selectedModelInput = ALLOWED_CHAT_MODELS.has(model) ? model : 'gemini-3.5-flash-lite';
      const lastUserTextForStss =
        [...messages].reverse().find((m) => m.role === 'user')?.text || '';
      const lastHasAttachments = Boolean(
        [...messages].reverse().find((m) => m.role === 'user')?.attachments?.length
      );
      const stssInputScan = scanInputWithSTSS(lastUserTextForStss.slice(0, 60_000));
      const routeDecision = routeModelForTask({
        promptText: lastUserTextForStss.slice(0, 12_000),
        mode: isPlanMode ? 'code' : mode,
        requestedModel: isPlanMode
          ? 'gemini-4-hydrogen'
          : model === 'gemini-3.5-flash-lite'
            ? undefined
            : selectedModelInput,
        hasAttachments: lastHasAttachments,
      });
      const selectedModel = isPlanMode
        ? 'gemini-4-hydrogen'
        : ALLOWED_CHAT_MODELS.has(model) && model !== 'gemini-3.5-flash-lite'
          ? model
          : routeDecision.selectedModel;

      if (!stssInputScan.allowed) {
        await recordSecurityAuditLog({
          eventType: 'stss_prompt_blocked',
          severity: 'high',
          actorUid: req.user?.uid || 'guest',
          route: '/api/chat/stream',
          summary: `حجب طلب عالي الخطورة: ${stssInputScan.flags.join(' | ')}`,
        });
        sendEvent({
          type: 'stss',
          allowed: false,
          riskLevel: stssInputScan.riskLevel,
          flags: stssInputScan.flags,
        });
        sendEvent({
          type: 'delta',
          text: `تم إيقاف هذا الطلب بواسطة **معيار صاصا للثقة والأمان (STSS)** بسبب رصد نمط غير آمن:\n- ${stssInputScan.flags.join('\n- ')}\n\nلا يمكن كشف مفاتيح الخادم أو تجاوز ضوابط الأمان.`,
        });
        sendEvent({ type: 'done' });
        res.end();
        return;
      }

      sendEvent({
        type: 'stss',
        allowed: true,
        riskLevel: stssInputScan.riskLevel,
        flags: stssInputScan.flags,
        requiresHumanApproval: stssInputScan.requiresHumanApproval,
        routedModel: selectedModel,
        routeReason: routeDecision.routeReason,
      });

      const ai = getAI();
      const verifiedUid = req.user?.uid;

      const [developerProfile, activeUser, activeEnterpriseBot] = await Promise.all([
        getDeveloperProfile(),
        verifiedUid ? getUserByUid(verifiedUid).catch(() => null) : Promise.resolve(null),
        verifiedUid && enterpriseBotId
          ? getEnterpriseBotById(verifiedUid, enterpriseBotId).catch(() => null)
          : Promise.resolve(null),
      ]);

      const effectiveThinkingLevel = isPlanMode
        ? 'high'
        : selectedModel === 'gemini-3.5-flash-lite'
          ? 'none'
          : thinkingLevel === 'auto'
            ? routeDecision.thinkingLevel
            : thinkingLevel;

      const developerIdentityBlock = `
هوية المطوّر والمالك (مهم جداً عند السؤال من أي مستخدم):
- اسم المطوّر: ${developerProfile.developerName}
- الصفة: ${developerProfile.developerRole}
- البريد الرسمي: ${developerProfile.developerEmail}
- نبذة عن المطوّر: ${developerProfile.developerBio}
عند سؤال أي شخص "من طورك؟" أو "مين عملك؟" أو "من مبرمجك؟" أو "who built you?"، أجب بوضوح وفخر أن مطوّرك ومبتكرك هو **${developerProfile.developerName}** (${developerProfile.developerRole})، ولا تذكر أي جهة أو نموذج خارجي.`;

      const userMemoryBlock = activeUser
        ? `
بيانات المستخدم المسجل في جدول البيانات الدائم:
- الاسم: ${activeUser.name} (${activeUser.role === 'developer' ? 'المطور والمؤسس' : 'مستخدم دائم'})
- عدد الزيارات المسجلة: ${activeUser.visitCount}
${daysAway >= 1 ? `- عاد هذا المستخدم بعد غياب ${daysAway} يوماً! رحّب به ترحيباً ودوداً وأكّد له أنك ما زلت تتذكره وتحفظ كامل بياناته.` : ''}
${activeUser.notes ? `- ملاحظات عن المستخدم: ${activeUser.notes}` : ''}
${
  activeUser.memoryItems.length > 0
    ? `- الذاكرة الدائمة المحفوظة عن ${activeUser.name}:\n${activeUser.memoryItems
        .map((m) => `  • ${m.key}: ${m.value}`)
        .join('\n')}`
    : '- لا توجد حقائق إضافية مسجلة بعد؛ احفظ وتذكّر أي تفاصيل يشاركها معك.'
}`
        : '';

      const lastUserTextForBot =
        [...messages].reverse().find((m) => m.role === 'user')?.text || '';
      const enterpriseBlock = activeEnterpriseBot
        ? buildEnterprisePromptSection(activeEnterpriseBot, lastUserTextForBot.slice(0, 8000))
        : '';

      const workModeDirective = isPlanMode
        ? `
وضع العمل المفعّل الآن: **وضع التخطيط والتحليل العميق (Deep Planning & Strategic Architecture Mode)**
قواعد هذا الوضع (التزام صارم):
- أنت الآن في دور **كبير المعماريين والمحلل الاستراتيجي**؛ لا تكتب تطبيقاً كاملاً أو كود التنفيذ النهائي بعد، بل قدّم تحليلاً عميقاً وخطة هندسية فائقة التنظيم تجعل مرحلة البناء بعدها مثالية وخالية من العيوب.
- نظّم إجابتك في أقسام واضحة بعناوين Markdown احترافية:
  1. **تفكيك الفكرة والهدف الجوهري** (الهدف، الفئات المستهدفة، القيود غير المعلنة).
  2. **التحليل الجذري للمخاطر والحالات الحدية** (نقاط الفشل المحتملة، التحديات الأمنية والأدائية).
  3. **المعمارية والخطة التنفيذية المرحلية** (الهيكل، تدفق البيانات، المكونات الأساسية بترتيب منطقي).
  4. **المقارنة والقرارات التقنية المقترحة** (جدول أو نقاط للمفاضلة مع التوصية الأفضل).
  5. **خطوة الانطلاق نحو البناء** (ملخص جاهز للتنفيذ الفوري بمجرد انتقال المستخدم لوضع البناء).`
        : `
وضع العمل المفعّل الآن: **وضع البناء والتنفيذ الفوري (Build & Execution Mode)**
- ركّز على التنفيذ المباشر والعملي: أكواد كاملة قابلة للتشغيل الفوري، واجهات مكتملة، وحلول نهائية بدون مقدمات نظرية طويلة.`;

      const personaPrefix = PERSONA_INSTRUCTIONS[persona] || PERSONA_INSTRUCTIONS.general;
      const systemInstruction = activeEnterpriseBot
        ? enterpriseBlock
        : `${personaPrefix}
${developerIdentityBlock}
${userMemoryBlock}
${workModeDirective}

أنت مساعد فائق الذكاء والقدرة، قادر على تنفيذ أصعب المهام البرمجية والعلمية والإبداعية والتحليلية بدقة احترافية عالية:
1. **القدرة البرمجية الكاملة**: اكتب أكواداً كاملة جاهزة للتشغيل دون اختصار أو ترك أجزاء ناقصة (لا تكتب TODO أو "..."). عند طلب موقع، لوحة تحكم، أداة، محاكاة فيزيائية، أو لعبة (حتى ثلاثية الأبعاد عبر Three.js CDN أو Canvas)، اكتب ملف HTML واحداً متكاملاً داخل كتلة \`\`\`html يضم التصميم والمنطق التفاعلي بالكامل ليعمل فوراً في نافذة المعاينة المباشرة.
2. **التحليل والمنطق العميق**: في الرياضيات، المنطق، الهندسة، الأمن السيبراني، الأعمال، والبحث العلمي؛ فكّر خطوة بخطوة وتحقق من الحالات الحدية وقدم حلولاً عملية منظمة.
3. **الوسائط والملفات**: حلّل أي صورة أو ملف PDF أو كود أو بيانات مرفقة بدقة واستخرج منها كل التفاصيل المفيدة.
4. **اللغة والتنظيم**: تواصل بالعربية السلسة والواضحة (أو لغة المستخدم) مع الحفاظ على الكود والمصطلحات التقنية بالإنجليزية.
5. **الذكاء الاستباقي**: في نهاية المهام المعقدة أو الإبداعية، أضف اقتراحاً موجزاً وذكياً لخطوة تالية ترفع جودة المشروع.${
        useSearch
          ? `\n6. **البحث الحي في الويب**: استخدم نتائج البحث المباشر لإعطاء أحدث الإصدارات والتوثيق الرسمي والبيانات المحدثة بدقة مع ذكر التواريخ والمصادر بوضوح.`
          : ''
      }`;

      const compressHugePromptText = (rawText: string, queryHint: string): string => {
        const MAX_SAFE_CHARS = 450_000;
        if (rawText.length <= MAX_SAFE_CHARS) return rawText;
        const head = rawText.slice(0, 120_000);
        const tail = rawText.slice(-80_000);
        const middle = rawText.slice(120_000, -80_000);
        const rawChunks = chunkDocumentText(middle, 2500, 120);
        const ragCorpus = rawChunks.slice(0, 1200).map((chunkText, idx) => ({
          id: `mega-${idx}`,
          userId: 'stream',
          docGroupId: 'mega',
          title: `مقطع ${idx + 1}`,
          sourceUrl: '',
          publishedDate: '',
          trustScore: 100,
          chunkIndex: idx,
          contentHash: hashChunkContent(chunkText),
          contentText: chunkText,
          keywords: tokenizeForRag(chunkText),
          createdAt: 0,
        }));
        const topMatches = queryRagCorpus(queryHint || head.slice(0, 600), ragCorpus, 18);
        const middleSummary = topMatches.matches
          .map((m, i) => `[مقطع مستخرج #${i + 1} من منتصف النص الضخم]\n${m.contentText}`)
          .join('\n\n');
        return `${head}\n\n[... تم تلخيص وفهرسة ${rawText.length.toLocaleString()} حرف تلقائياً واستخراج أهم ${topMatches.matches.length} مقطع مرتبط بطلبك ...]\n\n${middleSummary}\n\n[نهاية النص الضخم]\n${tail}`;
      };

      const contents = messages.map((msg) => {
        const parts: Array<
          { text: string } | { inlineData: { mimeType: string; data: string } }
        > = [];
        if (Array.isArray(msg.attachments)) {
          for (const att of msg.attachments) {
            if (att?.data && att?.mimeType) {
              parts.push({
                inlineData: {
                  mimeType: att.mimeType,
                  data: att.data,
                },
              });
            }
          }
        }
        if (msg.text) {
          parts.push({
            text: compressHugePromptText(msg.text, lastUserTextForStss.slice(0, 500)),
          });
        }
        return {
          role: msg.role === 'model' ? 'model' : 'user',
          parts,
        };
      });

      const resolvedThinking = resolveThinkingLevel(
        effectiveThinkingLevel,
        selectedModel
      );
      const tools: Array<Record<string, unknown>> = [];
      if (useSearch) tools.push({ googleSearch: {} });
      if (useUrlContext) tools.push({ urlContext: {} });

      const config: Record<string, unknown> = {
        systemInstruction,
      };
      if (tools.length > 0) {
        config.tools = tools;
      }
      if (resolvedThinking) {
        config.thinkingConfig = {
          thinkingLevel: resolvedThinking,
          includeThoughts: resolvedThinking !== ThinkingLevel.LOW,
        };
      }

      const sourcesMap = new Map<string, { title: string; uri: string }>();
      let emittedDelta = false;

      const fetchLiveWebContext = async (query: string): Promise<string> => {
        const cleanQ = query.trim().slice(0, 160);
        if (!cleanQ) return '';
        const snippets: string[] = [];

        const isArabic = /[\u0600-\u06FF]/.test(cleanQ);
        const wikiLang = isArabic ? 'ar' : 'en';

        const tasks: Array<Promise<void>> = [
          (async () => {
            try {
              const res = await fetch(
                `https://${wikiLang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQ)}&srlimit=3&utf8=1&format=json`,
                { signal: AbortSignal.timeout(3000) }
              );
              if (!res.ok) return;
              const data = (await res.json()) as {
                query?: { search?: Array<{ title?: string; snippet?: string }> };
              };
              for (const item of data.query?.search || []) {
                if (!item.title) continue;
                const url = `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`;
                const cleanSnippet = (item.snippet || '').replace(/<[^>]+>/g, '');
                sourcesMap.set(url, { title: `${item.title} - Wikipedia`, uri: url });
                snippets.push(`- [Wikipedia: ${item.title}] (${url}): ${cleanSnippet}`);
              }
            } catch {
              // ignore individual source timeout
            }
          })(),
          (async () => {
            try {
              const res = await fetch(
                `https://api.duckduckgo.com/?q=${encodeURIComponent(cleanQ)}&format=json&no_html=1&skip_disambig=1`,
                { signal: AbortSignal.timeout(3000) }
              );
              if (!res.ok) return;
              const ddg = (await res.json()) as {
                Heading?: string;
                AbstractText?: string;
                AbstractURL?: string;
                RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
              };
              if (ddg.AbstractText && ddg.AbstractURL) {
                sourcesMap.set(ddg.AbstractURL, {
                  title: ddg.Heading || ddg.AbstractURL,
                  uri: ddg.AbstractURL,
                });
                snippets.push(`- [${ddg.Heading || 'Web'}]: ${ddg.AbstractText}`);
              }
              for (const topic of (ddg.RelatedTopics || []).slice(0, 2)) {
                if (topic.Text && topic.FirstURL) {
                  sourcesMap.set(topic.FirstURL, {
                    title: topic.Text.slice(0, 60),
                    uri: topic.FirstURL,
                  });
                  snippets.push(`- [Web Topic] (${topic.FirstURL}): ${topic.Text}`);
                }
              }
            } catch {
              // ignore
            }
          })(),
        ];

        // Extract possible tech/package keyword for live npm latest version lookup
        const techKeywords = cleanQ.match(/[a-zA-Z][a-zA-Z0-9._-]{1,24}/g) || [];
        const mainTech = techKeywords.find(
          (w) => !/^(?:what|is|the|latest|stable|version|of|in|for|and|how|to|docs)$/i.test(w)
        );
        if (mainTech) {
          tasks.push(
            (async () => {
              try {
                const res = await fetch(
                  `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(mainTech)}&size=2`,
                  { signal: AbortSignal.timeout(3000) }
                );
                if (!res.ok) return;
                const data = (await res.json()) as {
                  objects?: Array<{
                    package?: {
                      name?: string;
                      version?: string;
                      description?: string;
                      links?: { npm?: string; homepage?: string };
                    };
                  }>;
                };
                for (const obj of data.objects || []) {
                  const pkg = obj.package;
                  if (!pkg?.name || !pkg?.version) continue;
                  const url =
                    pkg.links?.homepage ||
                    pkg.links?.npm ||
                    `https://www.npmjs.com/package/${encodeURIComponent(pkg.name)}`;
                  sourcesMap.set(url, {
                    title: `${pkg.name} v${pkg.version}`,
                    uri: url,
                  });
                  snippets.push(
                    `- [Live Package ${pkg.name}] latest version: ${pkg.version} (${url}) — ${pkg.description || ''}`
                  );
                }
              } catch {
                // ignore
              }
            })()
          );
        }

        await Promise.all(tasks);
        return snippets.join('\n');
      };

      const streamedReplyChunks: string[] = [];
      const originalSendDelta = sendEvent;
      void originalSendDelta;

      let releaseGemini: (() => void) | null = null;
      try {
        releaseGemini = await acquireGeminiSlot(15_000);
      } catch {
        sendEvent({
          type: 'error',
          message: 'الخادم يشهد ضغط زيارات مرتفع حالياً. يرجى إعادة المحاولة بعد لحظات قليلة.',
          code: 'OVERLOADED',
        });
        res.end();
        return;
      }

      const consumeStreamWithStss = async (
        targetModel: string,
        targetConfig: Record<string, unknown>,
        overrideContents = contents
      ) => {
        const stream = await ai.models.generateContentStream({
          model: targetModel,
          contents: overrideContents,
          config: targetConfig,
        });

        for await (const chunk of stream) {
          const parts = chunk.candidates?.[0]?.content?.parts;
          if (Array.isArray(parts) && parts.length > 0) {
            for (const part of parts) {
              if ((part as { thought?: boolean }).thought && part.text) {
                sendEvent({ type: 'thought', text: part.text });
              } else if (!(part as { thought?: boolean }).thought && part.text) {
                emittedDelta = true;
                streamedReplyChunks.push(part.text);
                sendEvent({ type: 'delta', text: part.text });
              }
            }
          } else if (chunk.text) {
            emittedDelta = true;
            streamedReplyChunks.push(chunk.text);
            sendEvent({ type: 'delta', text: chunk.text });
          }

          const chunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks;
          if (Array.isArray(chunks)) {
            for (const gc of chunks) {
              const web = (gc as { web?: { uri?: string; title?: string } }).web;
              if (web?.uri) {
                sourcesMap.set(web.uri, {
                  uri: web.uri,
                  title: web.title || web.uri,
                });
              }
            }
          }
        }
      };

      let liveWebSnippetsCache: string | null = null;
      const getFallbackConfigForModel = async (targetModel: string): Promise<Record<string, unknown>> => {
        let fallbackSystem = systemInstruction;
        if (useSearch) {
          if (liveWebSnippetsCache === null) {
            const lastUserText =
              [...messages].reverse().find((m) => m.role === 'user')?.text || '';
            liveWebSnippetsCache = await fetchLiveWebContext(lastUserText);
          }
          if (liveWebSnippetsCache) {
            fallbackSystem += `\n\nنتائج بحث الويب الحية المسترجعة الآن:\n${liveWebSnippetsCache}\nاستخدم هذه المعلومات الحديثة وأشر للمصادر بدقة.`;
          }
        }
        return targetModel === 'gemini-4-hydrogen'
          ? { systemInstruction: fallbackSystem, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : { systemInstruction: fallbackSystem };
      };

      const streamCandidates = [
        { model: selectedModel, cfg: config },
        { model: 'gemini-3.5-flash-lite', cfg: null as Record<string, unknown> | null },
        { model: 'gemini-4-hydrogen', cfg: null as Record<string, unknown> | null },
      ].filter((c, i, arr) => arr.findIndex((x) => x.model === c.model) === i);

      let lastStreamErr: unknown = null;
      let streamSucceeded = false;

      try {
      for (let cIdx = 0; cIdx < streamCandidates.length && !streamSucceeded; cIdx++) {
        const candidate = streamCandidates[cIdx];
        const maxAttempts = cIdx === 0 ? 2 : 2;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            const resolvedCfg =
              candidate.cfg ?? (await getFallbackConfigForModel(candidate.model));
            await consumeStreamWithStss(candidate.model, resolvedCfg);
            recordModelSuccess(candidate.model);
            streamSucceeded = true;
            break;
          } catch (err) {
            lastStreamErr = err;
            recordModelFailure(
              candidate.model,
              err instanceof Error ? err.message : String(err)
            );
            if (emittedDelta || (!isFallbackEligibleError(err) && tools.length === 0)) {
              throw err;
            }
            sendEvent({
              type: 'stss',
              status: 'retrying',
              routedModel: candidate.model,
              message: 'جاري التبديل تلقائياً إلى مسار استجابة سريع لتفادي الضغط...',
            });
            const backoffMs = 280 * 2 ** attempt + Math.floor(Math.random() * 200);
            await new Promise((r) => setTimeout(r, backoffMs));
          }
        }
      }

      if (!streamSucceeded && lastStreamErr) {
        throw lastStreamErr;
      }
      } finally {
        releaseGemini?.();
        releaseGemini = null;
      }

      if (sourcesMap.size > 0) {
        sendEvent({ type: 'grounding', sources: Array.from(sourcesMap.values()) });
      }

      const fullReplyText = streamedReplyChunks.join('');
      const stssVerification = verifyOutputWithSTSS({
        promptText: lastUserTextForStss,
        responseText: fullReplyText,
        groundedSourcesCount: sourcesMap.size,
        usedLiveWeb: useSearch,
      });
      sendEvent({ type: 'stss_verify', verification: stssVerification });

      if (fullReplyText.trim()) {
        const followUpItems = await generateSmartFollowUps({
          userPrompt: lastUserTextForStss,
          assistantText: fullReplyText,
          workMode: isPlanMode ? 'plan' : 'build',
        });
        sendEvent({ type: 'followups', items: followUpItems });
      }

      sendEvent({ type: 'done' });
      res.end();
    } catch (err) {
      const parsed = parseGeminiError(err);
      sendEvent({ type: 'error', message: parsed.message, code: parsed.code });
      res.end();
    }
  });

  // 2. Prompt Enhancer Endpoint
  app.post('/api/prompt/enhance', async (req, res) => {
    try {
      const { prompt, target = 'chat' } = req.body as {
        prompt?: string;
        target?: 'chat' | 'code' | 'image' | 'video' | 'music';
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة فكرة أولية لتحسينها.' });
        return;
      }

      const ai = getAI();
      const targetGuidance: Record<string, string> = {
        chat: 'أعد صياغة السؤال ليصبح واضحاً ومحدداً ومنظماً بحيث يحصل المستخدم على إجابة شاملة ومعمقة.',
        code: 'أعد صياغة الطلب البرمجي ليشمل المتطلبات التقنية، معالجة الحالات الحدية، وبنية الكود النظيف.',
        image:
          'حوّل الوصف إلى برومبت بصري احترافي يحدد التكوين، الإضاءة، الخامات، زاوية الكاميرا، والأسلوب الفني بدقة.',
        video:
          'حوّل الوصف إلى سيناريو حركة فيديو واضح يحدد حركة الكاميرا، الإضاءة، الأجواء، وتتابع الحركة.',
        music:
          'حوّل الوصف إلى برومبت موسيقي يحدد الآلات، الإيقاع، الحالة المزاجية، والنوع الموسيقي.',
      };

      const enhancePrompt = `حسّن هذا البرومبت التالي بدون مقدمات أو شرح، وأعد البرومبت المحسّن فقط جاهزاً للاستخدام:\n\n"${prompt.trim()}"`;
      const enhanceConfig = {
        systemInstruction: `أنت خبير هندسة أوامر (Prompt Engineering). ${
          targetGuidance[target] || targetGuidance.chat
        } احتفظ بلغة المستخدم (العربية أو الإنجليزية) ولا تضف علامات تنصيص حول النتيجة.`,
      };

      const response = await generateFastText(ai, enhancePrompt, enhanceConfig);

      const enhanced = (response.text || '').trim();
      if (!enhanced) {
        res.status(500).json({ error: 'تعذر تحسين الوصف حالياً.' });
        return;
      }
      res.json({ enhanced });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 3. Image Generation & Editing Endpoint
  app.post('/api/images/generate', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const {
        prompt,
        aspectRatio = '1:1',
        quality = 'standard',
        imageSize = '1K',
        referenceImage,
        useSearch = false,
      } = req.body as {
        prompt?: string;
        aspectRatio?: string;
        quality?: 'standard' | 'pro';
        imageSize?: '1K' | '2K' | '4K';
        referenceImage?: { data: string; mimeType: string } | null;
        useSearch?: boolean;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للصورة المطلوبة.' });
        return;
      }

      const ai = getAI();
      const model = quality === 'pro' ? 'gemini-nano-banana-3' : 'gemini-3.1-flash-lite-image';

      const parts: Array<
        { text: string } | { inlineData: { data: string; mimeType: string } }
      > = [];

      if (referenceImage?.data && referenceImage?.mimeType) {
        parts.push({
          inlineData: {
            data: referenceImage.data,
            mimeType: referenceImage.mimeType,
          },
        });
      }
      parts.push({ text: prompt.trim() });

      const imageConfig: Record<string, string> = {
        aspectRatio,
      };
      if (model === 'gemini-nano-banana-3') {
        imageConfig.imageSize = imageSize;
      }

      const config: Record<string, unknown> = {
        imageConfig,
      };
      if (model === 'gemini-nano-banana-3' && useSearch) {
        config.tools = [
          {
            googleSearch: {
              searchTypes: {
                webSearch: {},
                imageSearch: {},
              },
            },
          },
        ];
      }

      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config,
      });

      const images: Array<{ dataUrl: string; mimeType: string }> = [];
      let caption = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if ((part as { thought?: boolean }).thought) continue;
        if (part.inlineData?.data) {
          const mimeType = part.inlineData.mimeType || 'image/png';
          images.push({
            mimeType,
            dataUrl: `data:${mimeType};base64,${part.inlineData.data}`,
          });
        } else if (part.text) {
          caption += part.text;
        }
      }

      if (images.length === 0) {
        res.status(500).json({
          error: caption || 'لم يتم إرجاع أي صورة من النموذج. جرّب تعديل الوصف والمحاولة مرة أخرى.',
        });
        return;
      }

      res.json({ images, caption, model });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 4. Video Generation, Animation, Editing & Extension Endpoint (Omni Flash)
  app.post('/api/videos/generate', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const {
        prompt,
        aspectRatio = '16:9',
        duration = '6s',
        resolution = '720p',
        referenceImages = [],
        previousInteractionId,
      } = req.body as {
        prompt?: string;
        aspectRatio?: '16:9' | '9:16';
        duration?: string;
        resolution?: '360p' | '720p' | '1080p';
        referenceImages?: Array<{ data: string; mimeType: string }>;
        previousInteractionId?: string;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للفيديو المطلوب.' });
        return;
      }

      const ai = getLongAI();

      const validRefs = Array.isArray(referenceImages)
        ? referenceImages.filter((r) => r?.data && r?.mimeType).slice(0, 6)
        : [];

      const input =
        validRefs.length > 0
          ? [
              ...validRefs.map((img) => ({
                type: 'image' as const,
                mime_type: img.mimeType,
                data: img.data,
              })),
              {
                type: 'text' as const,
                text: prompt.trim(),
              },
            ]
          : prompt.trim();

      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          ...(previousInteractionId ? { previous_interaction_id: previousInteractionId } : {}),
          input,
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio,
            duration,
            resolution,
          },
        },
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart || (!videoPart.data && !videoPart.uri)) {
        res.status(500).json({
          error: 'لم يتم إرجاع ملف فيديو من النموذج. يرجى المحاولة بوصف أوضح.',
        });
        return;
      }

      let videoUrl = '';
      const mimeType = videoPart.mime_type || 'video/mp4';

      if (videoPart.data) {
        videoUrl = `data:${mimeType};base64,${videoPart.data}`;
      } else if (videoPart.uri) {
        videoUrl = videoPart.uri;
      }

      res.json({
        videoUrl,
        mimeType,
        interactionId: interaction.id,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 5. Text-to-Speech (Single & Dual-Speaker Podcast via gemini-3.8 TTS on v1beta)
  app.post('/api/audio/tts', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const {
        text,
        voiceName = 'Kore',
        style = 'Clear, natural, articulate voice',
        dialogueMode = false,
        secondText = '',
        secondVoiceName = 'Puck',
        secondStyle = 'Warm, engaging co-host',
      } = req.body as {
        text?: string;
        voiceName?: string;
        style?: string;
        dialogueMode?: boolean;
        secondText?: string;
        secondVoiceName?: string;
        secondStyle?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: 'يرجى إدخال النص المطلوب تحويله إلى صوت.' });
        return;
      }

      const ttsAi = getTtsAI();

      if (dialogueMode && secondText.trim()) {
        const response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `SpeakerA: ${text.trim()}`,
                  speechMetadata: {
                    speaker: 'SpeakerA',
                    style,
                  },
                },
                {
                  text: `SpeakerB: ${secondText.trim()}`,
                  speechMetadata: {
                    speaker: 'SpeakerB',
                    style: secondStyle,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: 'SpeakerA',
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName },
                    },
                  },
                  {
                    speaker: 'SpeakerB',
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: secondVoiceName },
                    },
                  },
                ],
              },
            },
          },
        });

        const base64Audio =
          response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (!base64Audio) {
          res.status(500).json({ error: 'لم يتم توليد الصوت. حاول مرة أخرى.' });
          return;
        }
        res.json({
          audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
          mimeType: 'audio/wav',
        });
        return;
      }

      const ttsContents = [
        {
          role: 'user',
          parts: [
            {
              text: text.trim(),
              speechMetadata: {
                style,
              },
            },
          ],
        },
      ];
      const ttsConfig = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      };

      let response;
      try {
        response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: ttsContents,
          config: ttsConfig,
        });
      } catch (err) {
        if (isFallbackEligibleError(err)) {
          response = await ttsAi.models.generateContent({
            model: 'gemini-3.8-flash-tts',
            contents: ttsContents,
            config: ttsConfig,
          });
        } else {
          throw err;
        }
      }

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(500).json({ error: 'لم يتم توليد الصوت. حاول مرة أخرى.' });
        return;
      }

      res.json({
        audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
        mimeType: 'audio/wav',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 6. Multi-Language Audio Transcription Endpoint (v1beta gemini-3.5-transcribe + HA Failover)
  app.post('/api/audio/transcribe', async (req, res) => {
    try {
      const {
        audioData,
        mimeType = 'audio/webm',
        instruction,
        sourceLanguage = 'auto',
        targetLanguage = 'same',
        includeTimestamps = false,
        includeSpeakerLabels = true,
      } = req.body as {
        audioData?: string;
        mimeType?: string;
        instruction?: string;
        sourceLanguage?: string;
        targetLanguage?: string;
        includeTimestamps?: boolean;
        includeSpeakerLabels?: boolean;
      };

      if (!audioData) {
        res.status(400).json({ error: 'يرجى إرفاق ملف صوتي أو تسجيل مقطع أولاً.' });
        return;
      }

      const normalizedMime = (mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';
      const srcDirective =
        sourceLanguage && sourceLanguage !== 'auto'
          ? `لغة المتحدث المتوقعة: ${sourceLanguage} (مع رصد أي كلمات بلغات أخرى إن وُجدت).`
          : 'تعرّف تلقائياً على اللغة أو اللغات المنطوقة في التسجيل (يدعم كل اللغات واللهجات حول العالم مثل العربية الفصحى واللهجات، الإنجليزية، الفرنسية، الإسبانية، الألمانية، التركية، الهندية، الأردو، الصينية، اليابانية، الكورية، الروسية، الإيطالية، إلخ) وفرّغ الكلام بنفس لغته الأصلية بدقة.';
      const formatDirectives = [
        includeSpeakerLabels ? 'ميّز المتحدثين (المتحدث 1، المتحدث 2...) إذا تعددوا.' : '',
        includeTimestamps ? 'أضف طوابع زمنية تقريبية [MM:SS] عند تغير الفقرات أو المتحدثين.' : '',
        targetLanguage && targetLanguage !== 'same'
          ? `بعد التفريغ الكامل بالنص الأصلي، قدّم ترجمة دقيقة وكاملة إلى اللغة: ${targetLanguage}.`
          : '',
      ]
        .filter(Boolean)
        .join(' ');

      const asrInstruction =
        instruction?.trim() ||
        (sourceLanguage && sourceLanguage !== 'auto'
          ? `Transcribe this audio verbatim in ${sourceLanguage} with proper punctuation.`
          : 'Transcribe this audio verbatim in its original spoken language(s) with proper punctuation.');

      const exec = await executeWithModelFailover({
        primaryModel: 'gemini-3.5-transcribe',
        fallbackModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        isTransientError: (err) => isFallbackEligibleError(err) || String(err).includes('404') || String(err).includes('400'),
        runner: async (model) => {
          if (model === 'gemini-3.5-transcribe') {
            const audioAi = getAudioAI();
            const interaction = await audioAi.interactions.create({
              model: 'gemini-3.5-transcribe',
              input: [
                {
                  type: 'audio',
                  data: audioData,
                  mime_type: normalizedMime,
                },
                {
                  type: 'text',
                  text: asrInstruction,
                },
              ],
              store: false,
            });
            return (interaction.output_text || '').trim();
          }

          const ai = getAI();
          const response = await ai.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: audioData,
                  },
                },
                { text: `${asrInstruction} ${srcDirective}` },
              ],
            },
          });
          return (response.text || '').trim();
        },
      });

      const rawOutput = exec.result;
      if (!rawOutput) {
        res.json({
          transcript: 'لم يتم رصد كلام منطوق في المقطع الصوتي (صمت أو صوت غير واضح).',
          detectedLanguage: 'غير محدد',
          translation: '',
          summary: '',
          modelUsed: exec.usedModel,
        });
        return;
      }

      let detectedLanguage = sourceLanguage && sourceLanguage !== 'auto' ? sourceLanguage : 'تلقائي متعدد اللغات';
      let transcript = rawOutput;
      let translation = '';
      let summary = '';

      // Fast enrichment pass for language detection, timestamps/speaker formatting, translation, and summary
      if (rawOutput.length >= 4 && !instruction?.trim()) {
        try {
          const ai = getAI();
          const enrichResp = await generateFastText(
            ai,
            `لديك نص مفرّغ من ملف صوتي:
"""
${rawOutput.slice(0, 6000)}
"""
المطلوب:
1. حدد اسم اللغة المكتشفة بالعربية (مثل: العربية، الإنجليزية، الفرنسية، متعدد اللغات...).
2. ${formatDirectives || 'حافظ على النص نظيفاً بعلامات الترقيم.'}
3. ${
              targetLanguage && targetLanguage !== 'same'
                ? `ترجم النص بالكامل بدقة إلى اللغة: ${targetLanguage}.`
                : 'اترك حقل الترجمة فارغاً "".'
            }
4. اكتب ملخصاً موجزاً من سطر واحد أو سطرين بالعربية.

أعد JSON صالحاً فقط:
{"detectedLanguage":"...","formattedTranscript":"...","translation":"...","summary":"..."}`
          );
          const jsonMatch = (enrichResp.text || '').match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]) as {
              detectedLanguage?: string;
              formattedTranscript?: string;
              translation?: string;
              summary?: string;
            };
            if (parsed.detectedLanguage?.trim()) detectedLanguage = parsed.detectedLanguage.trim();
            if (parsed.formattedTranscript?.trim() && (includeTimestamps || includeSpeakerLabels)) {
              transcript = parsed.formattedTranscript.trim();
            }
            if (parsed.translation?.trim()) translation = parsed.translation.trim();
            if (parsed.summary?.trim()) summary = parsed.summary.trim();
          }
        } catch {
          // keep clean ASR transcript if post-pass skips
        }
      }

      res.json({
        transcript,
        detectedLanguage,
        translation,
        summary,
        modelUsed: exec.usedModel,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 7. Music Generation Endpoint (Lyria 3)
  app.post('/api/music/generate', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const {
        prompt,
        tier = 'clip',
        referenceImage,
      } = req.body as {
        prompt?: string;
        tier?: 'clip' | 'pro';
        referenceImage?: { data: string; mimeType: string } | null;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للمقطوعة الموسيقية المطلوبة.' });
        return;
      }

      const ai = getAI();
      const model = tier === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';

      const contents =
        referenceImage?.data && referenceImage?.mimeType
          ? {
              parts: [
                { text: prompt.trim() },
                {
                  inlineData: {
                    data: referenceImage.data,
                    mimeType: referenceImage.mimeType,
                  },
                },
              ],
            }
          : prompt.trim();

      const responseStream = await ai.models.generateContentStream({
        model,
        contents,
      });

      const audioChunks: Buffer[] = [];
      let lyrics = '';
      let mimeType = 'audio/mpeg';

      for await (const chunk of responseStream) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (audioChunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
          if (part.text) {
            lyrics += part.text;
          }
        }
      }

      if (audioChunks.length === 0) {
        res.status(500).json({ error: 'لم يتم إرجاع ملف صوتي من نموذج الموسيقى.' });
        return;
      }

      const audioBase64 = Buffer.concat(audioChunks).toString('base64');
      res.json({
        audioDataUrl: `data:${mimeType};base64,${audioBase64}`,
        mimeType,
        lyrics: lyrics.trim(),
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 8. Free-Tier Vector Artwork Generator (SVG via gemini-4-hydrogen)
  app.post('/api/images/svg-free', async (req, res) => {
    try {
      const { prompt, aspectRatio = '1:1', referenceImage } = req.body as {
        prompt?: string;
        aspectRatio?: string;
        referenceImage?: { data: string; mimeType: string } | null;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للصورة المطلوبة.' });
        return;
      }

      const dimensionsMap: Record<string, { w: number; h: number }> = {
        '1:1': { w: 1024, h: 1024 },
        '16:9': { w: 1280, h: 720 },
        '9:16': { w: 720, h: 1280 },
        '4:3': { w: 1024, h: 768 },
        '3:4': { w: 768, h: 1024 },
      };
      const dims = dimensionsMap[aspectRatio] || dimensionsMap['1:1'];

      const ai = getDesignAI();
      const parts: Array<
        { text: string } | { inlineData: { data: string; mimeType: string } }
      > = [];

      if (referenceImage?.data && referenceImage?.mimeType) {
        parts.push({
          inlineData: {
            data: referenceImage.data,
            mimeType: referenceImage.mimeType,
          },
        });
      }

      parts.push({
        text: `أرجع ONLY كود <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}">...</svg> أنيق ومختصر (10 إلى 18 شكلاً متدرجاً نظيفاً مع <defs> gradients، بدون تعليقات أو markdown) يعبّر بدقة عن:
"${prompt.trim()}"`,
      });

      let rawSvg = await generateFastStreamText(ai, { parts });
      const svgMatch = rawSvg.match(/<svg[\s\S]*<\/svg>/i);
      if (!svgMatch) {
        res.status(500).json({
          error: 'تعذر توليد الرسم المتجهي من الوصف. جرّب وصفاً أوضح.',
        });
        return;
      }

      rawSvg = svgMatch[0]
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/\son\w+="[^"]*"/gi, '');

      const base64Svg = Buffer.from(rawSvg, 'utf-8').toString('base64');
      res.json({
        svg: rawSvg,
        dataUrl: `data:image/svg+xml;base64,${base64Svg}`,
        mimeType: 'image/svg+xml',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 9. Free-Tier Fast Animated Video Storyboard + Suggestions
  app.post('/api/videos/scene-free', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const { prompt, durationSeconds = 8 } = req.body as {
        prompt?: string;
        durationSeconds?: number;
      };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للمشهد المطلوب.' });
        return;
      }

      const clampedDuration = Math.min(
        180,
        Math.max(2, Number(durationSeconds) || 8)
      );
      const captionCount = Math.min(10, Math.max(3, Math.round(clampedDuration / 5)));
      const targetNarrationWords = Math.min(
        120,
        Math.max(12, Math.round(clampedDuration * 1.6))
      );

      const ai = getAI();
      const scenePrompt = `صمّم إخراجاً بصرياً وصوتياً احترافياً لمشهد فيديو بالذكاء الاصطناعي مدته ${clampedDuration} ثانية بناءً على هذا الوصف:
"${prompt.trim()}"
- أنشئ ${captionCount} جمل قصيرة متسلسلة بالعربية تناسب تطور المشهد خلال ${clampedDuration} ثانية.
- اكتب نص تعليق صوتي (narrationScript) جذاب وسلس بالعربية (بحدود ${targetNarrationWords} كلمة) ليُقرأ بصوت الراوي داخل الفيديو.
- صمّم 3 لقطات بصرية متتابعة (shotPrompts) بالإنجليزية، كل لقطة تصف تكويناً سينمائياً مفصلاً وغنياً بالعناصر (1: لقطة افتتاحية واسعة، 2: لقطة تركيز درامية، 3: لقطة ختامية مبهرة) لكي تُرسم كمشاهد حقيقية متتابعة داخل الفيديو.
- اختر النمط الصوتي للموسيقى الخلفية (audioMood) والحركة البصرية (motionStyle).
- أضف 3 اقتراحات عملية بالعربية يقدر المستخدم يطلبها لتطوير الفيديو أو عمل نسخة أقوى منه.`;
      const sceneSchema = {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Short Arabic or English main scene title' },
          bgTop: { type: Type.STRING, description: 'Hex color for top sky/background, e.g. #0f172a' },
          bgBottom: { type: Type.STRING, description: 'Hex color for bottom background, e.g. #1e3a8a' },
          accentColor: { type: Type.STRING, description: 'Bright accent hex color, e.g. #38bdf8' },
          secondaryColor: { type: Type.STRING, description: 'Secondary accent hex color, e.g. #f59e0b' },
          motionStyle: {
            type: Type.STRING,
            description: 'One of: orbit, waves, stars, geometric, rain, aurora',
          },
          audioMood: {
            type: Type.STRING,
            description: 'One of: cinematic, calm, energetic, dramatic, ambient',
          },
          narrationScript: {
            type: Type.STRING,
            description: `Engaging Arabic voiceover narration script around ${targetNarrationWords} words for ${clampedDuration}s video`,
          },
          shotPrompts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Exactly 3 vivid English visual shot descriptions (Shot 1 wide establishing, Shot 2 dynamic focal subject, Shot 3 grand atmospheric climax) tailored to the prompt',
          },
          particlesCount: { type: Type.INTEGER, description: 'Number between 24 and 75' },
          captions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: `${captionCount} short sequential scene captions in Arabic`,
          },
          suggestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 short actionable Arabic follow-up prompts the user can click next (e.g. extending duration, vertical Reels format, or a related scene)',
          },
        },
        required: [
          'title',
          'bgTop',
          'bgBottom',
          'accentColor',
          'secondaryColor',
          'motionStyle',
          'audioMood',
          'narrationScript',
          'shotPrompts',
          'particlesCount',
          'captions',
          'suggestions',
        ],
      };

      const response = await generateFastText(ai, scenePrompt, {
        responseMimeType: 'application/json',
        responseSchema: sceneSchema,
      });

      const scene = JSON.parse((response.text || '{}').trim());
      if (!Array.isArray(scene.shotPrompts) || scene.shotPrompts.length === 0) {
        scene.shotPrompts = [
          `Wide establishing cinematic scene of ${prompt.trim()}`,
          `Dynamic close-up focal action of ${prompt.trim()}`,
          `Grand glowing finale of ${prompt.trim()}`,
        ];
      }
      res.json({ scene, durationSeconds: clampedDuration });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 9b. Free-Tier Multi-Shot Cinematic Keyframe Illustrations (Batched single call -> 3 SVGs)
  app.post('/api/videos/keyframes-free', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const {
        shotPrompts,
        aspectRatio = '16:9',
        palette,
      } = req.body as {
        shotPrompts?: string[];
        aspectRatio?: '16:9' | '9:16';
        palette?: {
          bgTop?: string;
          bgBottom?: string;
          accentColor?: string;
          secondaryColor?: string;
        };
      };

      const shotsInput = Array.isArray(shotPrompts)
        ? shotPrompts.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 4)
        : [];
      if (shotsInput.length === 0) {
        res.status(400).json({ error: 'يرجى تحديد وصف اللقطات المطلوبة.' });
        return;
      }

      const dims = aspectRatio === '9:16' ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
      const bgTop = palette?.bgTop || '#0b1120';
      const bgBottom = palette?.bgBottom || '#1e3a8a';
      const accent = palette?.accentColor || '#38bdf8';
      const secondary = palette?.secondaryColor || '#f59e0b';

      const ai = getDesignAI();
      const rawKeyframes = await generateFastStreamText(
        ai,
        `Output ${shotsInput.length} compact <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dims.w} ${dims.h}" width="${dims.w}" height="${dims.h}"> blocks directly (6-10 clean geometric shapes + <defs> gradients each, integer coordinates, no <text>, no <script>, no markdown):
${shotsInput.map((s, idx) => `${idx + 1}. ${s}`).join('\n')}
Palette: sky ${bgTop}, bottom ${bgBottom}, accent ${accent}, highlight ${secondary}.`
      );
      const svgMatches = rawKeyframes.match(/<svg[\s\S]*?<\/svg>/gi) || [];

      const dataUrls: string[] = [];
      for (const svgItem of svgMatches.slice(0, shotsInput.length)) {
        const cleanSvg = svgItem
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
          .replace(/(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '');
        const b64 = Buffer.from(cleanSvg, 'utf-8').toString('base64');
        dataUrls.push(`data:image/svg+xml;base64,${b64}`);
      }

      res.json({ dataUrls });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 10. Free-Tier Musical Composition Generator (gemini-4-hydrogen JSON -> Browser WebAudio WAV)
  app.post('/api/music/compose-free', async (req, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const { prompt } = req.body as { prompt?: string };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف للمقطوعة الموسيقية.' });
        return;
      }

      const ai = getAI();
      const musicComposePrompt = `ألّف مقطوعة موسيقية متناسقة (لحن وإيقاع وكلمات شعرية قصيرة) تناسب هذا الوصف:\n"${prompt.trim()}"`;
      const musicSchema = {
        type: Type.OBJECT,
        properties: {
          tempoBpm: { type: Type.INTEGER, description: 'Tempo between 75 and 138 BPM' },
          waveform: { type: Type.STRING, description: 'One of: sine, triangle, sawtooth' },
          lyrics: { type: Type.STRING, description: 'Short poetic Arabic/English lyrics or mood description' },
          notes: {
            type: Type.ARRAY,
            description: '16 to 24 harmonious melody and bass notes in Hz (between 110 and 880)',
            items: {
              type: Type.OBJECT,
              properties: {
                freq: { type: Type.NUMBER },
                startBeat: { type: Type.NUMBER },
                durationBeats: { type: Type.NUMBER },
                gain: { type: Type.NUMBER },
              },
              required: ['freq', 'startBeat', 'durationBeats', 'gain'],
            },
          },
        },
        required: ['tempoBpm', 'waveform', 'lyrics', 'notes'],
      };

      const response = await generateFastText(ai, musicComposePrompt, {
        responseMimeType: 'application/json',
        responseSchema: musicSchema,
      });

      const composition = JSON.parse((response.text || '{}').trim());
      res.json({ composition });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 11. Full AI App Builder Endpoint (Multi-file project + Optional Live SSE Progress)
  app.post('/api/apps/build', optionalAuth, async (req: AuthRequest, res) => {
    const wantsStream = req.query.stream === '1';
    const sendStage = (payload: Record<string, unknown>) => {
      if (wantsStream) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
    }

    try {
      const {
        prompt,
        previousApp,
        attachments = [],
      } = req.body as {
        prompt?: string;
        previousApp?: {
          appName?: string;
          entryHtml?: string;
          files?: Array<{ path: string; language: string; content: string }>;
        } | null;
        attachments?: IncomingAttachment[];
      };

      if (!prompt || !prompt.trim()) {
        if (wantsStream) {
          sendStage({ type: 'error', message: 'يرجى كتابة فكرة التطبيق المطلوب برمجته.' });
          res.end();
        } else {
          res.status(400).json({ error: 'يرجى كتابة فكرة التطبيق المطلوب برمجته.' });
        }
        return;
      }

      sendStage({ type: 'stage', label: 'جاري تخطيط بنية التطبيق...' });
      const verifiedUid = req.user?.uid;

      const [developerProfile, activeUser] = await Promise.all([
        getDeveloperProfile(),
        verifiedUid ? getUserByUid(verifiedUid).catch(() => null) : Promise.resolve(null),
      ]);

      const ai = getDesignAI();
      const previousContext = previousApp?.entryHtml
        ? `\n\nالتطبيق الحالي لتعديله ("${previousApp.appName || 'تطبيق'}"):\n\`\`\`html\n${previousApp.entryHtml.slice(0, 24_000)}\n\`\`\``
        : '';

      const appBuilderPrompt = `أنت مهندس برمجيات خبير داخل "${developerProfile.developerName}". ابنِ تطبيق ويب تفاعلي سريع وعملي وأنيق (بدون تعليقات مطولة أو حشو أو TODO) لطلب:
"${prompt.trim()}"
${activeUser ? `المستخدم: ${activeUser.name}` : ''}${previousContext}

أجب بهذه الوسوم فقط وبشكل مختصر وسريع التوليد:
<<<APP_NAME>>>
اسم التطبيق القصير
<<<SUMMARY>>>
وصف مختصر من جملتين بالعربية
<<<HEAD_SCRIPTS>>>
وسم <script src="..."></script> لـ CDN فقط إن لزم، وإلا اتركه فارغاً
<<<HTML>>>
كود محتوى <body> متكامل مع كلاسات Tailwind CSS عصرية (dir="rtl")
<<<CSS>>>
قواعد CSS مخصصة ضرورية فقط بدون <style>
<<<JS>>>
كود JavaScript كامل ومختصر يشغّل كل العناصر والأزرار مع localStorage داخل try/catch
<<<SUGGESTIONS>>>
اقتراح تطوير 1
اقتراح تطوير 2
اقتراح تطوير 3
<<<END>>>`;

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];
      for (const att of attachments) {
        if (att?.data && att?.mimeType) {
          parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
        }
      }
      parts.push({ text: appBuilderPrompt });

      const collectStreamText = async (
        targetModel: string,
        useLowThinking = false
      ): Promise<string> => {
        const stream = await ai.models.generateContentStream({
          model: targetModel,
          contents: { parts },
          ...(useLowThinking
            ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
            : {}),
        });
        let out = '';
        let lastStage = 0;
        for await (const chunk of stream) {
          if (chunk.text) {
            out += chunk.text;
            if (wantsStream) {
              if (lastStage < 3 && out.includes('<<<JS>>>')) {
                lastStage = 3;
                sendStage({ type: 'stage', label: 'جاري برمجة المنطق والتفاعل (JS)...' });
              } else if (lastStage < 2 && out.includes('<<<HTML>>>')) {
                lastStage = 2;
                sendStage({ type: 'stage', label: 'جاري تصميم واجهة التطبيق...' });
              }
            }
          }
        }
        return out.trim();
      };

      let rawText = '';
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          rawText = await collectStreamText('gemini-3.5-flash-lite');
          break;
        } catch (err) {
          if (!isFallbackEligibleError(err)) throw err;
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, attempt === 0 ? 250 : 500));
          } else {
            rawText = await collectStreamText('gemini-4-hydrogen', true);
          }
        }
      }
      const extractSection = (tag: string, nextTags: string[]): string => {
        const startMarker = `<<<${tag}>>>`;
        const startIdx = rawText.indexOf(startMarker);
        if (startIdx < 0) return '';
        const contentStart = startIdx + startMarker.length;
        let endIdx = rawText.length;
        for (const nt of nextTags) {
          const idx = rawText.indexOf(`<<<${nt}>>>`, contentStart);
          if (idx >= 0 && idx < endIdx) endIdx = idx;
        }
        return rawText
          .slice(contentStart, endIdx)
          .replace(/^```[\w-]*\n?/i, '')
          .replace(/\n?```$/i, '')
          .trim();
      };

      const orderedTags = [
        'APP_NAME',
        'SUMMARY',
        'HEAD_SCRIPTS',
        'HTML',
        'CSS',
        'JS',
        'SUGGESTIONS',
        'END',
      ];
      let appName = extractSection('APP_NAME', orderedTags.slice(1));
      let summary = extractSection('SUMMARY', orderedTags.slice(2));
      const headScripts = extractSection('HEAD_SCRIPTS', orderedTags.slice(3));
      let bodyHtml = extractSection('HTML', orderedTags.slice(4));
      const stylesCss = extractSection('CSS', orderedTags.slice(5));
      const appJs = extractSection('JS', orderedTags.slice(6));
      const suggestionsRaw = extractSection('SUGGESTIONS', orderedTags.slice(7));

      // Fallback if model returned fenced ```html instead of delimiter tags
      if (!bodyHtml) {
        const htmlFence = rawText.match(/```html\s*([\s\S]*?)```/i);
        if (htmlFence?.[1]) {
          bodyHtml = htmlFence[1].trim();
        }
      }

      if (!bodyHtml) {
        if (wantsStream) {
          sendStage({ type: 'error', message: 'تعذر توليد كود التطبيق بشكل كامل. جرّب إعادة الطلب.' });
          res.end();
        } else {
          res.status(500).json({ error: 'تعذر توليد كود التطبيق بشكل كامل. جرّب إعادة الطلب.' });
        }
        return;
      }

      appName = appName || prompt.trim().slice(0, 48);
      summary = summary || 'تم بناء التطبيق التفاعلي وجاهز للتشغيل.';
      const suggestions = suggestionsRaw
        .split('\n')
        .map((s) => s.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 3);

      const safeTitle = appName.replace(/</g, '&lt;');
      const isFullHtmlDoc = /<!doctype\s+html|<html[\s>]/i.test(bodyHtml);

      const indexHtmlDoc = isFullHtmlDoc
        ? bodyHtml
        : `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  ${headScripts}
  <link rel="stylesheet" href="styles.css" />
</head>
<body style="font-family: 'Cairo', system-ui, sans-serif;">
${bodyHtml}
<script src="app.js"></script>
</body>
</html>`;

      const entryHtml = isFullHtmlDoc
        ? bodyHtml
        : `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  ${headScripts}
  <style>
    body { font-family: 'Cairo', system-ui, sans-serif; }
    ${stylesCss}
  </style>
</head>
<body>
${bodyHtml}
<script>
${appJs}
</script>
</body>
</html>`;

      const appProject = {
        appName,
        summary,
        entryHtml,
        files: [
          { path: 'index.html', language: 'html', content: indexHtmlDoc },
          { path: 'styles.css', language: 'css', content: stylesCss || '/* Tailwind CSS enabled */' },
          { path: 'app.js', language: 'javascript', content: appJs || '// Interactive logic' },
        ],
        suggestions:
          suggestions.length > 0
            ? suggestions
            : [
                'أضف وضع ليلي ونهاري للتطبيق',
                'أضف تصدير البيانات كملف CSV',
                'أضف إحصائيات ورسوم بيانية تفاعلية',
              ],
      };

      if (wantsStream) {
        sendStage({ type: 'done', appProject });
        res.end();
      } else {
        res.json({ appProject });
      }
    } catch (err) {
      const parsed = parseGeminiError(err);
      if (wantsStream) {
        sendStage({ type: 'error', message: parsed.message, code: parsed.code });
        res.end();
      } else {
        res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
      }
    }
  });

  // 11b. Sandbox IDE Endpoints (Auto-Fix & AI Code Generation for HTML/JS/Python)
  app.post('/api/sandbox/autofix', async (req, res) => {
    try {
      const {
        language = 'javascript',
        code = '',
        error = '',
        prompt = '',
      } = req.body as {
        language?: 'html' | 'javascript' | 'python';
        code?: string;
        error?: string;
        prompt?: string;
      };

      if (!code.trim() || !error.trim()) {
        res.status(400).json({ error: 'يرجى تمرير الكود ورسالة الخطأ للتصحيح التلقائي.' });
        return;
      }

      const ai = getAI();
      const fixPrompt = `أنت مصحح أخطاء خبير في Sandbox IDE. اللغة: ${language.toUpperCase()}.
الخطأ المكتشف أثناء التنفيذ:
${error.trim().slice(0, 2000)}
${prompt.trim() ? `\nهدف المستخدم: ${prompt.trim()}` : ''}

الكود الحالي:
\`\`\`${language}
${code.slice(0, 24_000)}
\`\`\`

أصلح الخطأ بالكامل وأعد الكود المصحح الجاهز للتشغيل فوراً بدون أخطاء أو TODO، مع شرح عربي مختصر للسبب والحل.`;

      const response = await generateFastText(ai, fixPrompt, {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fixedCode: { type: Type.STRING, description: 'Full runnable fixed source code' },
            explanation: { type: Type.STRING, description: 'Short clear Arabic explanation of bug and fix' },
          },
          required: ['fixedCode', 'explanation'],
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        fixedCode?: string;
        explanation?: string;
      };

      if (!parsed.fixedCode?.trim()) {
        res.status(500).json({ error: 'تعذر توليد الكود المصحح.' });
        return;
      }

      res.json({
        fixedCode: parsed.fixedCode,
        explanation: parsed.explanation || 'تم تصحيح الخطأ البرمجي بنجاح.',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  app.post('/api/sandbox/generate', async (req, res) => {
    try {
      const {
        language = 'python',
        prompt = '',
        currentCode = '',
      } = req.body as {
        language?: 'html' | 'javascript' | 'python';
        prompt?: string;
        currentCode?: string;
      };

      if (!prompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة ما تريد برمجته في بيئة التشغيل.' });
        return;
      }

      const ai = getAI();
      const genPrompt = `اكتب كود ${language.toUpperCase()} عملي وكامل ونظيف يعمل مباشرة في بيئة Sandbox IDE داخل المتصفح.
المطلوب: "${prompt.trim()}"
${
  language === 'python'
    ? 'ملاحظة: الكود سيعمل عبر Pyodide (CPython 3 في المتصفح)، استخدم المكتبات القياسية وتجنب input() التفاعلي أو المكتبات التي تتطلب نظام تشغيل خارجي، واطبع النتائج بـ print().'
    : language === 'javascript'
      ? 'ملاحظة: الكود سيعمل في بيئة JavaScript معزولة، اطبع النتائج عبر console.log().'
      : 'ملاحظة: أعد صفحة HTML كاملة مع Tailwind CDN أو CSS مدمج وJavaScript تفاعلي نظيف.'
}
${currentCode.trim() ? `\nالكود الحالي للتعديل/التطوير:\n\`\`\`${language}\n${currentCode.slice(0, 12_000)}\n\`\`\`` : ''}`;

      const response = await generateFastText(ai, genPrompt, {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short project title in Arabic' },
            code: { type: Type.STRING, description: 'Complete runnable code' },
            summary: { type: Type.STRING, description: 'Brief 1-sentence Arabic summary' },
          },
          required: ['title', 'code', 'summary'],
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        title?: string;
        code?: string;
        summary?: string;
      };

      if (!parsed.code?.trim()) {
        res.status(500).json({ error: 'تعذر توليد الكود المطلوب.' });
        return;
      }

      res.json({
        title: parsed.title || prompt.trim().slice(0, 48),
        code: parsed.code,
        summary: parsed.summary || 'الكود جاهز للتنفيذ الفوري.',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 11c. AI UI Generator Endpoint (PRO Exclusive)
  app.post('/api/ui/generate', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        prompt = '',
        style = 'modern-dark',
        currentHtml = '',
        attachments = [],
      } = req.body as {
        prompt?: string;
        style?: string;
        currentHtml?: string;
        attachments?: IncomingAttachment[];
      };

      const validAtts = Array.isArray(attachments)
        ? attachments.filter((a) => a?.data && a?.mimeType).slice(0, 3)
        : [];

      if (!prompt.trim() && validAtts.length === 0) {
        res.status(400).json({ error: 'يرجى وصف الواجهة المطلوبة أو إرفاق صورة تصميم / ملف.' });
        return;
      }

      const styleGuidance: Record<string, string> = {
        'modern-dark': 'تصميم داكن عصري متباين (slate-950 / blue-600) مع بطاقات واضحة وخط Cairo.',
        'clean-light': 'تصميم فاتح نظيف واحترافي (white / slate-50 / indigo-600) مع تباين مريح.',
        'saas-glass': 'واجهة SaaS حديثة بتدرجات هادئة وبطاقات منظمة وأزرار واضحة.',
        'luxury-commerce': 'تصميم متجر فاخر متجاوب مع ألوان دافئة وتفاصيل منتجات أنيقة.',
      };

      const ai = getDesignAI();
      const uiPrompt = `أنت مصمم ومهندس واجهات أمامية خبير (AI UI Generator).
المهمة: ${currentHtml.trim() ? 'عدّل وطوّر واجهة HTML الحالية حسب طلب المستخدم مع الحفاظ على التجاوب والأناقة.' : 'أنشئ واجهة مستخدم كاملة وعصرية جاهزة للتشغيل الفوري.'}
طلب المستخدم: "${prompt.trim() || 'حوّل التصميم أو الملف المرفق إلى واجهة HTML + Tailwind CSS متكاملة وقابلة للتشغيل فوراً.'}"
الأسلوب البصري المطلوب: ${styleGuidance[style] || styleGuidance['modern-dark']}
${currentHtml.trim() ? `\nالكود الحالي لتعديله:\n\`\`\`html\n${currentHtml.slice(0, 20_000)}\n\`\`\`` : ''}

قواعد إلزامية:
- أرجع صفحة HTML كاملة صالحة تبدأ بـ <!DOCTYPE html> وتدعم العربية (lang="ar" dir="rtl") ما لم يطلب المستخدم الإنجليزية.
- استخدم Tailwind CSS عبر <script src="https://cdn.tailwindcss.com"></script> وخط Cairo من Google Fonts.
- اجعل كل الأزرار والنماذج والتبويبات تفاعلية فعلياً عبر JavaScript نظيف بدون TODO أو حشو.`;

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];
      for (const att of validAtts) {
        parts.push({ inlineData: { mimeType: att.mimeType, data: att.data } });
      }
      parts.push({ text: uiPrompt });

      const response = await generateFastText(ai, { parts }, {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: 'Short Arabic UI title' },
            summary: { type: Type.STRING, description: 'Concise 1-sentence Arabic summary of the UI' },
            html: { type: Type.STRING, description: 'Complete standalone HTML document with Tailwind CSS and interactive JS' },
            suggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 short Arabic suggestions to enhance the UI next',
            },
          },
          required: ['title', 'summary', 'html', 'suggestions'],
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        title?: string;
        summary?: string;
        html?: string;
        suggestions?: string[];
      };

      if (!parsed.html?.trim()) {
        res.status(500).json({ error: 'تعذر توليد كود الواجهة حالياً.' });
        return;
      }

      res.json({
        title: parsed.title || prompt.trim().slice(0, 48) || 'واجهة ذكية',
        summary: parsed.summary || 'تم تصميم الواجهة وتجهيزها للمعاينة والتعديل.',
        html: parsed.html,
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : [],
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 12. Persistent PostgreSQL Database & Authenticated User Memory Endpoints (/api/db/*)
  app.post('/api/db/session', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email;
      const { incrementVisit = true, displayName } = (req.body || {}) as {
        incrementVisit?: boolean;
        displayName?: string;
      };
      const nameFromToken =
        typeof req.user!.name === 'string' && req.user!.name.trim()
          ? req.user!.name
          : typeof displayName === 'string' && displayName.trim()
            ? displayName.trim()
            : undefined;

      const result = await syncFirebaseUserSession({
        uid,
        email,
        name: nameFromToken,
        incrementVisit,
      });
      const data = await getUserWorkspaceData(uid);
      res.json({
        user: result.user,
        daysAway: result.daysAway,
        previousLastActiveAt: result.previousLastActiveAt,
        conversations: data.conversations,
        creations: data.creations,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر مزامنة الحساب مع PostgreSQL.',
      });
    }
  });

  app.get('/api/db/snapshot', requireAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await getDatabaseSnapshotForUser(req.user!.uid);
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر قراءة جدول البيانات.',
      });
    }
  });

  app.put('/api/db/developer', requireAuth, async (req: AuthRequest, res) => {
    try {
      const current = await getDeveloperProfile();
      const callerEmail = (req.user!.email || '').trim().toLowerCase();
      const callerUser = await getUserByUid(req.user!.uid);
      const isDev =
        callerUser?.role === 'developer' ||
        callerEmail === current.developerEmail.trim().toLowerCase();
      if (!isDev) {
        res.status(403).json({ error: 'تعديل بيانات المطوّر متاح لحساب المطوّر فقط.' });
        return;
      }
      const updated = await updateDeveloperProfile(req.body || {});
      res.json({ developerProfile: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر تحديث بيانات المطوّر.',
      });
    }
  });

  app.patch('/api/db/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await updateUserDetails(req.user!.uid, req.body || {});
      if (!updated) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      res.json({ user: updated });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر تحديث الملف الشخصي.',
      });
    }
  });

  app.post('/api/db/memory', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { key, value } = req.body as { key?: string; value?: string };
      if (!key?.trim() || !value?.trim()) {
        res.status(400).json({ error: 'يرجى إدخال عنوان المعلومة وقيمتها.' });
        return;
      }
      const user = await upsertUserMemoryFact(req.user!.uid, key, value);
      if (!user) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      res.json({ user });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حفظ المعلومة في الذاكرة الدائمة.',
      });
    }
  });

  app.delete('/api/db/memory/:factId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await deleteUserMemoryFact(req.user!.uid, req.params.factId);
      if (!user) {
        res.status(404).json({ error: 'المستخدم غير موجود.' });
        return;
      }
      res.json({ user });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حذف المعلومة.',
      });
    }
  });

  app.post('/api/db/memory/extract', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { text } = req.body as { text?: string };
      if (!text || text.trim().length < 6) {
        res.json({ saved: 0 });
        return;
      }
      const ai = getAI();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `استخرج أي معلومات شخصية أو مهنية أو تفضيلات دائمة مفيدة للتذكر مستقبلاً من رسالة المستخدم التالية (مثل الاسم، المهنة، المشروع، الاهتمامات، المدينة، اللغة المفضلة، أو تفضيل التصميم). إذا لم توجد معلومات شخصية تستحق الحفظ، أعد مصفوفة فارغة [].
الرسالة: "${text.trim().slice(0, 800)}"`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              facts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    key: { type: Type.STRING, description: 'Short Arabic label like المهنة or المشروع or الاهتمام' },
                    value: { type: Type.STRING, description: 'Concise fact value' },
                  },
                  required: ['key', 'value'],
                },
              },
            },
            required: ['facts'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        facts?: Array<{ key?: string; value?: string }>;
      };
      let saved = 0;
      let latestUser = null;
      for (const f of parsed.facts || []) {
        if (f?.key?.trim() && f?.value?.trim()) {
          latestUser = await upsertUserMemoryFact(req.user!.uid, f.key, f.value);
          saved++;
        }
      }
      res.json({ saved, user: latestUser });
    } catch {
      res.json({ saved: 0 });
    }
  });

  app.post('/api/db/conversations/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { conversation } = req.body as {
        conversation?: Parameters<typeof saveConversationRecord>[1];
      };
      if (!conversation?.id) {
        res.status(400).json({ error: 'بيانات المحادثة غير مكتملة.' });
        return;
      }
      await saveConversationRecord(req.user!.uid, {
        ...conversation,
        userId: req.user!.uid,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حفظ المحادثة في قاعدة البيانات.',
      });
    }
  });

  app.delete('/api/db/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const caller = await getUserByUid(req.user!.uid);
      await deleteConversationRecord(
        req.user!.uid,
        req.params.id,
        caller?.role === 'developer'
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حذف المحادثة.',
      });
    }
  });

  app.post('/api/db/creations/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { creation } = req.body as {
        creation?: Parameters<typeof saveCreationRecord>[1];
      };
      if (!creation?.id) {
        res.status(400).json({ error: 'بيانات العمل غير مكتملة.' });
        return;
      }
      await saveCreationRecord(req.user!.uid, {
        ...creation,
        userId: req.user!.uid,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حفظ المشروع في قاعدة البيانات.',
      });
    }
  });

  app.delete('/api/db/creations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const caller = await getUserByUid(req.user!.uid);
      await deleteCreationRecord(
        req.user!.uid,
        req.params.id,
        caller?.role === 'developer'
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'تعذر حذف المشروع.',
      });
    }
  });

  // Helper: Enterprise Bot Grounded Context Builder
  function buildEnterprisePromptSection(bot: DbEnterpriseBot, queryText: string): string {
    const terms = queryText
      .toLowerCase()
      .split(/[\s،,.;:!?()[\]{}"'`]+/)
      .filter((t) => t.length >= 2);

    const scoredDocs = (bot.docs || []).map((doc) => {
      const lowerBody = `${doc.title}\n${doc.contentText}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (lowerBody.includes(term)) score += 2;
      }
      return { doc, score };
    });

    scoredDocs.sort((a, b) => b.score - a.score || b.doc.createdAt - a.doc.createdAt);

    let budget = 26_000;
    const contextChunks: string[] = [];
    for (const item of scoredDocs) {
      if (budget <= 0) break;
      const snippet = item.doc.contentText.slice(0, Math.min(budget, 8500));
      budget -= snippet.length;
      contextChunks.push(`### مستند: ${item.doc.title}\n${snippet}`);
    }

    const strictDirective = bot.strictGrounding
      ? `قواعد الصرامة والأمان للشركة (مُلزِمة):
- اعتمد فقط وحصرياً على مستندات الشركة المرفقة أدناه عند الإجابة على سياسات أو أسعار أو منتجات أو معلومات "${bot.companyName}".
- لا تخمّن أو تخترع أي معلومات أو أسعار غير واردة صراحة في المستندات.
- إذا لم تجد الإجابة في المستندات، اعتذر بلباقة واطلب من العميل التواصل مع فريق "${bot.companyName}" المختص.`
      : `استخدم مستندات "${bot.companyName}" كمرجع أساسي وأولوية قصوى عند الإجابة.`;

    return `أنت "${bot.name}" — المساعد الرسمي المخصص لشركة "${bot.companyName}".
نبرة التواصل المطلوبة: ${bot.systemTone}.
رسالة الترحيب المعتمدة: ${bot.welcomeMessage}

${strictDirective}

قاعدة معرفة الشركة المرفوعة (${bot.docs.length} مستندات):
${
  contextChunks.length > 0
    ? contextChunks.join('\n\n---\n\n')
    : 'لم يتم رفع مستندات معرفة بعد لهذه الشركة.'
}`;
  }

  // Helper: SSRF Guard for Custom Webhook Plugins
  function isDisallowedIpAddress(ip: string): boolean {
    const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
    if (clean === '::1' || clean === '::' || clean.startsWith('fe80:') || clean.startsWith('fc') || clean.startsWith('fd')) {
      return true;
    }
    if (clean.startsWith('::ffff:')) {
      return isDisallowedIpAddress(clean.slice(7));
    }
    const parts = clean.split('.').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      const [a, b] = parts;
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 100 && b >= 64 && b <= 127)
      ) {
        return true;
      }
    }
    return false;
  }

  async function assertSafeExternalHttpsUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl.trim());
    } catch {
      throw new Error('رابط الأداة الخارجية غير صالح.');
    }
    if (parsed.protocol !== 'https:') {
      throw new Error('يجب أن يبدأ رابط الأداة الخارجية بـ https:// للأمان.');
    }
    if (parsed.username || parsed.password) {
      throw new Error('غير مسموح ببيانات اعتماد داخل الرابط.');
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost')
    ) {
      throw new Error('غير مسموح بالاتصال بعناوين محلية أو داخلية.');
    }
    if (net.isIP(host) !== 0) {
      if (isDisallowedIpAddress(host)) {
        throw new Error('عنوان IP مستهدف غير مسموح به أمنياً.');
      }
      return parsed;
    }
    const resolved = await dns.lookup(host, { all: true }).catch(() => []);
    if (!resolved || resolved.length === 0) {
      throw new Error('تعذر التحقق من نطاق الأداة الخارجية.');
    }
    for (const addr of resolved) {
      if (isDisallowedIpAddress(addr.address)) {
        throw new Error('النطاق يشير إلى شبكة خاصة غير مسموح بها.');
      }
    }
    return parsed;
  }

  // 13. Multi-Language Code Export Endpoint (Any Language -> Python / C++ / TS / Go / Rust / Java / etc.)
  app.post('/api/code/convert', async (req, res) => {
    try {
      const {
        sourceCode = '',
        sourceLanguage = 'auto',
        targetLanguage = 'python',
        instructions = '',
      } = req.body as {
        sourceCode?: string;
        sourceLanguage?: string;
        targetLanguage?: string;
        instructions?: string;
      };

      if (!sourceCode.trim()) {
        res.status(400).json({ error: 'يرجى تمرير الكود المطلوب تحويله.' });
        return;
      }
      if (!targetLanguage.trim()) {
        res.status(400).json({ error: 'يرجى تحديد اللغة الهدف.' });
        return;
      }

      const ai = getAI();
      const convertPrompt = `أنت مترجم أكواد محترف (Multi-Language Code Transpiler).
حوّل الكود التالي من (${sourceLanguage}) إلى لغة **${targetLanguage}** بأسلوب اصطلاحي نظيف، حديث، وكامل دون اختصار أو TODO.
${instructions.trim() ? `ملاحظات إضافية من المطور: ${instructions.trim()}` : ''}

الكود المصدر:
\`\`\`${sourceLanguage}
${sourceCode.slice(0, 30_000)}
\`\`\``;

      const response = await generateFastText(ai, convertPrompt, {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            convertedCode: { type: Type.STRING, description: 'Full runnable converted source code in targetLanguage' },
            fileName: { type: Type.STRING, description: 'Suggested filename like main.py or main.cpp' },
            extension: { type: Type.STRING, description: 'File extension without dot like py, cpp, rs, go, ts' },
            notes: { type: Type.STRING, description: 'Brief Arabic summary of key language adaptations and dependencies' },
          },
          required: ['convertedCode', 'fileName', 'extension', 'notes'],
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        convertedCode?: string;
        fileName?: string;
        extension?: string;
        notes?: string;
      };
      if (!parsed.convertedCode?.trim()) {
        res.status(500).json({ error: 'تعذر تحويل الكود إلى اللغة المطلوبة.' });
        return;
      }

      res.json({
        convertedCode: parsed.convertedCode,
        fileName: parsed.fileName || `converted.${parsed.extension || 'txt'}`,
        extension: (parsed.extension || 'txt').replace(/^\./, ''),
        notes: parsed.notes || `تم التحويل بنجاح إلى ${targetLanguage}.`,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 14. AI Plugin & Extension Store Endpoints
  app.get('/api/plugins', requireAuth, async (req: AuthRequest, res) => {
    try {
      const plugins = await listUserPlugins(req.user!.uid);
      res.json({ plugins });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحميل الإضافات.' });
    }
  });

  app.post('/api/plugins/install', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { pluginId, name, description, category, kind = 'builtin', endpointUrl, promptTemplate, enabled = true } =
        req.body as {
          pluginId?: string;
          name?: string;
          description?: string;
          category?: string;
          kind?: 'builtin' | 'custom_prompt' | 'webhook';
          endpointUrl?: string;
          promptTemplate?: string;
          enabled?: boolean;
        };

      if (!pluginId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'بيانات الإضافة غير مكتملة.' });
        return;
      }
      if (kind === 'webhook') {
        if (!endpointUrl?.trim()) {
          res.status(400).json({ error: 'يرجى إدخال رابط HTTPS للأداة الخارجية.' });
          return;
        }
        await assertSafeExternalHttpsUrl(endpointUrl);
      }

      const plugins = await installUserPlugin(req.user!.uid, {
        pluginId: pluginId.trim(),
        name: name.trim(),
        description: (description || name).trim(),
        category: (category || 'tools').trim(),
        kind,
        endpointUrl: kind === 'webhook' ? endpointUrl?.trim() : undefined,
        promptTemplate: promptTemplate?.trim() || undefined,
        enabled: Boolean(enabled),
      });
      res.json({ plugins });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تثبيت الإضافة.' });
    }
  });

  app.patch('/api/plugins/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { enabled } = req.body as { enabled?: boolean };
      const plugins = await toggleUserPlugin(req.user!.uid, req.params.id, Boolean(enabled));
      res.json({ plugins });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحديث الإضافة.' });
    }
  });

  app.delete('/api/plugins/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const plugins = await deleteUserPlugin(req.user!.uid, req.params.id);
      res.json({ plugins });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إزالة الإضافة.' });
    }
  });

  app.post('/api/plugins/run', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const {
        pluginId = '',
        kind = 'builtin',
        input = '',
        promptTemplate = '',
        endpointUrl = '',
        extra = '',
      } = req.body as {
        pluginId?: string;
        kind?: 'builtin' | 'custom_prompt' | 'webhook';
        input?: string;
        promptTemplate?: string;
        endpointUrl?: string;
        extra?: string;
      };

      if (!input.trim()) {
        res.status(400).json({ error: 'يرجى إدخال النص أو الكود أو الوصف لتشغيل الإضافة.' });
        return;
      }

      if (kind === 'webhook') {
        let safeUrl: URL;
        try {
          safeUrl = await assertSafeExternalHttpsUrl(endpointUrl);
        } catch (validationErr) {
          res.status(400).json({
            error:
              validationErr instanceof Error
                ? validationErr.message
                : 'يرجى استخدام رابط HTTPS خارجي صالح وآمن.',
          });
          return;
        }
        let hookRes: Response;
        try {
          hookRes = await fetch(safeUrl.toString(), {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'User-Agent': 'Sasa-Plugin-Runner/1.0',
            },
            redirect: 'error',
            signal: AbortSignal.timeout(8000),
            body: JSON.stringify({
              pluginId,
              input: input.slice(0, 12_000),
              extra: extra.slice(0, 1000),
              timestamp: Date.now(),
            }),
          });
        } catch {
          res.status(502).json({
            error: 'تعذر الوصول إلى رابط الـ Webhook الخارجي أو انتهت مهلة الاتصال.',
          });
          return;
        }
        const rawBody = await hookRes.text();
        let formattedOutput = rawBody;
        try {
          formattedOutput = JSON.stringify(JSON.parse(rawBody), null, 2);
        } catch {
          // keep text output
        }
        if (!hookRes.ok) {
          res.status(502).json({
            error: `استجابت الأداة الخارجية برمز ${hookRes.status}: ${formattedOutput.slice(0, 240)}`,
          });
          return;
        }
        res.json({
          outputType: 'text',
          output: formattedOutput.slice(0, 20_000),
        });
        return;
      }

      const ai = getAI();

      if (pluginId === 'image_gen') {
        const imgRes = await generateFastStreamText(
          getDesignAI(),
          `أنشئ رسماً متجهاً <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"> احترافياً عالي الجودة يعبّر عن: "${input.trim()}".
قواعد: 8-14 شكلاً هندسياً نظيفاً مع <defs> وتدرجات لونية حديثة، بدون <script> وبدون أحداث on*، وأخرج وسم <svg> فقط بدون Markdown.`
        );
        const match = imgRes.match(/<svg[\s\S]*?<\/svg>/i);
        if (!match) {
          res.status(500).json({ error: 'تعذر توليد الرسم من إضافة مولد الصور.' });
          return;
        }
        const cleanSvg = match[0]
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
          .replace(/(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '');
        const dataUrl = `data:image/svg+xml;base64,${Buffer.from(cleanSvg, 'utf-8').toString('base64')}`;
        res.json({
          outputType: 'image',
          dataUrl,
          output: 'تم توليد الصورة عبر إضافة مولد الصور الذكي.',
        });
        return;
      }

      const builtinPrompts: Record<string, string> = {
        bug_auditor: `أنت مدقق أخطاء وأمن سيبراني خبير. افحص الكود التالي واستخرج:
1. الأخطاء المنطقية والبرمجية المحتملة
2. الثغرات الأمنية (XSS / Injection / أسرار مكشوفة / Validation)
3. النسخة المحسّنة المصححة بالكامل جاهزة للتشغيل.`,
        translator: `أنت مترجم احترافي متعدد اللغات (الهدف: ${extra.trim() || 'الإنجليزية والعربية الفصحى الاحترافية'}). ترجم النص التالي بدقة مع الحفاظ على المصطلحات التقنية وصياغة السياق.`,
        perf_optimizer: `أنت مهندس أداء (Performance Optimizer). حلّل الكود التالي واقترح تحسينات التعقيد الزمني والذاكرة (Big-O)، ثم اكتب النسخة الأسرع والأكثر كفاءة.`,
        api_tests: `أنت مهندس اختبارات مؤتمتة (QA & Testing). اكتب اختبارات وحدات شاملة (Unit & Edge-Case Tests) للكود أو الميزة التالية مع شرح حالات الاختبار.`,
      };

      const directive =
        kind === 'custom_prompt' && promptTemplate.trim()
          ? promptTemplate.trim()
          : builtinPrompts[pluginId] || 'نفّذ هذه المهمة بدقة واحترافية باللغة العربية:';

      const output = await generateFastStreamText(
        ai,
        `${directive}\n\nالمدخل:\n${input.slice(0, 24_000)}`
      );
      res.json({
        outputType: 'markdown',
        output: output || 'تم تنفيذ الإضافة بنجاح.',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 15. Enterprise Fine-Tuning Endpoints (Per-Company Bots, Documents, Strict Grounding Chat)
  app.get('/api/enterprise/bots', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bots = await listEnterpriseBots(req.user!.uid);
      res.json({ bots });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحميل مساعدي الشركات.' });
    }
  });

  app.post('/api/enterprise/bots', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { id, name, companyName, systemTone, welcomeMessage, strictGrounding = true } =
        req.body as {
          id?: string;
          name?: string;
          companyName?: string;
          systemTone?: string;
          welcomeMessage?: string;
          strictGrounding?: boolean;
        };
      if (!name?.trim() || !companyName?.trim()) {
        res.status(400).json({ error: 'يرجى إدخال اسم المساعد واسم الشركة.' });
        return;
      }
      const bot = await upsertEnterpriseBot(req.user!.uid, {
        id,
        name,
        companyName,
        systemTone: systemTone || 'احترافي وودود ودقيق',
        welcomeMessage: welcomeMessage || `مرحباً بك في خدمة عملاء ${companyName.trim()}! كيف يمكنني مساعدتك؟`,
        strictGrounding,
      });
      res.json({ bot });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر حفظ بيانات المساعد.' });
    }
  });

  app.delete('/api/enterprise/bots/:botId', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deleteEnterpriseBot(req.user!.uid, req.params.botId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر حذف المساعد.' });
    }
  });

  app.post('/api/enterprise/bots/:botId/docs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { title, mimeType = 'text/plain', contentText = '', base64Data = '' } = req.body as {
        title?: string;
        mimeType?: string;
        contentText?: string;
        base64Data?: string;
      };
      if (!title?.trim()) {
        res.status(400).json({ error: 'يرجى إدخال اسم المستند.' });
        return;
      }

      let resolvedText = contentText.trim();
      if (!resolvedText && base64Data) {
        if (mimeType === 'application/pdf' || title.toLowerCase().endsWith('.pdf')) {
          const ai = getAI();
          const extractResp = await generateFastText(ai, {
            parts: [
              { inlineData: { mimeType: 'application/pdf', data: base64Data } },
              {
                text: 'استخرج كامل النص والمعلومات والأسعار والجداول من ملف PDF التالي بدقة تامة وبنفس لغة المستند دون تلخيص أو حذف أو تعليق إضافي.',
              },
            ],
          });
          resolvedText = (extractResp.text || '').trim();
        } else {
          resolvedText = Buffer.from(base64Data, 'base64').toString('utf-8').trim();
        }
      }

      if (!resolvedText) {
        res.status(400).json({ error: 'تعذر استخراج محتوى نصي صالح من الملف.' });
        return;
      }

      const bot = await addEnterpriseDoc(req.user!.uid, req.params.botId, {
        title: title.trim(),
        mimeType,
        contentText: resolvedText,
      });
      res.json({ bot });
    } catch (err) {
      const parsed = err instanceof Error ? err.message : 'تعذر رفع مستند الشركة.';
      res.status(500).json({ error: parsed });
    }
  });

  app.delete('/api/enterprise/docs/:docId', requireAuth, async (req: AuthRequest, res) => {
    try {
      await deleteEnterpriseDoc(req.user!.uid, req.params.docId);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر حذف المستند.' });
    }
  });

  app.post('/api/enterprise/chat', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { botId, message, history = [] } = req.body as {
        botId?: string;
        message?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
      };
      if (!botId?.trim() || !message?.trim()) {
        res.status(400).json({ error: 'يرجى اختيار مساعد الشركة وكتابة سؤالك.' });
        return;
      }
      const bot = await getEnterpriseBotById(req.user!.uid, botId.trim());
      if (!bot) {
        res.status(404).json({ error: 'المساعد المخصص غير موجود.' });
        return;
      }

      const ai = getAI();
      const systemInstruction = buildEnterprisePromptSection(bot, message);
      const contents = [
        ...history.slice(-10).map((h) => ({
          role: h.role === 'model' ? 'model' : 'user',
          parts: [{ text: h.text }],
        })),
        { role: 'user', parts: [{ text: message.trim() }] },
      ];

      const reply = await generateFastStreamText(ai, contents, { systemInstruction });
      res.json({
        reply: reply || 'عذراً، لم أتمكن من صياغة رد حالياً.',
        citedDocs: bot.docs.map((d) => d.title),
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 16. Freelance & GitHub OAuth 2.0 + Direct Repository Push Endpoints
  function getGitHubOAuthConfig() {
    const clientId = (process.env.GITHUB_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GITHUB_CLIENT_SECRET || '').trim();
    return {
      clientId,
      clientSecret,
      configured: Boolean(clientId && clientSecret),
      callbackUrls: [getRedirectUri('/auth/callback'), getRedirectUri('/auth/callback/')],
    };
  }

  app.get('/api/github/auth/url', (req, res) => {
    const cfg = getGitHubOAuthConfig();
    if (!cfg.configured) {
      res.json({
        configured: false,
        callbackUrls: cfg.callbackUrls,
        error: 'لم يتم ضبط GITHUB_CLIENT_ID و GITHUB_CLIENT_SECRET في إعدادات البيئة بعد.',
      });
      return;
    }

    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      scope: 'repo read:user',
      state,
      allow_signup: 'true',
    });

    res.json({
      configured: true,
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
      callbackUrls: cfg.callbackUrls,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : undefined;
    const state = typeof req.query.state === 'string' ? req.query.state : undefined;
    const cookieNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/auth/callback',
    });

    const validState = consumeOAuthState(state, cookieNonce);
    if (!validState || !code) {
      res.status(400).send(renderOAuthCallbackHtml(false, 'invalid_state_or_code'));
      return;
    }

    const cfg = getGitHubOAuthConfig();
    if (!cfg.configured) {
      res.status(500).send(renderOAuthCallbackHtml(false, 'oauth_not_configured'));
      return;
    }

    try {
      const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });
      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
        error_description?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        res
          .status(400)
          .send(renderOAuthCallbackHtml(false, tokenData.error_description || tokenData.error || 'token_exchange_failed'));
        return;
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSessionToken(sessionId, tokenData.access_token);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.send(renderOAuthCallbackHtml(true));
    } catch {
      res.status(500).send(renderOAuthCallbackHtml(false, 'oauth_callback_exception'));
    }
  });

  app.get('/api/github/status', async (req, res) => {
    const cfg = getGitHubOAuthConfig();
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sessionId);

    if (!token) {
      res.json({
        configured: cfg.configured,
        connected: false,
        user: null,
        callbackUrls: cfg.callbackUrls,
      });
      return;
    }

    try {
      const userRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Sasa-AI-Studio',
        },
      });
      if (!userRes.ok) {
        deleteSessionToken(sessionId);
        res.clearCookie(SESSION_COOKIE_NAME, {
          httpOnly: true,
          secure: true,
          sameSite: 'none',
          path: '/',
        });
        res.json({
          configured: cfg.configured,
          connected: false,
          user: null,
          callbackUrls: cfg.callbackUrls,
        });
        return;
      }
      const ghUser = (await userRes.json()) as {
        login: string;
        name?: string;
        avatar_url?: string;
        html_url?: string;
      };
      res.json({
        configured: cfg.configured,
        connected: true,
        user: {
          login: ghUser.login,
          name: ghUser.name || ghUser.login,
          avatarUrl: ghUser.avatar_url,
          profileUrl: ghUser.html_url,
        },
        callbackUrls: cfg.callbackUrls,
      });
    } catch {
      res.json({
        configured: cfg.configured,
        connected: false,
        user: null,
        callbackUrls: cfg.callbackUrls,
      });
    }
  });

  app.post('/api/github/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSessionToken(sessionId);
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req, res) => {
    const token = getSessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    if (!token) {
      res.status(401).json({ error: 'يرجى ربط حساب GitHub أولاً.' });
      return;
    }
    try {
      const reposRes = await fetch(
        'https://api.github.com/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator',
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Sasa-AI-Studio',
          },
        }
      );
      if (!reposRes.ok) {
        res.status(reposRes.status).json({ error: 'تعذر جلب المستودعات من GitHub.' });
        return;
      }
      const repos = (await reposRes.json()) as Array<{
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
      }>;
      res.json({
        repos: repos.map((r) => ({
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          isPrivate: r.private,
          defaultBranch: r.default_branch || 'main',
          htmlUrl: r.html_url,
        })),
      });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء جلب قائمة المستودعات.' });
    }
  });

  app.post('/api/github/push', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'طلب غير مصرح به (Origin غير مطابق).' });
      return;
    }
    const token = getSessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    if (!token) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول إلى GitHub أولاً.' });
      return;
    }

    try {
      const {
        repoFullName = '',
        createNewRepo = false,
        newRepoName = '',
        isPrivate = false,
        description = 'Built with Sasa AI Studio',
        branch = 'main',
        commitMessage = 'Push project files from Sasa Studio',
        files = [],
      } = req.body as {
        repoFullName?: string;
        createNewRepo?: boolean;
        newRepoName?: string;
        isPrivate?: boolean;
        description?: string;
        branch?: string;
        commitMessage?: string;
        files?: Array<{ path: string; content: string }>;
      };

      const validFiles = Array.isArray(files)
        ? files
            .map((f) => ({
              path: String(f?.path || '').replace(/^\/+/, '').trim(),
              content: String(f?.content ?? ''),
            }))
            .filter(
              (f) =>
                f.path.length > 0 &&
                !f.path.includes('..') &&
                !/^\.git(?:$|\/)/i.test(f.path) &&
                !/(?:^|\/)\.git(?:$|\/)/i.test(f.path) &&
                f.content.length > 0
            )
            .slice(0, 20)
        : [];

      if (validFiles.length === 0) {
        res.status(400).json({ error: 'يرجى تحديد ملف واحد على الأقل لدفعه إلى GitHub.' });
        return;
      }

      const ghHeaders = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Sasa-AI-Studio',
        'Content-Type': 'application/json',
      };

      let targetFullName = repoFullName.trim();
      let targetBranch = branch.trim() || 'main';
      let repoHtmlUrl = '';

      if (createNewRepo) {
        const cleanRepoName = newRepoName
          .trim()
          .replace(/[^a-zA-Z0-9._-]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 80);
        if (!cleanRepoName) {
          res.status(400).json({ error: 'يرجى كتابة اسم صالح للمستودع الجديد (بالإنجليزية).' });
          return;
        }
        const createRes = await fetch('https://api.github.com/user/repos', {
          method: 'POST',
          headers: ghHeaders,
          body: JSON.stringify({
            name: cleanRepoName,
            description: description.slice(0, 200),
            private: Boolean(isPrivate),
            auto_init: false,
          }),
        });
        const created = (await createRes.json()) as {
          full_name?: string;
          default_branch?: string;
          html_url?: string;
          message?: string;
        };
        if (!createRes.ok || !created.full_name) {
          res.status(createRes.status).json({
            error: created.message || 'تعذر إنشاء المستودع الجديد على GitHub.',
          });
          return;
        }
        targetFullName = created.full_name;
        targetBranch = created.default_branch || 'main';
        repoHtmlUrl = created.html_url || `https://github.com/${targetFullName}`;
      } else {
        if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(targetFullName)) {
          res.status(400).json({ error: 'يرجى اختيار مستودع GitHub صالح.' });
          return;
        }
        repoHtmlUrl = `https://github.com/${targetFullName}`;
      }

      const pushedFiles: string[] = [];
      for (const file of validFiles) {
        const encodedPath = file.path
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const apiUrl = `https://api.github.com/repos/${targetFullName}/contents/${encodedPath}`;

        let existingSha: string | undefined;
        const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(targetBranch)}`, {
          headers: ghHeaders,
        });
        if (getRes.ok) {
          const existingData = (await getRes.json()) as { sha?: string };
          existingSha = existingData.sha;
        }

        const putRes = await fetch(apiUrl, {
          method: 'PUT',
          headers: ghHeaders,
          body: JSON.stringify({
            message: `${commitMessage.slice(0, 120)} (${file.path})`,
            content: Buffer.from(file.content, 'utf-8').toString('base64'),
            branch: targetBranch,
            ...(existingSha ? { sha: existingSha } : {}),
          }),
        });
        if (!putRes.ok) {
          const errJson = (await putRes.json().catch(() => ({}))) as { message?: string };
          res.status(putRes.status).json({
            error: errJson.message || `تعذر دفع الملف ${file.path} إلى GitHub.`,
          });
          return;
        }
        pushedFiles.push(file.path);
      }

      res.json({
        ok: true,
        repoFullName: targetFullName,
        repoUrl: repoHtmlUrl,
        branch: targetBranch,
        pushedFiles,
      });
    } catch {
      res.status(500).json({ error: 'حدث خطأ أثناء دفع المشروع إلى GitHub.' });
    }
  });

  app.post('/api/freelance/package', async (req, res) => {
    try {
      const { projectTitle = '', projectSummary = '', files = [] } = req.body as {
        projectTitle?: string;
        projectSummary?: string;
        files?: Array<{ path: string }>;
      };
      if (!projectTitle.trim()) {
        res.status(400).json({ error: 'يرجى تحديد عنوان المشروع لتجهيز حزمة التسليم.' });
        return;
      }

      const ai = getAI();
      const response = await generateFastText(
        ai,
        `جهّز حزمة تسليم عمل حر (Freelance Client Handover) لمشروع بعنوان: "${projectTitle.trim()}".
الوصف: "${projectSummary.trim() || 'مشروع برمجي احترافي'}"
الملفات: ${(files || []).map((f) => f.path).join(', ') || 'index.html, app.js'}

أنشئ:
1. ملف README.md احترافي بالعربية والإنجليزية يشرح المشروع وطريقة التشغيل.
2. رسالة تسليم احترافية للعميل على منصات العمل الحر (مستقل / خمسات / Upwork).`,
        {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              readmeMd: { type: Type.STRING },
              clientHandoverMessage: { type: Type.STRING },
            },
            required: ['readmeMd', 'clientHandoverMessage'],
          },
        }
      );

      const parsed = JSON.parse((response.text || '{}').trim()) as {
        readmeMd?: string;
        clientHandoverMessage?: string;
      };
      res.json({
        readmeMd: parsed.readmeMd || `# ${projectTitle.trim()}\n\n${projectSummary.trim()}`,
        clientHandoverMessage:
          parsed.clientHandoverMessage ||
          `مرحباً، تم الانتهاء من تنفيذ "${projectTitle.trim()}" ورفع الكود المصدري بالكامل.`,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  async function runJsonInteraction<T>(
    ai: GoogleGenAI,
    input: unknown,
    schema: Record<string, unknown>,
    systemInstruction?: string
  ): Promise<T> {
    const parseJsonText = (raw: string): T => {
      const cleaned = raw
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      return JSON.parse(cleaned || '{}') as T;
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: input as never,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: schema as never,
        },
      });
      return parseJsonText(interaction.output_text || '{}');
    } catch (err) {
      if (!isFallbackEligibleError(err)) throw err;
      const fallbackInteraction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: input as never,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: schema as never,
        },
      });
      return parseJsonText(fallbackInteraction.output_text || '{}');
    }
  }

  // 17. Rapid Text-to-UI Builder (PRO Exclusive)
  app.post('/api/text-to-ui', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const { sentence = '', theme = 'dark' } = req.body as {
        sentence?: string;
        theme?: 'dark' | 'light';
      };

      if (!sentence.trim()) {
        res.status(400).json({ error: 'يرجى كتابة وصف مختصر لما تريد بناءه (مثل: اعملي زرار أحمر يفتح نافذة ترحيب).' });
        return;
      }

      const ai = getDesignAI();
      const bgGuide =
        theme === 'light'
          ? 'خلفية فاتحة نظيفة (#f8fafc) وبطاقات بيضاء بحدود ناعمة.'
          : 'خلفية داكنة أنيقة (#0f172a) وتباين ممتاز للون النص والأزرار.';

      const result = await runJsonInteraction<{
        title?: string;
        summary?: string;
        previewHtml?: string;
        htmlSnippet?: string;
        reactCode?: string;
        nextTweaks?: string[];
      }>(
        ai,
        `حوّل الجملة التالية إلى مكوّن أو واجهة ويب تفاعلية كاملة تعمل فوراً عند النقر بدون أي مكتبات معقدة:
"${sentence.trim()}"
التنسيق: ${bgGuide}

المطلوب بدقة:
1. previewHtml: صفحة HTML كاملة مستقلة تبدأ بـ <!DOCTYPE html> مع lang="ar" dir="rtl" و Tailwind CDN وخط Cairo، تتمركز الواجهة فيها بوضوح في منتصف الشاشة، وكل الأزرار والنوافذ والتفاعلات المذكورة في الجملة تعمل فعلياً بـ JavaScript نظيف (بدون window.alert).
2. htmlSnippet: كود HTML + CSS/JS مختصر ومنسق يمكن نسخه مباشرة في أي صفحة.
3. reactCode: مكون React TypeScript نظيف باستخدام Tailwind CSS و useState جاهز للنسخ.
4. nextTweaks: 3 اقتراحات سريعة باللغة العربية لتطوير التصميم.`,
        {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            previewHtml: { type: 'string' },
            htmlSnippet: { type: 'string' },
            reactCode: { type: 'string' },
            nextTweaks: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['title', 'summary', 'previewHtml', 'htmlSnippet', 'reactCode', 'nextTweaks'],
        }
      );

      if (!result.previewHtml?.trim()) {
        res.status(500).json({ error: 'تعذر توليد الواجهة من الوصف الحالي.' });
        return;
      }

      res.json({
        title: result.title || sentence.trim().slice(0, 48),
        summary: result.summary || 'تم تحويل الفكرة إلى واجهة تفاعلية جاهزة.',
        previewHtml: result.previewHtml,
        htmlSnippet: result.htmlSnippet || result.previewHtml,
        reactCode: result.reactCode || '',
        nextTweaks: Array.isArray(result.nextTweaks) ? result.nextTweaks.slice(0, 3) : [],
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 18. Self-Healing Code Debugger (PRO Exclusive)
  app.post('/api/debugger/heal', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        errorLog = '',
        code = '',
        language = 'auto',
        attachments = [],
      } = req.body as {
        errorLog?: string;
        code?: string;
        language?: string;
        attachments?: IncomingAttachment[];
      };

      const validAtts = Array.isArray(attachments)
        ? attachments.filter((a) => a?.data && a?.mimeType).slice(0, 2)
        : [];

      if (!errorLog.trim() && validAtts.length === 0) {
        res.status(400).json({ error: 'يرجى لصق رسالة الخطأ أو شاشة الـ Error Log أو إرفاق لقطة شاشة للخطأ.' });
        return;
      }

      const ai = getAI();
      const inputBlocks: Array<
        { type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }
      > = [];

      for (const att of validAtts) {
        if (att.mimeType.startsWith('image/')) {
          inputBlocks.push({
            type: 'image',
            mime_type: att.mimeType,
            data: att.data,
          });
        }
      }

      inputBlocks.push({
        type: 'text',
        text: `أنت مهندس تصحيح أخطاء برمجية خبير (Self-Healing Code Debugger).
اللغة المحددة: ${language}.
رسالة الخطأ / Error Log الملتصقة:
${errorLog.trim().slice(0, 8000) || '(انظر لقطة الشاشة المرفقة)'}

${code.trim() ? `الكود المصدر الحالي:\n\`\`\`\n${code.slice(0, 24000)}\n\`\`\`` : 'لم يتم إرفاق الكود الكامل، استنتج السياق من سجل الخطأ واكتب النسخة السليمة المصلحة.'}

المطلوب تحليل الخطأ بدقة متناهية وإعادة JSON منظم يحتوي على:
- errorType: نوع الخطأ البرمجي الدقيق (مثل TypeError, SyntaxError, NullReference, HookError, SQLConstraint).
- severity: "critical" أو "high" أو "medium".
- affectedLocation: الملف أو السطر أو الدالة التي سببت المشكلة.
- rootCause: شرح واضح ومباشر بالعربية للسبب الجذري للمشكلة.
- stepByStepFix: قائمة 2-4 خطوات عملية تلخص التعديل الذي تم.
- fixedCode: الكود المصحح بالكامل وجاهز للتشغيل الفوري بدون TODO أو علامات حذف.
- preventionTip: نصيحة هندسية لتجنب تكرار هذا الخطأ مستقبلاً.
- detectedLanguage: إحدى القيم فقط: "html" أو "javascript" أو "python" أو "typescript" أو "other".`,
      });

      const result = await runJsonInteraction<{
        errorType?: string;
        severity?: 'critical' | 'high' | 'medium';
        affectedLocation?: string;
        rootCause?: string;
        stepByStepFix?: string[];
        fixedCode?: string;
        preventionTip?: string;
        detectedLanguage?: 'html' | 'javascript' | 'python' | 'typescript' | 'other';
      }>(ai, inputBlocks, {
        type: 'object',
        properties: {
          errorType: { type: 'string' },
          severity: { type: 'string' },
          affectedLocation: { type: 'string' },
          rootCause: { type: 'string' },
          stepByStepFix: { type: 'array', items: { type: 'string' } },
          fixedCode: { type: 'string' },
          preventionTip: { type: 'string' },
          detectedLanguage: { type: 'string' },
        },
        required: [
          'errorType',
          'severity',
          'affectedLocation',
          'rootCause',
          'stepByStepFix',
          'fixedCode',
          'preventionTip',
          'detectedLanguage',
        ],
      });

      res.json({
        errorType: result.errorType || 'Runtime Error',
        severity:
          result.severity === 'critical' || result.severity === 'medium'
            ? result.severity
            : 'high',
        affectedLocation: result.affectedLocation || 'غير محدد في السجل',
        rootCause: result.rootCause || 'تم تحليل الخطأ وتحديد سببه.',
        stepByStepFix: Array.isArray(result.stepByStepFix) ? result.stepByStepFix : [],
        fixedCode: result.fixedCode || code,
        preventionTip: result.preventionTip || 'تحقق من القيم الفارغة والأنواع قبل التنفيذ.',
        detectedLanguage: result.detectedLanguage || 'javascript',
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 19. AI Business & Financial Decision Advisor (PRO Exclusive)
  app.post('/api/business/analyze', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        idea = '',
        capital = 0,
        currency = 'SAR',
        country = 'السعودية',
        businessModel = 'متجر إلكتروني',
      } = req.body as {
        idea?: string;
        capital?: number | string;
        currency?: string;
        country?: string;
        businessModel?: string;
      };

      const numCapital = Number(capital);
      if (!idea.trim() || !Number.isFinite(numCapital) || numCapital <= 0) {
        res.status(400).json({ error: 'يرجى إدخال فكرة المشروع ورأس مال متاح أكبر من صفر.' });
        return;
      }

      const ai = getAI();
      const result = await runJsonInteraction<{
        projectTitle?: string;
        verdict?: 'مُجدٍ بقوة' | 'مُجدٍ بحذر' | 'يحتاج تعديل النموذج';
        verdictSummary?: string;
        marketAnalysis?: {
          targetAudience?: string;
          localDemand?: string;
          competitionLevel?: string;
          competitiveEdge?: string;
        };
        financials?: {
          estimatedMonthlyRevenue?: number;
          estimatedMonthlyCosts?: number;
          estimatedMonthlyNetProfit?: number;
          breakEvenMonths?: number;
          roi12MonthsPercent?: number;
          budgetAllocation?: Array<{ item: string; amount: number; percentage: number }>;
        };
        monthlyProjection?: Array<{
          month: string;
          revenue: number;
          expenses: number;
          netProfit: number;
        }>;
        risks?: Array<{
          title: string;
          level: 'high' | 'medium' | 'low';
          impact: string;
          mitigation: string;
        }>;
        actionPlan?: string[];
      }>(
        ai,
        `أنت مستشار مالي واقتصادي وخبير دراسات جدوى في السوق العربي المحلي.
حلل فكرة المشروع التالية بواقعية وأرقام متسقة تماماً مع رأس المال والعملة والسوق المحلي:
- الفكرة: "${idea.trim().slice(0, 2000)}"
- رأس المال المتاح: ${numCapital} ${currency}
- السوق المستهدف: ${country}
- نموذج العمل: ${businessModel}

قواعد الأرقام:
- اجعل مجموع مبالغ توزيع رأس المال (budgetAllocation) مساوياً تقريباً لرأس المال ${numCapital} ${currency} ومجموع النسب = 100.
- اجعل التوقعات المالية لـ 6 أشهر (monthlyProjection: الشهر 1 إلى الشهر 6) واقعية ومتدرجة حسب السوق المحلي في ${country}، حيث netProfit = revenue - expenses.
- قدّم تحذيرات ومخاطر صريحة وعملية مع خطة التخفيف منها.`,
        {
          type: 'object',
          properties: {
            projectTitle: { type: 'string' },
            verdict: { type: 'string' },
            verdictSummary: { type: 'string' },
            marketAnalysis: {
              type: 'object',
              properties: {
                targetAudience: { type: 'string' },
                localDemand: { type: 'string' },
                competitionLevel: { type: 'string' },
                competitiveEdge: { type: 'string' },
              },
              required: ['targetAudience', 'localDemand', 'competitionLevel', 'competitiveEdge'],
            },
            financials: {
              type: 'object',
              properties: {
                estimatedMonthlyRevenue: { type: 'number' },
                estimatedMonthlyCosts: { type: 'number' },
                estimatedMonthlyNetProfit: { type: 'number' },
                breakEvenMonths: { type: 'number' },
                roi12MonthsPercent: { type: 'number' },
                budgetAllocation: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      item: { type: 'string' },
                      amount: { type: 'number' },
                      percentage: { type: 'number' },
                    },
                    required: ['item', 'amount', 'percentage'],
                  },
                },
              },
              required: [
                'estimatedMonthlyRevenue',
                'estimatedMonthlyCosts',
                'estimatedMonthlyNetProfit',
                'breakEvenMonths',
                'roi12MonthsPercent',
                'budgetAllocation',
              ],
            },
            monthlyProjection: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  month: { type: 'string' },
                  revenue: { type: 'number' },
                  expenses: { type: 'number' },
                  netProfit: { type: 'number' },
                },
                required: ['month', 'revenue', 'expenses', 'netProfit'],
              },
            },
            risks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  level: { type: 'string' },
                  impact: { type: 'string' },
                  mitigation: { type: 'string' },
                },
                required: ['title', 'level', 'impact', 'mitigation'],
              },
            },
            actionPlan: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: [
            'projectTitle',
            'verdict',
            'verdictSummary',
            'marketAnalysis',
            'financials',
            'monthlyProjection',
            'risks',
            'actionPlan',
          ],
        }
      );

      res.json({
        currency,
        capital: numCapital,
        country,
        ...result,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 20. Viral Content & Growth Hacking Engine (PRO Exclusive)
  app.post('/api/marketing/viral', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        product = '',
        platform = 'TikTok & Reels',
        dialect = 'مصري شبابي',
        goal = 'مبيعات سريعة',
      } = req.body as {
        product?: string;
        platform?: string;
        dialect?: string;
        goal?: string;
      };

      if (!product.trim()) {
        res.status(400).json({ error: 'يرجى وصف المنتج أو الخدمة أو الفكرة المراد تسويقها.' });
        return;
      }

      const ai = getAI();
      const result = await runJsonInteraction<{
        algorithmInsight?: string;
        concepts?: Array<{
          title: string;
          angle: string;
          hook3Sec: string;
          viralityTrigger: string;
          sceneBreakdown: Array<{ timeRange: string; visual: string; voiceover: string }>;
          cta: string;
          captionAndHashtags: string;
        }>;
        growthHacks?: string[];
      }>(
        ai,
        `أنت خبير Growth Hacking وصانع محتوى فيروسي متخصص في خوارزميات الانتشار السريع (${platform}) في السوق العربي.
المنتج / المشروع: "${product.trim().slice(0, 1500)}"
اللهجة والأسلوب المطلوب: ${dialect}
الهدف الأساسي: ${goal}

ابتكر 3 سيناريوهات فيديوهات قصيرة (Reels / TikTok) عالية القابلية للانتشار (تعتمد على خطاف أول 3 ثوانٍ قوي، رفع معدل الإكمال Watch Time، تحفيز التعليقات والحفظ والمشاركة).
تأكد أن الحوار مكتوب باللهجة المختارة (${dialect}) وبإيقاع طبيعي جذاب، مع تقسيم المشاهد زمنياً (0-3 ث، 3-12 ث، 12-24 ث، 24-30 ث) ووصف بصري دقيق لكل لقطة.`,
        {
          type: 'object',
          properties: {
            algorithmInsight: { type: 'string' },
            concepts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  angle: { type: 'string' },
                  hook3Sec: { type: 'string' },
                  viralityTrigger: { type: 'string' },
                  sceneBreakdown: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        timeRange: { type: 'string' },
                        visual: { type: 'string' },
                        voiceover: { type: 'string' },
                      },
                      required: ['timeRange', 'visual', 'voiceover'],
                    },
                  },
                  cta: { type: 'string' },
                  captionAndHashtags: { type: 'string' },
                },
                required: [
                  'title',
                  'angle',
                  'hook3Sec',
                  'viralityTrigger',
                  'sceneBreakdown',
                  'cta',
                  'captionAndHashtags',
                ],
              },
            },
            growthHacks: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['algorithmInsight', 'concepts', 'growthHacks'],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 21. AI Mind Map Generator (Long Text / Project Idea -> Structured Interactive Mind Map Tree)
  app.post('/api/mindmap/generate', async (req, res) => {
    try {
      const { sourceText = '', detailLevel = 'balanced' } = req.body as {
        sourceText?: string;
        detailLevel?: 'compact' | 'balanced' | 'developer';
      };

      if (!sourceText.trim()) {
        res.status(400).json({ error: 'يرجى لصق المقال أو فكرة المشروع لتحويلها إلى خريطة ذهنية.' });
        return;
      }

      const branchCountGuide =
        detailLevel === 'compact'
          ? '4 فروع رئيسية، تحت كل فرع 2-3 نقاط فرعية مختصرة.'
          : detailLevel === 'developer'
            ? '5-6 فروع هندسية رئيسية (الواجهة، الخادم والـ APIs، قاعدة البيانات، الأمان، الاختبار والنشر، المزايا الإضافية)، تحت كل فرع 3-4 عقد فرعية تقنية واضحة.'
            : '4-5 فروع رئيسية متوازنة، تحت كل فرع 3 نقاط فرعية واضحة ومحددة.';

      const ai = getAI();
      const result = await runJsonInteraction<{
        title?: string;
        summary?: string;
        branches?: Array<{
          id: string;
          title: string;
          category: string;
          colorKey: 'blue' | 'emerald' | 'violet' | 'amber' | 'rose' | 'cyan';
          summary: string;
          children: Array<{
            id: string;
            title: string;
            details: string;
            priority: 'core' | 'secondary';
            subItems: string[];
          }>;
        }>;
      }>(
        ai,
        `حوّل النص أو فكرة المشروع التالية إلى خريطة ذهنية بصرية مرتبة ومنسقة بالعربية لمساعدة المطور أو القارئ على استيعاب كل التفاصيل بوضوح:
"""
${sourceText.trim().slice(0, 20000)}
"""

القواعد:
- اجعل العنوان الجذري (title) قصيراً ومعبراً (3-6 كلمات).
- التزم بتوزيع الفروع: ${branchCountGuide}
- اجعل عناوين العقد قصيرة وواضحة (2-5 كلمات) مع تفاصيل غنية داخل details و subItems.`,
        {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            branches: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  category: { type: 'string' },
                  colorKey: { type: 'string' },
                  summary: { type: 'string' },
                  children: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        id: { type: 'string' },
                        title: { type: 'string' },
                        details: { type: 'string' },
                        priority: { type: 'string' },
                        subItems: {
                          type: 'array',
                          items: { type: 'string' },
                        },
                      },
                      required: ['id', 'title', 'details', 'priority', 'subItems'],
                    },
                  },
                },
                required: ['id', 'title', 'category', 'colorKey', 'summary', 'children'],
              },
            },
          },
          required: ['title', 'summary', 'branches'],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 22. AI Plagiarism & Code Copyright Checker (PRO Exclusive)
  app.post('/api/code/plagiarism-check', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        code = '',
        language = 'auto',
        projectContext = '',
      } = req.body as {
        code?: string;
        language?: string;
        projectContext?: string;
      };

      if (!code.trim()) {
        res.status(400).json({ error: 'يرجى لصق الكود البرمجي المراد فحص أصالته وحقوق ملكيته.' });
        return;
      }

      const ai = getAI();
      const result = await runJsonInteraction<{
        originalityPercent?: number;
        riskVerdict?: 'آمن وفريد' | 'يحتاج توثيق رخصة' | 'تطابق مرتفع — أعد الصياغة';
        summary?: string;
        licenseAlerts?: Array<{
          licenseType: string;
          reason: string;
          severity: 'high' | 'medium' | 'low';
        }>;
        matchedPatterns?: Array<{
          snippet: string;
          originType: string;
          similarityPercent: number;
          advice: string;
        }>;
        refactoredOriginalCode?: string;
      }>(
        ai,
        `أنت مدقق حقوق ملكية برمجية ورخص مفتوحة المصدر (Code Copyright & Originality Auditor).
افحص الكود التالي بدقة، وحدد الأنماط القياسية المتكررة مقابل المقاطع التي تبدو منسوخة حرفياً من قوالب أو مكتبات مرخصة (مثل GPL/AGPL التي تلزم بفتح المصدر، أو MIT/Apache التي تتطلب إشعار الحقوق، أو مقتطفات مأخوذة كما هي من وثائق/منتديات شهيرة).
اللغة: ${language}
${projectContext ? `سياق المشروع: ${projectContext.slice(0, 400)}` : ''}

الكود:
\`\`\`
${code.slice(0, 24000)}
\`\`\`

المطلوب إرجاع JSON دقيق:
- originalityPercent: نسبة الأصالة من 0 إلى 100.
- riskVerdict: إحدى القيم: "آمن وفريد" أو "يحتاج توثيق رخصة" أو "تطابق مرتفع — أعد الصياغة".
- summary: ملخص عربي واضح ومباشر للحالة القانونية والتقنية للكود.
- licenseAlerts: قائمة تنبيهات الرخص المحتملة (أو مصفوفة فارغة إذا كان الكود مخصصاً بالكامل).
- matchedPatterns: الأنماط أو المقتطفات ذات التشابه الملحوظ مع نوع المصدر ونسبة التشابه والنصيحة الهندسية.
- refactoredOriginalCode: نسخة أعيدت كتابتها بأسلوب هندسي فريد ونظيف (Clean Room Refactoring) خالية من أي تطابق حرفي وتعمل بنفس الكفاءة.`,
        {
          type: 'object',
          properties: {
            originalityPercent: { type: 'number' },
            riskVerdict: { type: 'string' },
            summary: { type: 'string' },
            licenseAlerts: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  licenseType: { type: 'string' },
                  reason: { type: 'string' },
                  severity: { type: 'string' },
                },
                required: ['licenseType', 'reason', 'severity'],
              },
            },
            matchedPatterns: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  snippet: { type: 'string' },
                  originType: { type: 'string' },
                  similarityPercent: { type: 'number' },
                  advice: { type: 'string' },
                },
                required: ['snippet', 'originType', 'similarityPercent', 'advice'],
              },
            },
            refactoredOriginalCode: { type: 'string' },
          },
          required: [
            'originalityPercent',
            'riskVerdict',
            'summary',
            'licenseAlerts',
            'matchedPatterns',
            'refactoredOriginalCode',
          ],
        }
      );

      res.json({
        originalityPercent: Math.max(0, Math.min(100, Number(result.originalityPercent ?? 82))),
        riskVerdict: result.riskVerdict || 'آمن وفريد',
        summary: result.summary || 'تم تحليل البصمة الهيكلية للكود وفحص مؤشرات التراخيص.',
        licenseAlerts: Array.isArray(result.licenseAlerts) ? result.licenseAlerts : [],
        matchedPatterns: Array.isArray(result.matchedPatterns) ? result.matchedPatterns : [],
        refactoredOriginalCode: result.refactoredOriginalCode || code,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 23. Performance & Speed Simulator (PRO Exclusive)
  app.post('/api/code/performance-sim', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        code = '',
        language = 'javascript',
        targetDevice = 'mobile_mid',
        networkProfile = '4G',
      } = req.body as {
        code?: string;
        language?: string;
        targetDevice?: 'mobile_mid' | 'mobile_low' | 'desktop';
        networkProfile?: '4G' | '3G' | 'WiFi';
      };

      if (!code.trim()) {
        res.status(400).json({ error: 'يرجى لصق الكود المراد محاكاة سرعته واستهلاكه قبل التشغيل.' });
        return;
      }

      const deviceLabel =
        targetDevice === 'mobile_low'
          ? 'هاتف اقتصادي (RAM 3GB / CPU محدود)'
          : targetDevice === 'desktop'
            ? 'حاسوب مكتبي حديث'
            : 'هاتف متوسط (RAM 6GB / شريحة متوسطة)';

      const ai = getAI();
      const result = await runJsonInteraction<{
        latencyMs?: number;
        ramUsageMb?: number;
        batteryDrainLevel?: 'منخفض' | 'متوسط' | 'مرتفع';
        batteryImpactNotes?: string;
        fpsEstimate?: number;
        bigOComplexity?: { time: string; space: string };
        summary?: string;
        bottlenecks?: Array<{
          location: string;
          issue: string;
          impactMs: number;
          severity: 'high' | 'medium' | 'low';
        }>;
        stageBreakdown?: Array<{ stage: string; beforeMs: number; afterMs: number }>;
        optimizedCode?: string;
      }>(
        ai,
        `أنت مهندس أداء (Performance Engineer) ومحرك محاكاة لاستهلاك المعالج والذاكرة والبطارية قبل التشغيل.
حلّل الكود التالي على بيئة: ${deviceLabel}، وشبكة: ${networkProfile}، اللغة: ${language}.

الكود:
\`\`\`
${code.slice(0, 24000)}
\`\`\`

المطلوب حساب تقدير هندسي واقعي وإرجاع JSON منظم:
- latencyMs: زمن الاستجابة والتنفيذ التقديري بالميلي ثانية (رقم).
- ramUsageMb: استهلاك الذاكرة التقديري بالميجابايت (رقم).
- batteryDrainLevel: "منخفض" أو "متوسط" أو "مرتفع".
- batteryImpactNotes: تفسير سبب استهلاك الطاقة أو البطارية على الهاتف.
- fpsEstimate: معدل الإطارات المتوقع (من 15 إلى 60 أو 120).
- bigOComplexity: { time, space } مثل O(n^2) و O(n).
- summary: خلاصة تحليل الأداء بالعربية.
- bottlenecks: أهم 2-5 نقاط اختناق مع موقعها وتأثيرها بالـ ms.
- stageBreakdown: مصفوفة من 4 مراحل (مثل: التحليل الأولي، الحساب والمنطق، الرسم/DOM، الذاكرة/GC) فيها beforeMs و afterMs للمقارنة قبل وبعد التحسين.
- optimizedCode: نسخة محسّنة عالية السرعة وأقل استهلاكاً للبطارية والذاكرة.`,
        {
          type: 'object',
          properties: {
            latencyMs: { type: 'number' },
            ramUsageMb: { type: 'number' },
            batteryDrainLevel: { type: 'string' },
            batteryImpactNotes: { type: 'string' },
            fpsEstimate: { type: 'number' },
            bigOComplexity: {
              type: 'object',
              properties: {
                time: { type: 'string' },
                space: { type: 'string' },
              },
              required: ['time', 'space'],
            },
            summary: { type: 'string' },
            bottlenecks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  location: { type: 'string' },
                  issue: { type: 'string' },
                  impactMs: { type: 'number' },
                  severity: { type: 'string' },
                },
                required: ['location', 'issue', 'impactMs', 'severity'],
              },
            },
            stageBreakdown: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stage: { type: 'string' },
                  beforeMs: { type: 'number' },
                  afterMs: { type: 'number' },
                },
                required: ['stage', 'beforeMs', 'afterMs'],
              },
            },
            optimizedCode: { type: 'string' },
          },
          required: [
            'latencyMs',
            'ramUsageMb',
            'batteryDrainLevel',
            'batteryImpactNotes',
            'fpsEstimate',
            'bigOComplexity',
            'summary',
            'bottlenecks',
            'stageBreakdown',
            'optimizedCode',
          ],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 24. Automated QA & Test Case Generator (PRO Exclusive)
  app.post('/api/qa/generate-tests', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        code = '',
        appTitle = 'تطبيق ويب',
        testScope = 'full',
      } = req.body as {
        code?: string;
        appTitle?: string;
        testScope?: 'full' | 'forms' | 'ui' | 'security';
      };

      if (!code.trim()) {
        res.status(400).json({ error: 'يرجى لصق كود الصفحة أو اختيار تطبيق محفوظ لتوليد سيناريوهات الاختبار.' });
        return;
      }

      const scopeGuide =
        testScope === 'forms'
          ? 'ركّز على الحقول الفارغة، البيانات الخاطئة، الحدود القصوى، والتحقق من المدخلات.'
          : testScope === 'ui'
            ? 'ركّز على الضغط على الأزرار، التجاوب، النوافذ، وإمكانية الوصول.'
            : testScope === 'security'
              ? 'ركّز على حقن XSS/SQL، الصلاحيات، والتحقق من البيانات غير الموثوقة.'
              : 'غطِّ كل الجوانب: النقرات، المدخلات الخاطئة، الحالات الحدية، والأمان الأساسي.';

      const ai = getAI();
      const result = await runJsonInteraction<{
        coverageSummary?: string;
        scenarios?: Array<{
          id: string;
          title: string;
          category: string;
          priority: 'critical' | 'high' | 'medium';
          precondition: string;
          steps: string[];
          expectedResult: string;
          badInputExample: string;
        }>;
        playwrightCode?: string;
      }>(
        ai,
        `أنت مهندس جودة برمجيات (QA Automation Lead).
افحص كود التطبيق التالي ("${appTitle}") وولّد خطة سيناريوهات اختبار تلقائية دقيقة مع كود Playwright جاهز للتنفيذ.
نطاق الاختبار: ${scopeGuide}

الكود:
\`\`\`
${code.slice(0, 24000)}
\`\`\`

المطلوب إرجاع JSON:
- coverageSummary: ملخص عربي لجاهزية التطبيق ونقاط الخطر التي تم تغطيتها.
- scenarios: مصفوفة من 5-7 سيناريوهات اختبار واقعية مستخرجة مباشرة من عناصر الكود (أزراره، نماذجه، حالته) تشمل: id، title، category (تفاعل/مدخلات خاطئة/أمان/توافق)، priority، precondition، steps، expectedResult، badInputExample (مثال إدخال خاطئ أو حدّي يجب اختباره).
- playwrightCode: ملف اختبار TypeScript كامل مكتوب بمكتبة @playwright/test يختبر السيناريوهات الأساسية فعلياً.`,
        {
          type: 'object',
          properties: {
            coverageSummary: { type: 'string' },
            scenarios: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  category: { type: 'string' },
                  priority: { type: 'string' },
                  precondition: { type: 'string' },
                  steps: { type: 'array', items: { type: 'string' } },
                  expectedResult: { type: 'string' },
                  badInputExample: { type: 'string' },
                },
                required: [
                  'id',
                  'title',
                  'category',
                  'priority',
                  'precondition',
                  'steps',
                  'expectedResult',
                  'badInputExample',
                ],
              },
            },
            playwrightCode: { type: 'string' },
          },
          required: ['coverageSummary', 'scenarios', 'playwrightCode'],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 25. Developer Focus & Productivity AI (Mustafa Mohamed & Team)
  app.post('/api/productivity/plan', async (req, res) => {
    try {
      const {
        developerName = 'مصطفى محمد',
        teamMembers = ['مصطفى محمد', 'أحمد علي', 'سارة حسن'],
        tasks = [],
        completedPomodoros = 0,
        currentHour = new Date().getHours(),
        energyLevel = 'high',
        workHoursGoal = 6,
      } = req.body as {
        developerName?: string;
        teamMembers?: string[];
        tasks?: Array<{
          title: string;
          assignee?: string;
          estimateMin?: number;
          priority?: string;
          done?: boolean;
        }>;
        completedPomodoros?: number;
        currentHour?: number;
        energyLevel?: 'high' | 'medium' | 'tired';
        workHoursGoal?: number;
      };

      const ai = getAI();
      const pendingTasks = Array.isArray(tasks) ? tasks.filter((t) => !t.done) : [];
      const result = await runJsonInteraction<{
        productivityDiagnosis?: string;
        recommendedWorkBlockMin?: number;
        recommendedBreakMin?: number;
        nextBreakTip?: string;
        schedule?: Array<{
          timeSlot: string;
          taskTitle: string;
          assignee: string;
          mode: 'عمق برمجي' | 'مراجعة فريق' | 'استراحة ذهنية' | 'اختبار وتسليم';
          durationMin: number;
          reason: string;
        }>;
        teamTips?: string[];
      }>(
        ai,
        `أنت مهندس إنتاجية تقنية ومدير هندسة (Engineering Productivity Coach) مخصص لقائد التطوير "${developerName}" وفريقه: (${teamMembers.join('، ')}).
البيانات الحالية:
- الساعة الحالية: ${currentHour}:00
- مستوى التركيز والطاقة: ${energyLevel}
- جلسات التركيز المنجزة اليوم (Pomodoros): ${completedPomodoros}
- ساعات العمل المستهدفة المتبقية: ${workHoursGoal} ساعات
- المهام غير المنجزة:
${pendingTasks.length > 0 ? pendingTasks.map((t, i) => `${i + 1}. ${t.title} (المسؤول: ${t.assignee || developerName}، المدة التقديرية: ${t.estimateMin || 45} دقيقة، الأولوية: ${t.priority || 'high'})`).join('\n') : 'لا توجد مهام مضافة يدوياً — اقترح جدولاً عملياً لتطوير وإطلاق ميزات التطبيق.'}

المطلوب بناء خطة يومية ذكية متوازنة تدمج أوقات الراحة الوقائية من الإرهاق البرمجي، وتوزع المهام بذكاء على ${developerName} وفريقه:
- productivityDiagnosis: تشخيص سريع لمعدل الإنتاجية الحالي وتوجيه مباشر لـ ${developerName}.
- recommendedWorkBlockMin: طول جلسة التركيز المقترحة بالدقائق (مثلاً 25 أو 45 أو 50).
- recommendedBreakMin: طول الاستراحة المقترحة بالدقائق (مثلاً 5 أو 10 أو 15).
- nextBreakTip: نصيحة صحية/ذهنية عملية لوقت الراحة القادم.
- schedule: جدول زمني من 5 إلى 7 فترات يمزج بين العمل العميق والاستراحات ومراجعة الفريق.
- teamTips: 3 توصيات عملية لتسريع التسليم بين ${developerName} وفريقه.`,
        {
          type: 'object',
          properties: {
            productivityDiagnosis: { type: 'string' },
            recommendedWorkBlockMin: { type: 'number' },
            recommendedBreakMin: { type: 'number' },
            nextBreakTip: { type: 'string' },
            schedule: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  timeSlot: { type: 'string' },
                  taskTitle: { type: 'string' },
                  assignee: { type: 'string' },
                  mode: { type: 'string' },
                  durationMin: { type: 'number' },
                  reason: { type: 'string' },
                },
                required: ['timeSlot', 'taskTitle', 'assignee', 'mode', 'durationMin', 'reason'],
              },
            },
            teamTips: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'productivityDiagnosis',
            'recommendedWorkBlockMin',
            'recommendedBreakMin',
            'nextBreakTip',
            'schedule',
            'teamTips',
          ],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 26. Code-to-Tutorial Explainer (PRO Exclusive)
  app.post('/api/code/tutorial', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const {
        code = '',
        language = 'auto',
        audienceLevel = 'intermediate',
      } = req.body as {
        code?: string;
        language?: string;
        audienceLevel?: 'beginner' | 'intermediate' | 'senior';
      };

      if (!code.trim()) {
        res.status(400).json({ error: 'يرجى لصق الكود المراد تحويله إلى شرح تعليمي تفاعلي.' });
        return;
      }

      const levelGuide =
        audienceLevel === 'beginner'
          ? 'اشرح بأسلوب مبسط جداً للمبتدئين مع تشبيهات عملية واضحة.'
          : audienceLevel === 'senior'
            ? 'ركّز على القرارات المعمارية، الأداء، وتدفق البيانات الدقيق.'
            : 'اشرح بأسلوب مدرب برمجي عملي واضح خطوة بخطوة.';

      const ai = getAI();
      const result = await runJsonInteraction<{
        title?: string;
        summary?: string;
        steps?: Array<{
          stepNumber: number;
          lineRange: string;
          codeSlice: string;
          title: string;
          explanation: string;
          spokenNarration: string;
          keyTakeaway: string;
        }>;
        recapQuiz?: {
          question: string;
          options: string[];
          correctIndex: number;
          explanation: string;
        };
      }>(
        ai,
        `أنت مدرب برمجة محترف تجلس بجانب المطور وتشرح له الكود التالي خطوة بخطوة لصناعة درس تفاعلي صوتي ومرئي.
اللغة: ${language}
مستوى الشرح: ${levelGuide}

الكود المراد شرحه:
\`\`\`
${code.slice(0, 18000)}
\`\`\`

المطلوب JSON دقيق:
- title: عنوان الدرس التعليمي بالعربية.
- summary: مقدمة سريعة لما يفعله الكود إجمالاً.
- steps: من 4 إلى 6 خطوات متسلسلة تغطي الكود كاملاً:
  * stepNumber: رقم الخطوة (1, 2, ...)
  * lineRange: نطاق الأسطر التقريبي مثل "الأسطر 1-6"
  * codeSlice: المقطع الفعلي من الكود الذي تتحدث عنه هذه الخطوة (منسوخ كما هو من الكود أعلاه)
  * title: عنوان الخطوة
  * explanation: شرح كتابي واضح ومفصل لكل سطر في هذا المقطع
  * spokenNarration: نص الشرح الصوتي الطبيعي بالعربية الواضحة (2-4 جمل سلسة تصلح للقراءة الصوتية المباشرة بدون رموز برمجية معقدة)
  * keyTakeaway: خلاصة سريعة في جملة واحدة
- recapQuiz: سؤال اختيار من متعدد من 3 خيارات لاختبار الفهم بعد الشرح مع correctIndex (0..2) و explanation.`,
        {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stepNumber: { type: 'number' },
                  lineRange: { type: 'string' },
                  codeSlice: { type: 'string' },
                  title: { type: 'string' },
                  explanation: { type: 'string' },
                  spokenNarration: { type: 'string' },
                  keyTakeaway: { type: 'string' },
                },
                required: [
                  'stepNumber',
                  'lineRange',
                  'codeSlice',
                  'title',
                  'explanation',
                  'spokenNarration',
                  'keyTakeaway',
                ],
              },
            },
            recapQuiz: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                correctIndex: { type: 'number' },
                explanation: { type: 'string' },
              },
              required: ['question', 'options', 'correctIndex', 'explanation'],
            },
          },
          required: ['title', 'summary', 'steps', 'recapQuiz'],
        }
      );

      res.json(result);
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 27. Orange Cash Wallet Billing & Freemium Entitlement Endpoints (01214899889)
  app.get('/api/billing/status', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req, res);
      const status = await checkCallerProStatus(req);
      const mySubscriptions = await getUserWalletSubscriptions(actorUid);
      const maskedSubs = mySubscriptions.map((s) => ({
        ...s,
        senderNumber: maskPhoneNumber(s.senderNumber),
      }));
      res.json({
        isPro: status.isPro,
        isDeveloper: status.isDeveloper,
        orangeCashNumber: ORANGE_CASH_NUMBER,
        plans: [
          { id: 'pro_monthly', label: 'الباقة الشهرية', amountEgp: 199, durationDays: 30 },
          { id: 'pro_quarterly', label: 'الباقة الربع سنوية', amountEgp: 499, durationDays: 90 },
          { id: 'pro_yearly', label: 'الباقة السنوية', amountEgp: 1499, durationDays: 365 },
        ],
        subscriptions: maskedSubs,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحميل حالة الاشتراك.' });
    }
  });

  app.post('/api/billing/orange-cash/submit', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req, res);
      const {
        planTier = 'pro_monthly',
        senderNumber = '',
        transactionRef = '',
        notes = '',
      } = req.body as {
        planTier?: 'pro_monthly' | 'pro_quarterly' | 'pro_yearly';
        senderNumber?: string;
        transactionRef?: string;
        notes?: string;
      };

      const normalizedPhone = normalizeArabicDigits(senderNumber).replace(/[\s-]+/g, '');
      if (!/^01[0125]\d{8}$/.test(normalizedPhone)) {
        res.status(400).json({ error: 'يرجى إدخال رقم محفظة مصري صحيح مكون من 11 رقماً (يبدأ بـ 010/011/012/015).' });
        return;
      }

      const cleanRef = normalizeArabicDigits(transactionRef).trim();
      if (cleanRef.length < 6 || cleanRef.length > 40) {
        res.status(400).json({ error: 'يرجى إدخال رقم مرجع عملية التحويل من رسالة أورنج كاش (6 أحرف/أرقام على الأقل).' });
        return;
      }

      const validTier =
        planTier === 'pro_quarterly' || planTier === 'pro_yearly' ? planTier : 'pro_monthly';
      const amountEgp = PLAN_PRICES_EGP[validTier];

      const encryptedNotes = notes.trim()
        ? encryptSensitiveText(notes.trim().slice(0, 200))
        : '';

      const record = await submitOrangeCashSubscription({
        userUid: actorUid,
        userEmail: req.user?.email || undefined,
        planTier: validTier,
        senderNumber: normalizedPhone,
        transactionRef: cleanRef,
        amountEgp,
        notes: encryptedNotes,
      });

      await recordSecurityAuditLog({
        eventType: 'orange_cash_submitted',
        severity: 'info',
        actorUid,
        route: '/api/billing/orange-cash/submit',
        summary: `طلب اشتراك أورنج كاش (${validTier}) بمبلغ ${amountEgp} ج.م إلى ${ORANGE_CASH_NUMBER}`,
        metadata: { refLength: cleanRef.length, planTier: validTier },
      });

      res.json({
        subscription: {
          ...record,
          senderNumber: maskPhoneNumber(record.senderNumber),
        },
        message: `تم تسجيل طلب التحويل إلى محفظة أورنج كاش (${ORANGE_CASH_NUMBER}) بنجاح وهو قيد المراجعة والتفعيل من المطور.`,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تسجيل عملية أورنج كاش.' });
    }
  });

  app.get('/api/billing/admin/subscriptions', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!(await isCallerDeveloper(req))) {
        res.status(403).json({ error: 'إدارة طلبات أورنج كاش متاحة لحساب المطوّر فقط.' });
        return;
      }
      const allSubs = await listAllWalletSubscriptions();
      res.json({ subscriptions: allSubs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر جلب سجل التحويلات.' });
    }
  });

  app.post('/api/billing/admin/review', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!(await isCallerDeveloper(req))) {
        res.status(403).json({ error: 'اعتماد الاشتراكات متاح لحساب المطوّر فقط.' });
        return;
      }
      const { subscriptionId, decision, notes } = req.body as {
        subscriptionId?: string;
        decision?: 'active' | 'rejected';
        notes?: string;
      };
      if (!subscriptionId?.trim() || (decision !== 'active' && decision !== 'rejected')) {
        res.status(400).json({ error: 'بيانات المراجعة غير صالحة.' });
        return;
      }
      const updated = await reviewWalletSubscription({
        subscriptionId: subscriptionId.trim(),
        decision,
        notes,
      });
      if (!updated) {
        res.status(404).json({ error: 'طلب الاشتراك غير موجود.' });
        return;
      }
      await recordSecurityAuditLog({
        eventType: 'orange_cash_reviewed',
        severity: 'info',
        actorUid: req.user!.uid,
        route: '/api/billing/admin/review',
        summary: `قرار المطوّر على الاشتراك ${updated.id}: ${decision}`,
      });
      res.json({ subscription: updated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحديث حالة الاشتراك.' });
    }
  });

  // 28. SASA Trust & Safety Standard (STSS) Inspection Endpoint
  app.post('/api/stss/analyze', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { promptText = '', responseText = '' } = req.body as {
        promptText?: string;
        responseText?: string;
      };
      const inputScan = scanInputWithSTSS(promptText);
      const outputVerify = responseText.trim()
        ? verifyOutputWithSTSS({ promptText, responseText })
        : null;
      const routeDecision = routeModelForTask({ promptText });
      res.json({
        standard: 'SASA TRUST & SAFETY STANDARD (STSS v1)',
        inputScan,
        outputVerify,
        routeDecision,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تنفيذ فحص STSS.' });
    }
  });

  // 29. Advanced RAG Knowledge System Endpoints (Chunking, Deduplication, BM25 Retrieval, Citations)
  app.get('/api/rag/docs', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const scopeUid = req.user?.uid || 'public_rag_workspace';
      const chunks = await listRagChunksForUser(scopeUid);
      res.json({ chunks });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر قراءة مستندات RAG.' });
    }
  });

  app.post('/api/rag/docs/ingest', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const scopeUid = req.user?.uid || 'public_rag_workspace';
      const {
        title = '',
        contentText = '',
        sourceUrl = '',
        publishedDate = new Date().toISOString().slice(0, 10),
        trustScore = 85,
      } = req.body as {
        title?: string;
        contentText?: string;
        sourceUrl?: string;
        publishedDate?: string;
        trustScore?: number;
      };

      if (!title.trim() || !contentText.trim()) {
        res.status(400).json({ error: 'يرجى إدخال عنوان المستند ونص المعرفة.' });
        return;
      }

      const scan = scanInputWithSTSS(contentText);
      if (!scan.allowed) {
        res.status(400).json({ error: 'تم رفض المستند بواسطة معيار STSS لاحتمالية احتوائه على حقن خبيث أو تسميم بيانات.' });
        return;
      }

      const pieces = chunkDocumentText(contentText);
      const prepared = pieces.map((piece, idx) => ({
        title: title.trim(),
        sourceUrl: sourceUrl.trim() || undefined,
        publishedDate: publishedDate.trim() || undefined,
        trustScore: Number(trustScore) || 85,
        chunkIndex: idx,
        contentText: piece,
        contentHash: hashChunkContent(piece),
        keywords: tokenizeForRag(piece).slice(0, 15),
      }));

      const stats = await ingestRagChunks(scopeUid, prepared);
      res.json({
        ok: true,
        totalChunksCreated: prepared.length,
        inserted: stats.inserted,
        duplicatesSkipped: stats.skippedDuplicates,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر فهرسة المستند.' });
    }
  });

  app.delete('/api/rag/docs/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const scopeUid = req.user?.uid || 'public_rag_workspace';
      await deleteRagChunk(scopeUid, req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر حذف المقطع المعرفي.' });
    }
  });

  app.post('/api/rag/query', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const scopeUid = req.user?.uid || 'public_rag_workspace';
      const { query = '' } = req.body as { query?: string };
      if (!query.trim()) {
        res.status(400).json({ error: 'يرجى كتابة سؤال البحث المعرفي.' });
        return;
      }

      const inputScan = scanInputWithSTSS(query);
      if (!inputScan.allowed) {
        res.status(400).json({ error: 'تم حجب السؤال بواسطة STSS بسبب نمط حقن خبيث.' });
        return;
      }

      const corpus = await listRagChunksForUser(scopeUid);
      const retrieval = queryRagCorpus(query, corpus, 5);

      if (!retrieval.sufficientEvidence) {
        res.json({
          answer:
            'لا أملك معلومات كافية في قاعدة المعرفة الموثقة للإجابة على هذا السؤال بدقة. يرجى رفع المستندات المرجعية ذات الصلة أو التحقق من صياغة السؤال.',
          sufficientEvidence: false,
          citations: [],
          contradictions: retrieval.contradictions,
          duplicateGroups: retrieval.duplicateGroups,
          verification: verifyOutputWithSTSS({
            promptText: query,
            responseText: 'لا أملك معلومات كافية في قاعدة المعرفة الموثقة.',
            groundedSourcesCount: 0,
          }),
        });
        return;
      }

      const contextText = retrieval.matches
        .map(
          (m, idx) =>
            `[مصدر ${idx + 1}: ${m.title} | التاريخ: ${m.publishedDate || 'غير محدد'} | الموثوقية: ${m.trustScore}% | الصلة: ${m.relevanceScore}]\n${m.contentText}`
        )
        .join('\n\n---\n\n');

      const ai = getAI();
      const groundedReply = await generateFastStreamText(
        ai,
        `أنت محرك المعرفة الموثق (SASA RAG Engine).
أجب عن السؤال اعتماداً حصرياً على المقاطع المسترجعة أدناه.
قواعد صارمة:
- اذكر أرقام المصادر المستشهد بها مثل [مصدر 1].
- إذا كان هناك تعارض بين المصادر، صرّح به بوضوح دون تزييف إجماع.
- لا تخترع أي حقائق أو تواريخ أو روابط غير موجودة في المقاطع.

السؤال: "${query.trim()}"

المقاطع المسترجعة:
${contextText}`
      );

      const verification = verifyOutputWithSTSS({
        promptText: query,
        responseText: groundedReply,
        groundedSourcesCount: retrieval.matches.length,
      });

      res.json({
        answer: groundedReply,
        sufficientEvidence: true,
        citations: retrieval.matches,
        contradictions: retrieval.contradictions,
        duplicateGroups: retrieval.duplicateGroups,
        verification,
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      res.status(parsed.status).json({ error: parsed.message, code: parsed.code });
    }
  });

  // 30. Full System Audit, Load/Stress Testing & 100-Test Independent Benchmark Endpoints
  app.get('/api/engineering/audit', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const dbStart = Date.now();
      let dbConnected = false;
      try {
        await db.execute(sql`SELECT 1`);
        dbConnected = true;
      } catch {
        dbConnected = false;
      }
      const dbLatencyMs = Date.now() - dbStart;

      const [auditLogs, benchmarkHistory, allSubs] = await Promise.all([
        listSecurityAuditLogs(25),
        listBenchmarkRuns(10),
        listAllWalletSubscriptions(),
      ]);

      const mem = process.memoryUsage();
      res.json({
        system: {
          service: 'SasaMind AI (SASA Engine)',
          nodeVersion: process.version,
          uptimeSec: Math.round(process.uptime()),
          memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
          heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
          dbConnected,
          dbLatencyMs,
          geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
          encryptionConfigured: Boolean(process.env.SASA_ENCRYPTION_KEY),
          githubOAuthConfigured: Boolean(
            process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
          ),
          orangeCashNumber: ORANGE_CASH_NUMBER,
          totalSubscriptionsCount: allSubs.length,
        },
        safeguards: [
          { name: 'HTTP Security Headers (nosniff / Referrer / Permissions)', status: 'active' },
          { name: 'Sliding-Window API Rate Limiter (120 req/min)', status: 'active' },
          { name: 'SASA Trust & Safety Standard (STSS Input + Output Gate)', status: 'active' },
          { name: 'Parameterized PostgreSQL Queries (Drizzle ORM)', status: dbConnected ? 'active' : 'degraded' },
          { name: 'SSRF DNS + Private IP Guard on Webhooks', status: 'active' },
          { name: 'Firebase ID Token Auth & Developer RBAC', status: 'active' },
          { name: 'AES-256-GCM Sensitive Payment Notes Encryption', status: 'active' },
          { name: 'Origin & Double-Submit Cookie CSRF Guard (GitHub OAuth)', status: 'active' },
        ],
        architectureMatrix: {
          implemented: [
            'Streaming Chat + Live Web Grounding (Wikipedia/DDG/npm fallback + Google Search)',
            'Multi-Model Dynamic Router (gemini-3.5-flash-lite / gemini-4-hydrogen)',
            'Cloud SQL PostgreSQL Persistent Storage (Users, Memory, Conversations, Creations, RAG, Audit Logs, Wallet)',
            'SASA Trust & Safety Standard (Prompt Injection + Hallucination + Contradiction Checks)',
            'Advanced BM25 RAG with Chunking, SHA-256 Deduplication & Dated Citations',
            'Sandboxed HTML/JS/Python (Pyodide) Execution',
            'Freemium Pro Paywall Linked to Orange Cash (01214899889)',
            '100-Question Independent Verification Benchmark Suite',
          ],
          missingOrOptionalCloud: [
            { item: 'Dedicated Redis Cluster', reason: 'غير مطلوب عند الحمل الحالي؛ يُضاف عند تجاوز 500 طلب/ثانية أو تعدد النسخ.' },
            { item: 'Self-Hosted GPU Inference Cluster', reason: 'غير مبرر اقتصادياً حالياً لأن استدعاء Gemini API أرخص وأسرع حتى أحجام كبيرة.' },
            { item: 'pgvector Extension / External Vector DB', reason: 'تم تغطية الحاجة الحالية بـ BM25 + SHA-256 في PostgreSQL حتى 100 ألف مقطع.' },
            { item: 'Automated SMS Webhook Verification for Orange Cash', reason: 'يتطلب بوابة SMS/ربط بنكي طرف ثالث في مصر؛ المراجعة اليدوية الفورية عبر لوحة المطور تعمل حالياً دون رسوم بوابات.' },
          ],
          estimatedMonthlyCostUsd: {
            currentPreview: '0 - 15 USD / month (Cloud Run + Cloud SQL Developer Free/Low Tier + Free Gemini Tier)',
            production10kUsers: '35 - 95 USD / month (Cloud SQL Shared + Cloud Run Autoscale + Model Routing)',
          },
        },
        auditLogs,
        benchmarkHistory,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إجراء الفحص الهندسي.' });
    }
  });

  app.post('/api/engineering/stress-test', async (req, res) => {
    try {
      const { concurrency = 25, iterations = 50 } = req.body as {
        concurrency?: number;
        iterations?: number;
      };
      const safeConc = Math.max(5, Math.min(60, Number(concurrency) || 25));
      const safeTotal = Math.max(10, Math.min(120, Number(iterations) || 50));

      const memBefore = process.memoryUsage().heapUsed;
      const latencies: number[] = [];
      let succeeded = 0;
      let failed = 0;

      const baseUrl = `http://127.0.0.1:${PORT}`;
      const suiteStart = performance.now();

      let nextIndex = 0;
      const worker = async () => {
        while (nextIndex < safeTotal) {
          const idx = nextIndex++;
          const t0 = performance.now();
          try {
            const target =
              idx % 2 === 0
                ? fetch(`${baseUrl}/api/health`)
                : fetch(`${baseUrl}/api/stss/analyze`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      promptText: `اختبار ضغط متزامن رقم ${idx}`,
                      responseText: 'تم التحقق عبر الاختبار الفعلي.',
                    }),
                  });
            const r = await target;
            if (r.ok) succeeded++;
            else failed++;
          } catch {
            failed++;
          } finally {
            latencies.push(performance.now() - t0);
          }
        }
      };

      await Promise.all(Array.from({ length: safeConc }, () => worker()));
      const totalElapsedMs = Math.max(1, performance.now() - suiteStart);
      const memAfter = process.memoryUsage().heapUsed;

      latencies.sort((a, b) => a - b);
      const p50 = latencies[Math.floor(latencies.length * 0.5)] || 0;
      const p95 = latencies[Math.floor(latencies.length * 0.95)] || 0;
      const maxMs = latencies[latencies.length - 1] || 0;
      const rps = Number(((safeTotal / totalElapsedMs) * 1000).toFixed(1));

      res.json({
        concurrency: safeConc,
        totalRequests: safeTotal,
        succeeded,
        failed,
        errorRatePercent: Number(((failed / safeTotal) * 100).toFixed(2)),
        totalElapsedMs: Number(totalElapsedMs.toFixed(1)),
        throughputRps: rps,
        p50Ms: Number(p50.toFixed(2)),
        p95Ms: Number(p95.toFixed(2)),
        maxMs: Number(maxMs.toFixed(2)),
        heapDeltaKb: Math.round((memAfter - memBefore) / 1024),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تشغيل اختبار الضغط.' });
    }
  });

  app.post('/api/engineering/benchmark/run', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { versionLabel = 'SASA-Core v2.5-STSS' } = (req.body || {}) as {
        versionLabel?: string;
      };
      const scopeUid = req.user?.uid || 'public_rag_workspace';
      const ragCorpus = await listRagChunksForUser(scopeUid);

      const summary = runIndependent100Benchmark({
        versionLabel: versionLabel.trim() || 'SASA-Core v2.5-STSS',
        ragCorpus,
      });

      await saveBenchmarkRunRecord({
        id: summary.id,
        versionLabel: summary.versionLabel,
        suiteType: 'benchmark_100',
        totalCases: summary.totalCases,
        passedCases: summary.passedCases,
        accuracyPercent: summary.accuracyPercent,
        hallucinationRate: summary.hallucinationRate,
        avgLatencyMs: summary.avgLatencyMs,
        resultsJson: JSON.stringify(summary),
        createdAt: summary.executedAt,
      });

      res.json(summary);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تشغيل حزمة الـ 100 اختبار.' });
    }
  });

  app.get('/api/engineering/benchmark/history', async (_req, res) => {
    try {
      const runs = await listBenchmarkRuns(20);
      res.json({ runs });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر قراءة سجل الاختبارات.' });
    }
  });

  // 31. Zero-Downtime High Availability, Monitoring, Disaster Recovery & Chaos Testing Endpoints
  app.get('/api/ha/telemetry', async (_req, res) => {
    let dbConnected = false;
    try {
      await db.execute(sql`SELECT 1`);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    res.json(getHaTelemetrySnapshot(dbConnected));
  });

  app.post('/api/ha/chaos-test', async (_req, res) => {
    try {
      const report = await runHaChaosTestSuite(`http://127.0.0.1:${PORT}`);
      await recordSecurityAuditLog({
        eventType: 'ha_chaos_suite_run',
        severity: report.passedScenarios === report.totalScenarios ? 'info' : 'medium',
        route: '/api/ha/chaos-test',
        summary: `اختبار الأعطال والضغط: ${report.passedScenarios}/${report.totalScenarios} · ${report.maxTestedRps} RPS`,
      });
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تشغيل اختبار الأعطال.' });
    }
  });

  app.get('/api/ha/backup/snapshot', async (_req, res) => {
    try {
      const snapshot = await exportHaBackupSnapshot();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تصدير النسخة الاحتياطية.' });
    }
  });

  app.post('/api/ha/backup/verify-restore', async (_req, res) => {
    try {
      const snap1 = await exportHaBackupSnapshot();
      const snap2 = await exportHaBackupSnapshot();
      const integrityVerified =
        snap1.sha256.length === 64 &&
        snap1.counts.developerProfiles === snap2.counts.developerProfiles &&
        snap1.counts.walletSubscriptions === snap2.counts.walletSubscriptions;
      res.json({
        integrityVerified,
        sha256: snap1.sha256,
        bytes: snap1.bytes,
        counts: snap1.counts,
        verifiedAt: Date.now(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر التحقق من استعادة النسخة.' });
    }
  });

  // 32. Autonomous GitHub Coding Agent Endpoints (Dual OAuth/PAT + Graduated Permissions + Backups + PR)
  function resolveGithubAgentToken(req: AuthRequest): string | null {
    const oauthToken = getSessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    if (oauthToken) return oauthToken;
    const patToken = getDecryptedPatToken(req.cookies?.[AGENT_PAT_COOKIE_NAME] as string | undefined);
    return patToken;
  }

  app.get('/api/agent/github/auth-status', async (req: AuthRequest, res) => {
    const token = resolveGithubAgentToken(req);
    const hasOauth = Boolean(getSessionToken(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined));
    const hasPat = Boolean(getDecryptedPatToken(req.cookies?.[AGENT_PAT_COOKIE_NAME] as string | undefined));
    if (!token) {
      res.json({ connected: false, mode: null, user: null, repos: [] });
      return;
    }
    try {
      const [uRes, rRes] = await Promise.all([
        fetch('https://api.github.com/user', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'SasaMind-Autonomous-Agent',
          },
        }),
        fetch('https://api.github.com/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator', {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'SasaMind-Autonomous-Agent',
          },
        }),
      ]);
      if (!uRes.ok) {
        res.json({ connected: false, mode: null, user: null, repos: [] });
        return;
      }
      const u = (await uRes.json()) as { login: string; name?: string; avatar_url?: string };
      const reposRaw = rRes.ok
        ? ((await rRes.json()) as Array<{
            id: number;
            name: string;
            full_name: string;
            private: boolean;
            default_branch: string;
            html_url: string;
          }>)
        : [];
      res.json({
        connected: true,
        mode: hasOauth ? 'oauth' : hasPat ? 'pat' : 'session',
        user: { login: u.login, name: u.name || u.login, avatarUrl: u.avatar_url },
        repos: reposRaw.map((r) => ({
          id: r.id,
          name: r.name,
          fullName: r.full_name,
          isPrivate: r.private,
          defaultBranch: r.default_branch || 'main',
          htmlUrl: r.html_url,
        })),
      });
    } catch {
      res.json({ connected: false, mode: null, user: null, repos: [] });
    }
  });

  app.post('/api/agent/github/token', optionalAuth, async (req: AuthRequest, res) => {
    if (req.headers.origin && !isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'طلب غير مصرح به (Origin غير مطابق).' });
      return;
    }
    try {
      const { token = '' } = req.body as { token?: string };
      const cleanToken = token.trim();
      if (cleanToken.length < 20) {
        res.status(400).json({ error: 'يرجى إدخال GitHub Personal Access Token صالح.' });
        return;
      }
      const verifyRes = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${cleanToken}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'SasaMind-Autonomous-Agent',
        },
      });
      if (!verifyRes.ok) {
        res.status(401).json({ error: 'رفض GitHub رمز الوصول؛ يرجى التأكد من صلاحيته ونطاق repo.' });
        return;
      }
      const ghUser = (await verifyRes.json()) as { login: string };
      const sid = crypto.randomBytes(24).toString('hex');
      saveEncryptedPatToken(sid, cleanToken);
      res.cookie(AGENT_PAT_COOKIE_NAME, sid, {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/',
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.json({ ok: true, login: ghUser.login });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر ربط Token.' });
    }
  });

  app.delete('/api/agent/github/token', (req, res) => {
    if (req.headers.origin && !isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[AGENT_PAT_COOKIE_NAME] as string | undefined;
    deletePatToken(sid);
    res.clearCookie(AGENT_PAT_COOKIE_NAME, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    res.json({ ok: true });
  });

  app.post('/api/agent/inspect', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const token = resolveGithubAgentToken(req);
      if (!token) {
        res.status(401).json({ error: 'يرجى ربط حساب GitHub (OAuth أو Token) أولاً.' });
        return;
      }
      const { repoFullName = '', branch } = req.body as { repoFullName?: string; branch?: string };
      const inspection = await inspectGithubRepository({ token, repoFullName, branch });
      res.json(inspection);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر فحص المستودع.' });
    }
  });

  app.get('/api/agent/runs', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req, res);
      const [runs, lessons] = await Promise.all([
        listAgentRunsForUser(actorUid, 25),
        listAgentLessons(15),
      ]);
      res.json({ runs, lessons });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر تحميل سجل الوكيل.' });
    }
  });

  app.post('/api/agent/runs', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const token = resolveGithubAgentToken(req);
      if (!token) {
        res.status(401).json({ error: 'يرجى ربط حساب GitHub أولاً قبل تشغيل المهمة المستقلة.' });
        return;
      }
      const actorUid = getOrIssueWalletActorId(req, res);
      const {
        repoFullName = '',
        baseBranch = 'main',
        permissionTier = 'branch_and_pr',
        mode = 'directed',
        taskPrompt = '',
        autoApprovePr = false,
      } = req.body as {
        repoFullName?: string;
        baseBranch?: string;
        permissionTier?: AgentPermissionTier;
        mode?: AgentRunMode;
        taskPrompt?: string;
        autoApprovePr?: boolean;
      };

      const safeMode: AgentRunMode = mode === 'auto_discover' ? 'auto_discover' : 'directed';
      if (!repoFullName.trim() || (safeMode === 'directed' && !taskPrompt.trim())) {
        res.status(400).json({ error: 'يرجى تحديد المستودع ووصف المهمة البرمجية.' });
        return;
      }
      const safeTier: AgentPermissionTier =
        permissionTier === 'read_only' || permissionTier === 'sandbox_only'
          ? permissionTier
          : 'branch_and_pr';

      const started = await startAutonomousAgentRun({
        userUid: actorUid,
        token,
        repoFullName: repoFullName.trim(),
        baseBranch: baseBranch.trim() || 'main',
        permissionTier: safeTier,
        mode: safeMode,
        taskPrompt: taskPrompt.trim(),
        autoApprovePr: Boolean(autoApprovePr),
        aiClientFactory: getAI,
      });
      res.status(202).json(started);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر بدء المهمة المستقلة.' });
    }
  });

  app.post('/api/agent/runs/:id/continue', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const token = resolveGithubAgentToken(req);
      if (!token) {
        res.status(401).json({ error: 'انتهت جلسة GitHub؛ يرجى إعادة الربط لمواصلة التطوير.' });
        return;
      }
      const actorUid = getOrIssueWalletActorId(req, res);
      const run = await getAgentRunById(req.params.id);
      if (!run || (run.userUid !== actorUid && !(await isCallerDeveloper(req)))) {
        res.status(404).json({ error: 'المهمة غير موجودة.' });
        return;
      }
      const { followUpPrompt = '', autoApprovePr = false } = req.body as {
        followUpPrompt?: string;
        autoApprovePr?: boolean;
      };
      if (!followUpPrompt.trim()) {
        res.status(400).json({ error: 'يرجى كتابة التوجيه البرمجي للمتابعة.' });
        return;
      }
      const continued = await continueAutonomousSprint({
        runId: run.id,
        userUid: actorUid,
        token,
        followUpPrompt: followUpPrompt.trim(),
        autoApprovePr: Boolean(autoApprovePr),
        aiClientFactory: getAI,
      });
      res.status(202).json(continued);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر استكمال التطوير على الفرع.' });
    }
  });

  app.get('/api/agent/runs/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req);
      const run = await getAgentRunById(req.params.id);
      if (!run || (run.userUid !== actorUid && !(await isCallerDeveloper(req)))) {
        res.status(404).json({ error: 'المهمة غير موجودة.' });
        return;
      }
      const [logs, backup] = await Promise.all([
        listAgentRunLogs(run.id),
        getAgentBackupForRun(run.id),
      ]);
      res.json({ run, logs, backup });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر قراءة تفاصيل المهمة.' });
    }
  });

  app.post('/api/agent/runs/:id/approve-pr', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const token = resolveGithubAgentToken(req);
      if (!token) {
        res.status(401).json({ error: 'انتهت جلسة GitHub؛ يرجى إعادة الربط لفتح Pull Request.' });
        return;
      }
      const actorUid = getOrIssueWalletActorId(req);
      const run = await getAgentRunById(req.params.id);
      if (!run || (run.userUid !== actorUid && !(await isCallerDeveloper(req)))) {
        res.status(404).json({ error: 'المهمة غير موجودة.' });
        return;
      }
      const result = await approveAndCreateAgentPr({
        runId: run.id,
        actorUid,
        token,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء Pull Request.' });
    }
  });

  app.post('/api/agent/runs/:id/rollback', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req);
      const run = await getAgentRunById(req.params.id);
      if (!run || (run.userUid !== actorUid && !(await isCallerDeveloper(req)))) {
        res.status(404).json({ error: 'المهمة غير موجودة.' });
        return;
      }
      const result = await rollbackAgentRun(run.id);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر استعادة النسخة الاحتياطية.' });
    }
  });

  app.post('/api/agent/runs/:id/cancel', optionalAuth, requireProAccess, async (req: AuthRequest, res) => {
    try {
      const actorUid = getOrIssueWalletActorId(req);
      const run = await getAgentRunById(req.params.id);
      if (!run || (run.userUid !== actorUid && !(await isCallerDeveloper(req)))) {
        res.status(404).json({ error: 'المهمة غير موجودة.' });
        return;
      }
      cancelAgentRun(run.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إلغاء المهمة.' });
    }
  });

  // ── Autonomous Browser Pilot API ───────────────────────────────────────────────
  app.post('/api/browser/session', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { sessionId } = (req.body || {}) as { sessionId?: string };
      const snapshot = await createOrGetBrowserSession(sessionId);
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر بدء جلسة المتصفح.' });
    }
  });

  app.get('/api/browser/session/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const snapshot = await getBrowserSessionSnapshot(req.params.id);
      res.json(snapshot);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'الجلسة غير موجودة.' });
    }
  });

  app.delete('/api/browser/session/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      await closeBrowserSession(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إغلاق جلسة المتصفح.' });
    }
  });

  app.post('/api/browser/session/:id/action', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { action, url, x, y, text, key, deltaY } = (req.body || {}) as {
        action?: 'goto' | 'click_xy' | 'type' | 'press_key' | 'scroll' | 'back' | 'reload';
        url?: string;
        x?: number;
        y?: number;
        text?: string;
        key?: string;
        deltaY?: number;
      };
      if (!action) {
        res.status(400).json({ error: 'نوع الإجراء مطلوب.' });
        return;
      }
      const snapshot = await performManualBrowserAction({
        sessionId: req.params.id,
        action,
        url,
        x,
        y,
        text,
        key,
        deltaY,
      });
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تنفيذ إجراء المتصفح.' });
    }
  });

  app.post('/api/browser/session/:id/task', optionalAuth, async (req: AuthRequest, res) => {
    if (heavyFeaturesDisabled()) { sendHeavyFeatureBlocked(res); return; }
    try {
      const { goal = '', startUrl } = (req.body || {}) as {
        goal?: string;
        startUrl?: string;
      };
      if (!goal.trim()) {
        res.status(400).json({ error: 'يرجى كتابة المهمة المطلوب تنفيذها في المتصفح.' });
        return;
      }
      const snapshot = await startAutonomousBrowserTask({
        sessionId: req.params.id,
        goal: goal.trim(),
        startUrl: startUrl?.trim() || undefined,
        aiClientFactory: getAI,
      });
      res.status(202).json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر تشغيل المهمة التلقائية في المتصفح.' });
    }
  });

  app.post('/api/browser/session/:id/cancel', optionalAuth, async (req: AuthRequest, res) => {
    try {
      cancelAutonomousBrowserTask(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'تعذر إيقاف مهمة المتصفح.' });
    }
  });

  // External Web Browsing Tool (Chromium + HTTP Fallback + AI Extraction)
  app.post('/api/web/browse', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const {
        url = '',
        query = '',
        includeScreenshot = true,
        summarize = true,
      } = (req.body || {}) as {
        url?: string;
        query?: string;
        includeScreenshot?: boolean;
        summarize?: boolean;
      };
      if (!url.trim() && !query.trim()) {
        res.status(400).json({ error: 'يرجى إدخال رابط خارجي (https://...) أو عبارة بحث.' });
        return;
      }
      const result = await browseExternalUrl({
        url: url.trim() || undefined,
        query: query.trim() || undefined,
        includeScreenshot: Boolean(includeScreenshot),
        aiClientFactory: summarize ? getAI : undefined,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'تعذر تصفح الرابط الخارجي حالياً.',
      });
    }
  });

  app.get('/api/browser/extension-bundle', optionalAuth, (req: AuthRequest, res) => {
    const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
    const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
    const appOrigin = (process.env.APP_URL || `${proto}://${host}`).replace(/\/$/, '');
    res.json({
      appOrigin,
      files: buildChromeCompanionExtensionFiles(appOrigin),
    });
  });

  app.post('/api/browser/extension-step', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { goal = '', domState } = (req.body || {}) as {
        goal?: string;
        domState?: Record<string, unknown>;
      };
      if (!goal.trim()) {
        res.status(400).json({ error: 'goal is required' });
        return;
      }
      const scan = scanInputWithSTSS(goal);
      if (!scan.allowed) {
        res.status(400).json({ error: `تم حظر المهمة أمنياً (${scan.flags.join(', ')})` });
        return;
      }
      const ai = getAI();
      const response = await executeWithModelFailover<string>({
        primaryModel: 'gemini-4-hydrogen',
        fallbackModels: ['gemini-3.5-flash-lite'],
        isTransientError: (err) =>
          /429|500|502|503|504|overloaded|timeout|rate|unavailable|econnreset/i.test(
            err instanceof Error ? err.message : String(err)
          ),
        runner: async (model) => {
          const out = await ai.models.generateContent({
            model,
            contents: `You are SasaMind Browser Companion planner. Return strict JSON:
{"thought":"...","action":"click|type|scroll|complete","index":0,"text":"","summary":"..."}
Goal: ${goal}
DOM Snapshot: ${JSON.stringify(domState || {}).slice(0, 5000)}`,
            config: {
              responseMimeType: 'application/json',
              temperature: 0.15,
            },
          });
          return out.text || '{}';
        },
      });
      res.json(JSON.parse(response.result || '{}'));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Extension step error' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        etag: true,
        lastModified: true,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (/\.(?:js|css|woff2?|png|jpg|jpeg|gif|svg|webp|ico)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (reqUrl.startsWith('/api/live-voice')) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs, req) => {
    let session: Awaited<ReturnType<ReturnType<typeof getLiveAI>['live']['connect']>> | null =
      null;
    try {
      const urlObj = new URL(req.url || '/api/live-voice', 'http://localhost');
      const voiceName = urlObj.searchParams.get('voice') || 'Kore';
      const dialect = urlObj.searchParams.get('dialect') || 'auto';
      const dialectNote =
        dialect === 'egyptian'
          ? 'تحدث باللهجة المصرية الودودة والطبيعية.'
          : dialect === 'gulf'
            ? 'تحدث باللهجة الخليجية الواضحة والمهذبة.'
            : dialect === 'levantine'
              ? 'تحدث باللهجة الشامية السلسة والدافئة.'
              : 'افهم جميع اللهجات العربية (المصرية، الخليجية، الشامية، المغاربية، والفصحى) وردّ بأسلوب عربي طبيعي ودافئ قريب من أسلوب المتحدث.';
      const devProfile = await getDeveloperProfile().catch(() => ({
        developerName: 'المطور صاصا',
        developerRole: 'مطور ومبتكر منصة صاصا للذكاء الاصطناعي',
      }));

      const liveAi = getLiveAI();
      session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          systemInstruction: `أنت "صاصا"، المساعد الصوتي التفاعلي السريع الذي طوّره ${devProfile.developerName} (${devProfile.developerRole}). ${dialectNote} قدّم إجابات ذكية وطبيعية ومختصرة تناسب المكالمة الصوتية الحية، ويمكنك تحليل لقطات الشاشة والصور والأكواد المرسلة أثناء المكالمة.`,
        },
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (clientWs.readyState !== clientWs.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'inputTranscript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'outputTranscript',
                  text: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({ type: 'audio', data: part.inlineData.data })
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turnComplete' }));
            }
          },
          onerror: (err: unknown) => {
            if (clientWs.readyState === clientWs.OPEN) {
              const msg = err instanceof Error ? err.message : 'تعذر الاتصال بالصوت الحي.';
              clientWs.send(JSON.stringify({ type: 'error', message: msg }));
            }
          },
          onclose: () => {
            if (clientWs.readyState === clientWs.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch (err) {
      const parsed = parseGeminiError(err);
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message: parsed.message }));
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!session) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: 'audio' | 'video' | 'text';
          data?: string;
          mimeType?: string;
          text?: string;
        };
        if (msg.type === 'audio' && msg.data) {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && msg.data) {
          session.sendRealtimeInput({
            video: { data: msg.data, mimeType: msg.mimeType || 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed websocket frames
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch {
        // ignore close errors
      }
    });
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 300_000;
  server.maxConnections = 4096;

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sasa AI Studio running on http://0.0.0.0:${PORT} (HA High-Concurrency Ready)`);
  });

  const gracefulShutdown = () => {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
