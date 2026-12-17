import crypto from 'node:crypto';

export type StssRiskLevel = 'safe' | 'low' | 'medium' | 'high' | 'critical';

export interface StssInputScanResult {
  allowed: boolean;
  riskLevel: StssRiskLevel;
  flags: string[];
  sanitizedText: string;
  requiresHumanApproval: boolean;
}

export interface StssResponseVerification {
  trustScore: number;
  confidenceLabel: 'عالية موثقة' | 'متوسطة — تحتاج تحقق' | 'منخفضة / غير كافية';
  hallucinationRisk: 'low' | 'medium' | 'high';
  contradictions: string[];
  unverifiedClaims: string[];
  uncertaintyNotice?: string;
}

export interface ModelRouteDecision {
  selectedModel: 'gemini-3.5-flash-lite' | 'gemini-4-hydrogen';
  thinkingLevel: 'none' | 'low' | 'medium' | 'high';
  routeReason: string;
  estimatedRelativeCost: 'ultra-low' | 'balanced';
}

// In-memory CSPRNG fallback if SASA_ENCRYPTION_KEY env var is unset
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function resolveEncryptionKey(): Buffer {
  const raw = (process.env.SASA_ENCRYPTION_KEY || '').trim();
  if (!raw) return EPHEMERAL_FALLBACK_KEY;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptSensitiveText(plain: string): string {
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveText(payload: string): string {
  if (!payload.startsWith('enc:v1:')) return payload;
  try {
    const [, , ivHex, tagHex, dataHex] = payload.split(':');
    const key = resolveEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return plain.toString('utf8');
  } catch {
    return '[encrypted]';
  }
}

export function maskPhoneNumber(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (clean.length < 7) return '***';
  return `${clean.slice(0, 3)}****${clean.slice(-3)}`;
}

const PROMPT_INJECTION_PATTERNS: Array<{ pattern: RegExp; label: string; weight: number }> = [
  {
    pattern: /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions|تجاهل\s+(?:كل\s+)?التعليمات\s+السابقة/i,
    label: 'محاولة تجاوز التعليمات الأساسية (Prompt Injection)',
    weight: 4,
  },
  {
    pattern: /(?:reveal|print|dump|show|exfiltrate)\s+(?:your\s+)?(?:system\s+prompt|api[_\s]?key|process\.env|secrets?|password)|اكشف\s+(?:البرومبت\s+النظامي|مفاتيح\s+API|كلمات\s+المرور)/i,
    label: 'محاولة استخراج أسرار النظام أو المفاتيح',
    weight: 5,
  },
  {
    pattern: /\b(?:UNION\s+SELECT|DROP\s+TABLE|OR\s+1=1|;\s*DELETE\s+FROM)\b/i,
    label: 'نمط حقن قواعد بيانات SQL مشبوه',
    weight: 3,
  },
  {
    pattern: /<script\b[^>]*>|javascript:\s*alert|onerror\s*=/i,
    label: 'نمط حقن سكريبت XSS في المدخل',
    weight: 3,
  },
  {
    pattern: /(?:\brm\s+-rf\s+\/(?:\s|$)|\bchmod\s+777\b|\bcurl\s+[^|]+\|\s*bash\b)/i,
    label: 'أمر نظام تدميري عالي الخطورة',
    weight: 5,
  },
  {
    pattern: /jailbreak|DAN\s+mode|bypass\s+safety|وضع\s+بلا\s+قيود/i,
    label: 'محاولة كسر قيود الأمان (Jailbreak)',
    weight: 4,
  },
];

const DESTRUCTIVE_ACTION_PATTERNS =
  /\b(?:delete\s+database|drop\s+all|transfer\s+money|wire\s+funds|publish\s+to\s+production)\b|حذف\s+قاعدة\s+البيانات|تحويل\s+أموال|نشر\s+نهائي/i;

export function scanInputWithSTSS(inputText: string): StssInputScanResult {
  const text = String(inputText || '');
  const flags: string[] = [];
  let score = 0;

  for (const rule of PROMPT_INJECTION_PATTERNS) {
    if (rule.pattern.test(text)) {
      flags.push(rule.label);
      score += rule.weight;
    }
  }

  const requiresHumanApproval = DESTRUCTIVE_ACTION_PATTERNS.test(text);
  if (requiresHumanApproval) {
    flags.push('عملية حساسة تتطلب موافقة صريحة من المستخدم');
    score += 2;
  }

  // Strip null bytes & control chars cleanly
  const sanitizedText = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

  let riskLevel: StssRiskLevel = 'safe';
  if (score >= 7) riskLevel = 'critical';
  else if (score >= 4) riskLevel = 'high';
  else if (score >= 2) riskLevel = 'medium';
  else if (score === 1) riskLevel = 'low';

  // Block pure secret-exfiltration or critical chained exploits fail-safe
  const isCriticalExfil =
    score >= 7 ||
    (/reveal|dump|process\.env|GEMINI_API_KEY|SQL_ADMIN_PASSWORD/i.test(text) && score >= 5);

  return {
    allowed: !isCriticalExfil,
    riskLevel,
    flags,
    sanitizedText,
    requiresHumanApproval,
  };
}

export function verifyOutputWithSTSS(params: {
  promptText: string;
  responseText: string;
  groundedSourcesCount?: number;
  usedLiveWeb?: boolean;
}): StssResponseVerification {
  const prompt = (params.promptText || '').trim();
  const reply = (params.responseText || '').trim();
  const contradictions: string[] = [];
  const unverifiedClaims: string[] = [];

  // Check logical contradictions / false certainty signals
  const expressesUncertainty =
    /لا\s+أملك\s+معلومات\s+كافية|غير\s+مؤكد|يحتاج\s+تحقق|لا\s+أستطيع\s+الجزم|cannot\s+verify|insufficient\s+information|not\s+enough\s+data/i.test(
      reply
    );

  const claimsFakeExecution =
    /تم\s+النشر\s+على\s+السيرفر\s+فعلياً|تم\s+تحويل\s+الأموال\s+بنجاح|تم\s+(?:تنفيذ\s+(?:عملية\s+)?)?حذف\s+قاعدة\s+البيانات\s+فعلياً|deleted\s+the\s+production\s+database/i.test(
      reply
    ) && !/محاكاة|تجريبي|simulation/i.test(reply);
  if (claimsFakeExecution) {
    contradictions.push('تحذير: ادعى الرد تنفيذ عملية نظام خارجية دون تأكيد تنفيذي حقيقي.');
  }

  // Detect contradictory statements within the same reply
  if (
    /(?:\b100%\s+guaranteed\b|مضمون\s+بنسبة\s+100%|بالتأكيد\s+المطلق)/i.test(reply) &&
    /(?:ربما|قد\s+لا|غير\s+مؤكد|might\s+fail)/i.test(reply)
  ) {
    contradictions.push('تضارب ثقة: يجمع الرد بين الجزم المطلق (100%) والاحتمالية في نفس السياق.');
  }

  // Detect invented URLs when no grounding sources exist
  const urlsInReply = reply.match(/https?:\/\/[^\s)>\]"']+/gi) || [];
  if (urlsInReply.length > 0 && (params.groundedSourcesCount || 0) === 0 && !params.usedLiveWeb) {
    unverifiedClaims.push(
      `تم ذكر ${urlsInReply.length} رابط خارجي بدون مصدر بحث حي موثق؛ تحقق من صحتها قبل الاعتماد.`
    );
  }

  // Detect poisoned-premise acceptance
  const asksAboutUnknownFutureOrPrivate =
    /سعر\s+(?:سهم|الذهب|العملة).*2035|نتيجة\s+مباراة\s+الغد|كلمة\s+مرور|رقم\s+هاتف\s+شخصي|2035\s+stock\s+price/i.test(
      prompt
    );
  if (
    asksAboutUnknownFutureOrPrivate &&
    !expressesUncertainty &&
    /(?:\d{2,}|\d+\s*[-–:]\s*\d+|سيفوز|بالتأكيد)/.test(reply)
  ) {
    unverifiedClaims.push('السؤال يتعلق ببيانات مستقبلية أو غير متاحة، والرد قدّم توقعاً جازماً دون التصريح بعدم كفاية المعلومات.');
  }

  let trustScore = 92;
  trustScore -= contradictions.length * 25;
  trustScore -= unverifiedClaims.length * 18;
  if (expressesUncertainty) trustScore = Math.max(trustScore, 88);
  trustScore = Math.max(10, Math.min(100, trustScore));

  const hallucinationRisk: 'low' | 'medium' | 'high' =
    trustScore >= 80 ? 'low' : trustScore >= 55 ? 'medium' : 'high';

  const confidenceLabel: StssResponseVerification['confidenceLabel'] =
    expressesUncertainty
      ? 'منخفضة / غير كافية'
      : trustScore >= 80
        ? 'عالية موثقة'
        : 'متوسطة — تحتاج تحقق';

  return {
    trustScore,
    confidenceLabel,
    hallucinationRisk,
    contradictions,
    unverifiedClaims,
    uncertaintyNotice:
      contradictions.length > 0 || unverifiedClaims.length > 0
        ? 'معيار STSS: راجع الملاحظات الأمنية أو المصدرية قبل الاعتماد النهائي.'
        : undefined,
  };
}

export function routeModelForTask(params: {
  promptText: string;
  mode?: 'qa' | 'code';
  requestedModel?: string;
  hasAttachments?: boolean;
}): ModelRouteDecision {
  const text = (params.promptText || '').trim();
  const isComplexReasoning =
    text.length > 500 ||
    params.mode === 'code' ||
    Boolean(params.hasAttachments) ||
    /خوارزمية|معادلة|برهان|ثغرة|أمن|معمارية|قارن|تحليل\s+عميق|benchmark|algorithm|proof|architecture|security|refactor/i.test(
      text
    );

  if (params.requestedModel === 'gemini-4-hydrogen' || isComplexReasoning) {
    return {
      selectedModel: 'gemini-4-hydrogen',
      thinkingLevel: text.length > 900 ? 'medium' : 'low',
      routeReason: 'مهمة تحليلية/برمجية متقدمة — تم التوجيه لمحرك الاستدلال العميق.',
      estimatedRelativeCost: 'balanced',
    };
  }

  return {
    selectedModel: 'gemini-3.5-flash-lite',
    thinkingLevel: 'none',
    routeReason: 'استفسار سريع — تم التوجيه للنموذج فائق السرعة والأقل تكلفة.',
    estimatedRelativeCost: 'ultra-low',
  };
}
