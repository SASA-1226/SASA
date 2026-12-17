import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import type { GoogleGenAI } from '@google/genai';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { executeWithModelFailover } from './haEngine.ts';
import { scanInputWithSTSS } from './stssEngine.ts';

export interface BrowserInteractiveElement {
  index: number;
  tag: string;
  role: string;
  text: string;
  placeholder: string;
  type: string;
  href: string;
  selector: string;
}

export interface BrowserActionLog {
  id: string;
  step: number;
  action: string;
  detail: string;
  status: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
}

export interface BrowserSessionSnapshot {
  sessionId: string;
  currentUrl: string;
  pageTitle: string;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  currentStep: number;
  maxSteps: number;
  goal: string;
  screenshotBase64: string;
  elementsCount: number;
  elements: BrowserInteractiveElement[];
  consoleErrors: string[];
  finalReport: string;
  extractedResult: string;
  bugsFound: string[];
  logs: BrowserActionLog[];
  updatedAt: number;
}

interface InternalBrowserSession {
  sessionId: string;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  status: 'idle' | 'running' | 'completed' | 'failed' | 'cancelled';
  currentStep: number;
  maxSteps: number;
  goal: string;
  screenshotBase64: string;
  elements: BrowserInteractiveElement[];
  consoleErrors: string[];
  finalReport: string;
  extractedResult: string;
  bugsFound: string[];
  logs: BrowserActionLog[];
  cancelRequested: boolean;
  lastActivityAt: number;
}

const globalBrowserStore = globalThis as typeof globalThis & {
  __sasaBrowserSessions?: Map<string, InternalBrowserSession>;
  __sasaBrowserSweeper?: ReturnType<typeof setInterval>;
};

const sessions = (globalBrowserStore.__sasaBrowserSessions ??= new Map());

if (!globalBrowserStore.__sasaBrowserSweeper) {
  globalBrowserStore.__sasaBrowserSweeper = setInterval(() => {
    const now = Date.now();
    for (const [id, sess] of sessions.entries()) {
      if (sess.status !== 'running' && now - sess.lastActivityAt > 15 * 60_000) {
        void closeBrowserSession(id);
      }
    }
  }, 60_000);
  globalBrowserStore.__sasaBrowserSweeper.unref?.();
}

async function resolveChromiumExecutablePath(): Promise<string | undefined> {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  }
  const candidates = [
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const p of candidates) {
    const exists = await fs
      .access(p)
      .then(() => true)
      .catch(() => false);
    if (exists) return p;
  }
  // Dynamic scan inside /ms-playwright
  try {
    const entries = await fs.readdir('/ms-playwright');
    for (const entry of entries) {
      if (entry.startsWith('chromium')) {
        const sub = path.join('/ms-playwright', entry);
        const files = await fs.readdir(sub).catch(() => []);
        for (const f of files) {
          const bin1 = path.join(sub, f, 'chrome-headless-shell');
          const bin2 = path.join(sub, f, 'chrome');
          if (await fs.access(bin1).then(() => true).catch(() => false)) return bin1;
          if (await fs.access(bin2).then(() => true).catch(() => false)) return bin2;
        }
      }
    }
  } catch {
    // fallback to default Playwright path
  }
  return undefined;
}

function isPrivateOrBlockedHost(hostname: string, portStr: string): boolean {
  const host = hostname.trim().toLowerCase();
  // Allow controlling the running SasaMind app itself on port 3000
  if ((host === '127.0.0.1' || host === 'localhost') && (!portStr || portStr === '3000')) {
    return false;
  }
  if (
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.internal') ||
    host.endsWith('.local')
  ) {
    return true;
  }
  if (net.isIP(host)) {
    if (
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    ) {
      return true;
    }
    if (host.startsWith('172.')) {
      const second = Number(host.split('.')[1]);
      if (second >= 16 && second <= 31) return true;
    }
  }
  return false;
}

export function validateBrowserTargetUrl(rawUrl: string): URL {
  let candidate = rawUrl.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  const parsed = new URL(candidate);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('يُسمح فقط بروابط HTTP أو HTTPS.');
  }
  if (isPrivateOrBlockedHost(parsed.hostname, parsed.port)) {
    throw new Error('الوصول إلى عناوين الشبكة الداخلية أو بيانات الميتا السحابية محظور أمنياً.');
  }
  return parsed;
}

function pushLog(
  sess: InternalBrowserSession,
  step: number,
  action: string,
  detail: string,
  status: BrowserActionLog['status'] = 'info'
) {
  sess.logs.push({
    id: crypto.randomUUID(),
    step,
    action,
    detail,
    status,
    timestamp: Date.now(),
  });
  if (sess.logs.length > 150) {
    sess.logs.splice(0, sess.logs.length - 150);
  }
}

async function capturePageState(sess: InternalBrowserSession): Promise<void> {
  sess.lastActivityAt = Date.now();
  try {
    const shotBuf = await sess.page.screenshot({ type: 'jpeg', quality: 65 });
    sess.screenshotBase64 = shotBuf.toString('base64');
  } catch {
    // ignore transient screenshot error during navigation
  }

  try {
    const rawElements = await sess.page.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll('a, button, input, textarea, select, [role="button"]')
      );
      const out: Array<{
        index: number;
        tag: string;
        role: string;
        text: string;
        placeholder: string;
        type: string;
        href: string;
        selector: string;
      }> = [];

      let idx = 0;
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;

        el.setAttribute('data-sasa-idx', String(idx));
        const htmlEl = el as HTMLElement & {
          placeholder?: string;
          type?: string;
          href?: string;
        };
        out.push({
          index: idx,
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role') || '',
          text: (htmlEl.innerText || htmlEl.textContent || el.getAttribute('aria-label') || '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 80),
          placeholder: (htmlEl.placeholder || '').slice(0, 60),
          type: htmlEl.type || '',
          href: (htmlEl.href || '').slice(0, 120),
          selector: `[data-sasa-idx="${idx}"]`,
        });
        idx += 1;
        if (out.length >= 45) break;
      }
      return out;
    });
    sess.elements = rawElements;
  } catch {
    sess.elements = [];
  }
}

export async function createOrGetBrowserSession(existingSessionId?: string): Promise<BrowserSessionSnapshot> {
  if (existingSessionId && sessions.has(existingSessionId)) {
    const existing = sessions.get(existingSessionId)!;
    await capturePageState(existing);
    return toSnapshot(existing);
  }

  const executablePath = await resolveChromiumExecutablePath();
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    userAgent:
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 SasaMindPilot/1.0',
  });
  const page = await context.newPage();

  const sessionId = crypto.randomUUID();
  const sess: InternalBrowserSession = {
    sessionId,
    browser,
    context,
    page,
    status: 'idle',
    currentStep: 0,
    maxSteps: 14,
    goal: '',
    screenshotBase64: '',
    elements: [],
    consoleErrors: [],
    finalReport: '',
    extractedResult: '',
    bugsFound: [],
    logs: [],
    cancelRequested: false,
    lastActivityAt: Date.now(),
  };

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      sess.consoleErrors.push(`[console.error] ${msg.text().slice(0, 220)}`);
      if (sess.consoleErrors.length > 30) sess.consoleErrors.shift();
    }
  });
  page.on('pageerror', (err) => {
    sess.consoleErrors.push(`[pageerror] ${err.message.slice(0, 220)}`);
    if (sess.consoleErrors.length > 30) sess.consoleErrors.shift();
  });

  // Load initial welcome page on local app or neutral status page
  await page.setContent(`<!DOCTYPE html>
  <html lang="ar" dir="rtl">
    <body style="margin:0;font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;">
      <div style="text-align:center;max-width:560px;padding:32px;border:1px solid #334155;border-radius:16px;background:#1e293b;">
        <h1 style="margin:0 0 12px;font-size:24px;color:#38bdf8;">متصفح SasaMind المستقل جاهز</h1>
        <p style="margin:0;color:#cbd5e1;font-size:15px;line-height:1.7;">أدخل أي رابط ويب أو اكتب مهمة لتنفيذها بالكامل تلقائياً عبر متصفح Chromium الحقيقي.</p>
      </div>
    </body>
  </html>`);

  await capturePageState(sess);
  pushLog(sess, 0, 'session_ready', 'تم تشغيل متصفح Chromium الحقيقي وتجهيز بيئة التحكم الآلي.', 'success');
  sessions.set(sessionId, sess);
  return toSnapshot(sess);
}

function toSnapshot(sess: InternalBrowserSession): BrowserSessionSnapshot {
  return {
    sessionId: sess.sessionId,
    currentUrl: sess.page.url(),
    pageTitle: '',
    status: sess.status,
    currentStep: sess.currentStep,
    maxSteps: sess.maxSteps,
    goal: sess.goal,
    screenshotBase64: sess.screenshotBase64,
    elementsCount: sess.elements.length,
    elements: sess.elements,
    consoleErrors: [...sess.consoleErrors],
    finalReport: sess.finalReport,
    extractedResult: sess.extractedResult,
    bugsFound: [...sess.bugsFound],
    logs: [...sess.logs],
    updatedAt: sess.lastActivityAt,
  };
}

export async function getBrowserSessionSnapshot(sessionId: string): Promise<BrowserSessionSnapshot> {
  const sess = sessions.get(sessionId);
  if (!sess) throw new Error('جلسة المتصفح غير موجودة أو انتهت.');
  const snap = toSnapshot(sess);
  snap.pageTitle = await sess.page.title().catch(() => '');
  return snap;
}

export async function closeBrowserSession(sessionId: string): Promise<void> {
  const sess = sessions.get(sessionId);
  if (!sess) return;
  sess.cancelRequested = true;
  sessions.delete(sessionId);
  await sess.context.close().catch(() => undefined);
  await sess.browser.close().catch(() => undefined);
}

export async function performManualBrowserAction(params: {
  sessionId: string;
  action: 'goto' | 'click_xy' | 'type' | 'press_key' | 'scroll' | 'back' | 'reload';
  url?: string;
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  deltaY?: number;
}): Promise<BrowserSessionSnapshot> {
  const sess = sessions.get(params.sessionId);
  if (!sess) throw new Error('جلسة المتصفح غير موجودة.');

  if (params.action === 'goto' && params.url) {
    const safeUrl = validateBrowserTargetUrl(params.url);
    await sess.page.goto(safeUrl.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
    pushLog(sess, sess.currentStep, 'manual_goto', `انتقل يدوياً إلى ${safeUrl.toString()}`, 'info');
  } else if (params.action === 'click_xy' && typeof params.x === 'number' && typeof params.y === 'number') {
    await sess.page.mouse.click(params.x, params.y);
    await sess.page.waitForTimeout(450);
    pushLog(sess, sess.currentStep, 'manual_click', `نقرة عند (${Math.round(params.x)}, ${Math.round(params.y)})`, 'info');
  } else if (params.action === 'type' && typeof params.text === 'string') {
    await sess.page.keyboard.type(params.text, { delay: 18 });
    pushLog(sess, sess.currentStep, 'manual_type', `إدخال نص (${params.text.length} حرف)`, 'info');
  } else if (params.action === 'press_key' && params.key) {
    await sess.page.keyboard.press(params.key);
    await sess.page.waitForTimeout(350);
    pushLog(sess, sess.currentStep, 'manual_key', `ضغط مفتاح ${params.key}`, 'info');
  } else if (params.action === 'scroll') {
    await sess.page.mouse.wheel(0, params.deltaY ?? 450);
    await sess.page.waitForTimeout(300);
  } else if (params.action === 'back') {
    await sess.page.goBack({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  } else if (params.action === 'reload') {
    await sess.page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  }

  await capturePageState(sess);
  const snap = toSnapshot(sess);
  snap.pageTitle = await sess.page.title().catch(() => '');
  return snap;
}

export function cancelAutonomousBrowserTask(sessionId: string): void {
  const sess = sessions.get(sessionId);
  if (sess) {
    sess.cancelRequested = true;
  }
}

interface BrowserAgentStepDecision {
  thought?: string;
  action: 'goto' | 'click' | 'type' | 'select' | 'press_key' | 'scroll' | 'wait' | 'complete';
  url?: string;
  index?: number;
  selector?: string;
  text?: string;
  pressEnter?: boolean;
  value?: string;
  key?: string;
  direction?: 'down' | 'up';
  ms?: number;
  finalReport?: string;
  extractedResult?: string;
  bugsFound?: string[];
}

export async function startAutonomousBrowserTask(params: {
  sessionId: string;
  goal: string;
  startUrl?: string;
  aiClientFactory: () => GoogleGenAI;
}): Promise<BrowserSessionSnapshot> {
  const sess = sessions.get(params.sessionId);
  if (!sess) throw new Error('جلسة المتصفح غير موجودة.');
  if (sess.status === 'running') {
    throw new Error('توجد مهمة متصفح قيد التنفيذ حالياً في هذه الجلسة.');
  }

  const scan = scanInputWithSTSS(params.goal);
  if (!scan.allowed) {
    throw new Error(`تم رفض المهمة بواسطة معيار الأمان STSS: ${scan.flags.join(' | ')}`);
  }

  if (params.startUrl?.trim()) {
    validateBrowserTargetUrl(params.startUrl);
  }

  sess.status = 'running';
  sess.currentStep = 0;
  sess.goal = params.goal.trim();
  sess.finalReport = '';
  sess.extractedResult = '';
  sess.bugsFound = [];
  sess.cancelRequested = false;
  sess.consoleErrors = [];
  pushLog(sess, 0, 'task_started', `بدء التنفيذ المستقل في المتصفح: ${sess.goal}`, 'info');

  setImmediate(() => {
    void runAutonomousBrowserLoop(sess, params.startUrl?.trim(), params.aiClientFactory);
  });

  return toSnapshot(sess);
}

async function runAutonomousBrowserLoop(
  sess: InternalBrowserSession,
  startUrl: string | undefined,
  aiClientFactory: () => GoogleGenAI
): Promise<void> {
  const ai = aiClientFactory();
  const history: string[] = [];

  try {
    if (startUrl) {
      const safe = validateBrowserTargetUrl(startUrl);
      await sess.page.goto(safe.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
      await sess.page.waitForTimeout(700);
      await capturePageState(sess);
      pushLog(sess, 1, 'goto', `فتح الرابط المبدئي: ${safe.toString()}`, 'success');
      history.push(`Step 0: navigated to ${safe.toString()}`);
    }

    for (let step = 1; step <= sess.maxSteps; step++) {
      if (sess.cancelRequested) {
        sess.status = 'cancelled';
        pushLog(sess, step, 'cancelled', 'تم إيقاف مهمة المتصفح بناءً على طلب المستخدم.', 'warn');
        return;
      }

      sess.currentStep = step;
      await capturePageState(sess);

      const pageTitle = await sess.page.title().catch(() => '');
      const visibleText = await sess.page
        .evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 2600))
        .catch(() => '');

      const elementsSummary = sess.elements
        .map(
          (el) =>
            `[${el.index}] <${el.tag}${el.type ? ` type=${el.type}` : ''}${el.role ? ` role=${el.role}` : ''}> text="${el.text}" placeholder="${el.placeholder}" href="${el.href}"`
        )
        .join('\n');

      const promptText = `أنت وكيل متصفح ذكي ومستقل (SasaMind Autonomous Browser Pilot) تتحكم الآن في متصفح Chromium حقيقي لتنفيذ مهمة المستخدم بالكامل من الألف إلى الياء.

هدف المستخدم:
"${sess.goal}"

الحالة الحالية للصفحة:
- URL: ${sess.page.url()}
- العنوان: ${pageTitle}
- أخطاء Console/JS المرصودة (${sess.consoleErrors.length}): ${sess.consoleErrors.slice(-5).join(' | ') || 'لا يوجد'}

النص الظاهر في الصفحة:
${visibleText || '(صفحة فارغة)'}

العناصر التفاعلية المتاحة (استخدم index للنقر أو الكتابة):
${elementsSummary || 'لا توجد عناصر تفاعلية ظاهرة'}

سجل الخطوات المنفذة:
${history.slice(-8).join('\n') || 'بداية التنفيذ'}

الأدوات المتاحة (أرجع كائن JSON واحد فقط):
1. {"thought":"...", "action":"goto", "url":"https://..."}
2. {"thought":"...", "action":"click", "index":0}
3. {"thought":"...", "action":"type", "index":1, "text":"...", "pressEnter":true}
4. {"thought":"...", "action":"select", "index":2, "value":"..."}
5. {"thought":"...", "action":"press_key", "key":"Enter"}
6. {"thought":"...", "action":"scroll", "direction":"down"}
7. {"thought":"...", "action":"wait", "ms":1500}
8. {"thought":"...", "action":"complete", "finalReport":"تقرير شامل بالعربية عما تم تنفيذه والتحقق منه", "extractedResult":"البيانات المستخرجة أو النتيجة", "bugsFound":["أي أخطاء تم رصدها في الصفحة أو الكونسول"]}

الدورة ${step} من ${sess.maxSteps}. ${
        step >= sess.maxSteps - 1
          ? 'اقتربت من الحد الأقصى؛ أنجز التحقق أو اختتم بـ complete.'
          : ''
      }
أخرج JSON صالح فقط:`;

      const aiResp = await executeWithModelFailover({
        primaryModel: 'gemini-4-hydrogen',
        fallbackModels: ['gemini-3.5-flash-lite'],
        isTransientError: (e) => /429|503|504|timeout|overloaded/i.test(String(e)),
        runner: async (model) => {
          const contentsPayload = sess.screenshotBase64
            ? [
                {
                  inlineData: {
                    mimeType: 'image/jpeg',
                    data: sess.screenshotBase64,
                  },
                },
                { text: promptText },
              ]
            : promptText;
          const r = await ai.models.generateContent({
            model,
            contents: contentsPayload,
            config: { responseMimeType: 'application/json' },
          });
          return r.text || '{"action":"complete","finalReport":"انتهى التنفيذ."}';
        },
      });

      let decision: BrowserAgentStepDecision;
      try {
        decision = JSON.parse(aiResp.result) as BrowserAgentStepDecision;
      } catch {
        history.push(`Step ${step}: model returned invalid JSON.`);
        continue;
      }

      if (decision.action === 'goto' && decision.url) {
        const safe = validateBrowserTargetUrl(decision.url);
        await sess.page.goto(safe.toString(), { waitUntil: 'domcontentloaded', timeout: 20_000 });
        await sess.page.waitForTimeout(700);
        pushLog(sess, step, 'goto', `${safe.toString()} — ${decision.thought || ''}`, 'info');
        history.push(`Step ${step}: goto ${safe.toString()}`);
      } else if (decision.action === 'click') {
        const sel =
          typeof decision.index === 'number'
            ? `[data-sasa-idx="${decision.index}"]`
            : decision.selector || '';
        if (!sel) {
          history.push(`Step ${step}: click missing target`);
          continue;
        }
        await sess.page.locator(sel).first().click({ timeout: 7000 });
        await sess.page.waitForTimeout(700);
        const label =
          sess.elements.find((e) => e.index === decision.index)?.text || sel;
        pushLog(sess, step, 'click', `نقر على "${label}" — ${decision.thought || ''}`, 'success');
        history.push(`Step ${step}: clicked "${label}"`);
      } else if (decision.action === 'type') {
        const sel =
          typeof decision.index === 'number'
            ? `[data-sasa-idx="${decision.index}"]`
            : decision.selector || '';
        const textVal = String(decision.text ?? '');
        if (!sel) {
          history.push(`Step ${step}: type missing target`);
          continue;
        }
        const loc = sess.page.locator(sel).first();
        await loc.fill(textVal, { timeout: 7000 });
        if (decision.pressEnter) {
          await loc.press('Enter');
        }
        await sess.page.waitForTimeout(600);
        pushLog(sess, step, 'type', `كتب "${textVal.slice(0, 60)}" في ${sel}`, 'success');
        history.push(`Step ${step}: typed "${textVal.slice(0, 40)}" into ${sel}`);
      } else if (decision.action === 'select') {
        const sel =
          typeof decision.index === 'number'
            ? `[data-sasa-idx="${decision.index}"]`
            : decision.selector || '';
        if (sel && decision.value !== undefined) {
          await sess.page.locator(sel).first().selectOption(String(decision.value), { timeout: 7000 });
          await sess.page.waitForTimeout(500);
          pushLog(sess, step, 'select', `اختار "${decision.value}" في ${sel}`, 'info');
          history.push(`Step ${step}: selected ${decision.value}`);
        }
      } else if (decision.action === 'press_key' && decision.key) {
        await sess.page.keyboard.press(decision.key);
        await sess.page.waitForTimeout(450);
        pushLog(sess, step, 'press_key', `ضغط مفتاح ${decision.key}`, 'info');
        history.push(`Step ${step}: pressed ${decision.key}`);
      } else if (decision.action === 'scroll') {
        const delta = decision.direction === 'up' ? -550 : 550;
        await sess.page.mouse.wheel(0, delta);
        await sess.page.waitForTimeout(400);
        pushLog(sess, step, 'scroll', `تمرير ${decision.direction === 'up' ? 'لأعلى' : 'لأسفل'}`, 'info');
        history.push(`Step ${step}: scrolled ${decision.direction || 'down'}`);
      } else if (decision.action === 'wait') {
        const waitMs = Math.min(3000, Math.max(300, Number(decision.ms) || 1000));
        await sess.page.waitForTimeout(waitMs);
        pushLog(sess, step, 'wait', `انتظر ${waitMs}ms لاستقرار الصفحة`, 'info');
        history.push(`Step ${step}: waited ${waitMs}ms`);
      } else if (decision.action === 'complete') {
        sess.finalReport = decision.finalReport || decision.thought || 'تم إنجاز مهمة المتصفح بالكامل.';
        sess.extractedResult = decision.extractedResult || '';
        sess.bugsFound = Array.isArray(decision.bugsFound)
          ? decision.bugsFound.filter(Boolean)
          : [];
        for (const err of sess.consoleErrors) {
          if (!sess.bugsFound.includes(err)) sess.bugsFound.push(err);
        }
        await capturePageState(sess);
        sess.status = 'completed';
        pushLog(sess, step, 'complete', sess.finalReport, 'success');
        return;
      }
    }

    await capturePageState(sess);
    sess.status = 'completed';
    sess.finalReport =
      sess.finalReport || `اكتمل تنفيذ ${sess.maxSteps} خطوة في المتصفح على الرابط ${sess.page.url()}.`;
    pushLog(sess, sess.maxSteps, 'complete', sess.finalReport, 'success');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ مهمة المتصفح.';
    sess.status = 'failed';
    sess.finalReport = msg;
    pushLog(sess, sess.currentStep, 'error', msg, 'error');
  }
}

export function buildChromeCompanionExtensionFiles(appOrigin: string): Record<string, string> {
  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'SasaMind Browser Pilot Companion',
      version: '1.0.0',
      description: 'يمنح SasaMind AI صلاحية التصفح والتفاعل التلقائي داخل تبويبات متصفحك.',
      permissions: ['activeTab', 'scripting', 'storage', 'tabs'],
      host_permissions: ['<all_urls>'],
      action: {
        default_popup: 'popup.html',
        default_title: 'SasaMind Browser Pilot',
      },
    },
    null,
    2
  );

  const popupHtml = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head><meta charset="UTF-8"><style>body{width:320px;font-family:system-ui,sans-serif;background:#0e1117;color:#f8fafc;padding:14px;margin:0}button{width:100%;padding:9px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-weight:bold;cursor:pointer;margin-top:8px}textarea{width:100%;box-sizing:border-box;border-radius:8px;border:1px solid #334155;background:#131720;color:#fff;padding:8px;margin-top:8px}</style></head>
<body>
  <h3 style="margin:0 0 6px;font-size:14px;">SasaMind Browser Pilot</h3>
  <p style="margin:0;font-size:11px;color:#94a3b8;">المصدر المتصل: ${appOrigin}</p>
  <textarea id="goal" rows="3" placeholder="اكتب المهمة لتنفيذها داخل هذه الصفحة..."></textarea>
  <button id="runBtn">تنفيذ المهمة على التبويب الحالي</button>
  <pre id="out" style="font-size:11px;white-space:pre-wrap;color:#34d399;margin-top:8px;"></pre>
  <script src="popup.js"></script>
</body>
</html>`;

  const popupJs = `const APP_ORIGIN = ${JSON.stringify(appOrigin)};
document.getElementById('runBtn').addEventListener('click', async () => {
  const goal = document.getElementById('goal').value.trim();
  const out = document.getElementById('out');
  if (!goal) return;
  out.textContent = 'جاري فحص الصفحة وتوليد خطة التنفيذ...';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const [{ result: domState }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => {
      const items = Array.from(document.querySelectorAll('a,button,input,textarea,select')).slice(0, 35).map((el, i) => {
        el.setAttribute('data-sasa-ext-idx', String(i));
        return { index: i, tag: el.tagName.toLowerCase(), text: (el.innerText || el.placeholder || el.ariaLabel || '').slice(0, 60) };
      });
      return { url: location.href, title: document.title, text: (document.body.innerText || '').slice(0, 1500), items };
    }
  });
  const res = await fetch(APP_ORIGIN + '/api/browser/extension-step', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal, domState })
  });
  const plan = await res.json();
  out.textContent = JSON.stringify(plan, null, 2);
});`;

  return {
    'manifest.json': manifestJson,
    'popup.html': popupHtml,
    'popup.js': popupJs,
  };
}

export interface ExternalBrowseResult {
  url: string;
  title: string;
  description: string;
  textContent: string;
  links: Array<{ text: string; href: string }>;
  screenshotBase64: string;
  consoleErrors: string[];
  summary: string;
  fetchedAt: number;
  engine: 'chromium' | 'http_fallback';
}

function decodeHtmlEntitiesQuick(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

export async function browseExternalUrl(params: {
  url?: string;
  query?: string;
  includeScreenshot?: boolean;
  aiClientFactory?: () => GoogleGenAI;
}): Promise<ExternalBrowseResult> {
  const rawUrl = (params.url || '').trim();
  const rawQuery = (params.query || '').trim();
  if (!rawUrl && !rawQuery) {
    throw new Error('يرجى إدخال رابط خارجي (https://...) أو عبارة بحث للتصفح.');
  }

  const targetCandidate = rawUrl
    ? rawUrl
    : `https://html.duckduckgo.com/html/?q=${encodeURIComponent(rawQuery)}`;
  const targetUrl = validateBrowserTargetUrl(targetCandidate).toString();
  const includeScreenshot = params.includeScreenshot !== false;

  let title = '';
  let description = '';
  let textContent = '';
  let links: Array<{ text: string; href: string }> = [];
  let screenshotBase64 = '';
  const consoleErrors: string[] = [];
  let finalUrl = targetUrl;
  let engine: 'chromium' | 'http_fallback' = 'chromium';

  let browser: Browser | null = null;
  try {
    const executablePath = await resolveChromiumExecutablePath();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
      ],
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(14_000);
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text().slice(0, 200));
      }
    });

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 });
    await page.waitForTimeout(700);
    finalUrl = page.url();

    const extracted = await page.evaluate(() => {
      const pageTitle = (document.title || '').trim();
      const metaDesc =
        document.querySelector('meta[name="description"]')?.getAttribute('content') ||
        document.querySelector('meta[property="og:description"]')?.getAttribute('content') ||
        '';
      const bodyText = (document.body?.innerText || '')
        .replace(/\n{3,}/g, '\n\n')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
        .slice(0, 9000);

      const seenHrefs = new Set<string>();
      const outLinks: Array<{ text: string; href: string }> = [];
      for (const a of Array.from(document.querySelectorAll('a[href]'))) {
        const href = (a as HTMLAnchorElement).href;
        if (!href || (!href.startsWith('http://') && !href.startsWith('https://'))) continue;
        if (seenHrefs.has(href)) continue;
        const txt = (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (!txt || txt.length < 2) continue;
        seenHrefs.add(href);
        outLinks.push({ text: txt, href });
        if (outLinks.length >= 14) break;
      }
      return { pageTitle, metaDesc: metaDesc.trim(), bodyText, outLinks };
    });

    title = extracted.pageTitle || finalUrl;
    description = extracted.metaDesc;
    textContent = extracted.bodyText;
    links = extracted.outLinks;

    if (includeScreenshot) {
      const shotBuf = await page.screenshot({ type: 'jpeg', quality: 62 });
      screenshotBase64 = shotBuf.toString('base64');
    }
  } catch {
    engine = 'http_fallback';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14_000);
    try {
      const resp = await fetch(targetUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'SasaMind-WebBrowser/1.0 (+https://sasamind.ai)',
          Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8',
        },
      });
      finalUrl = resp.url || targetUrl;
      const html = (await resp.text()).slice(0, 220_000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      title = titleMatch ? decodeHtmlEntitiesQuick(titleMatch[1].replace(/\s+/g, ' ').trim()) : finalUrl;
      const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
      description = descMatch ? decodeHtmlEntitiesQuick(descMatch[1].trim()) : '';

      const linkRe = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      const seen = new Set<string>();
      let m: RegExpExecArray | null;
      while ((m = linkRe.exec(html)) !== null && links.length < 14) {
        const href = m[1].trim();
        const txt = decodeHtmlEntitiesQuick(m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 90);
        if (href && txt.length >= 2 && !seen.has(href)) {
          seen.add(href);
          links.push({ text: txt, href });
        }
      }

      textContent = decodeHtmlEntitiesQuick(
        html
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      ).slice(0, 8000);
    } finally {
      clearTimeout(timer);
    }
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  let summary = description || textContent.slice(0, 500);
  if (params.aiClientFactory && textContent.trim().length > 20) {
    try {
      const ai = params.aiClientFactory();
      const questionLine = rawQuery
        ? `سؤال/هدف المستخدم: ${rawQuery}`
        : 'لخّص أهم المعلومات والنقاط الرئيسية من هذه الصفحة.';
      const { result } = await executeWithModelFailover({
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModels: ['gemini-4-hydrogen'],
        isTransientError: (e) => /429|503|504|timeout|overloaded|unavailable|resource_exhausted/i.test(String(e)),
        runner: async (model) => {
          const resp = await ai.models.generateContent({
            model,
            contents: `أنت أداة التصفح الخارجية (Web Browsing Tool) في SasaMind AI.
الرابط: ${finalUrl}
عنوان الصفحة: ${title}
${questionLine}

محتوى الصفحة المستخرج:
${textContent.slice(0, 6500)}

قدّم خلاصة عربية واضحة ودقيقة ومنظمة للنقاط الأساسية والنتائج المتوفرة في الصفحة بدون اختلاق أي معلومة غير موجودة في النص.`,
          });
          return resp.text || '';
        },
      });
      if (result.trim()) {
        summary = result.trim();
      }
    } catch {
      // keep extracted description/snippet fallback
    }
  }

  return {
    url: finalUrl,
    title: title || finalUrl,
    description,
    textContent,
    links,
    screenshotBase64,
    consoleErrors: consoleErrors.slice(0, 10),
    summary,
    fetchedAt: Date.now(),
    engine,
  };
}

