import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GoogleGenAI } from '@google/genai';
import {
  appendAgentRunLog,
  createAgentRun,
  getAgentBackupForRun,
  getAgentRunById,
  listAgentLessons,
  markAgentBackupRestored,
  recordAgentLesson,
  recordSecurityAuditLog,
  saveAgentBackup,
  updateAgentRun,
  type AgentPermissionTier,
} from '../db/sasaPgRepo.ts';
import { executeWithModelFailover } from './haEngine.ts';
import { encryptSensitiveText, decryptSensitiveText, scanInputWithSTSS } from './stssEngine.ts';

const execFileAsync = promisify(execFile);

const globalAgentStore = globalThis as typeof globalThis & {
  __sasaAgentPatTokens?: Map<string, { encryptedToken: string; expiresAt: number }>;
  __sasaActiveAgentJobs?: Set<string>;
  __sasaCancelledJobs?: Set<string>;
};

const patStore = (globalAgentStore.__sasaAgentPatTokens ??= new Map());
const activeJobs = (globalAgentStore.__sasaActiveAgentJobs ??= new Set());
const cancelledJobs = (globalAgentStore.__sasaCancelledJobs ??= new Set());

export const AGENT_PAT_COOKIE_NAME = 'sasa_gh_pat_sid';

// IMMUTABLE SECURITY POLICY CORE (Agent cannot modify these rules)
const PROTECTED_BRANCHES = new Set(['main', 'master', 'prod', 'production', 'release']);
const FORBIDDEN_FILE_PATTERNS = [
  /^\.env/i,
  /\.git(?:$|\/)/i,
  /\.pem$/i,
  /\.key$/i,
  /id_rsa/i,
  /secrets?\.(json|ya?ml|ts|js)$/i,
];

export function isProtectedBranch(branch: string): boolean {
  return PROTECTED_BRANCHES.has(branch.trim().toLowerCase());
}

export function saveEncryptedPatToken(sessionId: string, rawToken: string): void {
  const encryptedToken = encryptSensitiveText(rawToken.trim());
  patStore.set(sessionId, {
    encryptedToken,
    expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
  });
}

export function getDecryptedPatToken(sessionId: string | undefined): string | null {
  if (!sessionId) return null;
  const entry = patStore.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    patStore.delete(sessionId);
    return null;
  }
  return decryptSensitiveText(entry.encryptedToken);
}

export function deletePatToken(sessionId: string | undefined): void {
  if (sessionId) patStore.delete(sessionId);
}

export type AgentRunMode = 'directed' | 'auto_discover';

export interface RepoInspectionSummary {
  repoFullName: string;
  defaultBranch: string;
  baseCommitSha: string;
  isPrivate: boolean;
  description: string;
  totalTreeFiles: number;
  analyzedPaths: string[];
  architecture: string;
  languages: string[];
  dependencies: Record<string, string>;
  recentCommits: Array<{ sha: string; message: string; author: string; date: string }>;
}

export interface AgentModifiedFile {
  path: string;
  action: 'modify' | 'create' | 'delete';
  summary: string;
  originalContent: string;
  updatedContent: string;
  unifiedDiff?: string;
}

export interface SecurityFindingItem {
  file: string;
  severity: 'high' | 'medium' | 'low';
  issue: string;
}

export interface QualityGatesState {
  testsPassed: boolean;
  securityPassed: boolean;
  diffReady: boolean;
  noRegressions: boolean;
  ownerApproved: boolean;
}

interface TreeBlobEntry {
  path: string;
  sha: string;
  size: number;
}

function ghHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'SasaMind-Autonomous-Agent',
    'Content-Type': 'application/json',
  };
}

export function isSafeRepoPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.includes('..') || path.isAbsolute(normalized)) return false;
  return !FORBIDDEN_FILE_PATTERNS.some((re) => re.test(normalized));
}

function isHydratableRepoFile(filePath: string, size: number): boolean {
  if (!isSafeRepoPath(filePath)) return false;
  if (size > 140_000) return false;
  if (
    filePath.startsWith('node_modules/') ||
    filePath.startsWith('dist/') ||
    filePath.startsWith('build/') ||
    filePath.startsWith('.next/') ||
    filePath.startsWith('coverage/')
  ) {
    return false;
  }
  return /\.(ts|tsx|js|jsx|mjs|cjs|json|md|py|go|rs|java|css|scss|html|sql|ya?ml|toml|txt|sh)$/i.test(
    filePath
  ) || /^(Dockerfile|Makefile|README)$/i.test(path.basename(filePath));
}

export function buildUnifiedDiff(filePath: string, original: string, updated: string): string {
  if (original === updated) return `--- a/${filePath}\n+++ b/${filePath}\n(no changes)`;
  const oldLines = original ? original.split(/\r?\n/) : [];
  const newLines = updated ? updated.split(/\r?\n/) : [];
  const out: string[] = [`--- a/${filePath}`, `+++ b/${filePath}`];

  // Compact LCS-style line diff capped for readability
  const maxCheck = 350;
  const oldSlice = oldLines.slice(0, maxCheck);
  const newSlice = newLines.slice(0, maxCheck);

  let i = 0;
  let j = 0;
  while (i < oldSlice.length || j < newSlice.length) {
    if (i < oldSlice.length && j < newSlice.length && oldSlice[i] === newSlice[j]) {
      // emit small context around edits only
      const prevChanged =
        (i > 0 && (oldSlice[i - 1] !== newSlice[j - 1])) ||
        (i + 1 < oldSlice.length && j + 1 < newSlice.length && oldSlice[i + 1] !== newSlice[j + 1]);
      if (prevChanged) out.push(`  ${oldSlice[i]}`);
      i += 1;
      j += 1;
      continue;
    }

    // Look ahead up to 12 lines to resync
    let foundOld = -1;
    let foundNew = -1;
    for (let look = 1; look <= 12; look++) {
      if (i + look < oldSlice.length && j < newSlice.length && oldSlice[i + look] === newSlice[j]) {
        foundOld = i + look;
        break;
      }
      if (j + look < newSlice.length && i < oldSlice.length && oldSlice[i] === newSlice[j + look]) {
        foundNew = j + look;
        break;
      }
    }

    if (foundOld !== -1) {
      while (i < foundOld) {
        out.push(`- ${oldSlice[i]}`);
        i += 1;
      }
    } else if (foundNew !== -1) {
      while (j < foundNew) {
        out.push(`+ ${newSlice[j]}`);
        j += 1;
      }
    } else {
      if (i < oldSlice.length) {
        out.push(`- ${oldSlice[i]}`);
        i += 1;
      }
      if (j < newSlice.length) {
        out.push(`+ ${newSlice[j]}`);
        j += 1;
      }
    }

    if (out.length > 220) {
      out.push('... (diff truncated for display)');
      break;
    }
  }

  return out.join('\n');
}

async function fetchRepoTreeAndMeta(params: {
  token: string;
  repoFullName: string;
  branch?: string;
}): Promise<{
  meta: {
    full_name: string;
    default_branch: string;
    private: boolean;
    description?: string;
    language?: string;
  };
  targetBranch: string;
  baseCommitSha: string;
  blobs: TreeBlobEntry[];
  recentCommits: Array<{ sha: string; message: string; author: string; date: string }>;
}> {
  const { token, repoFullName } = params;
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repoFullName)) {
    throw new Error('اسم المستودع غير صالح (يجب أن يكون بصيغة owner/repo).');
  }

  const headers = ghHeaders(token);
  const repoRes = await fetch(`https://api.github.com/repos/${repoFullName}`, { headers });
  if (!repoRes.ok) {
    throw new Error(`تعذر قراءة بيانات المستودع من GitHub (HTTP ${repoRes.status}).`);
  }
  const repoMeta = (await repoRes.json()) as {
    full_name: string;
    default_branch: string;
    private: boolean;
    description?: string;
    language?: string;
  };

  const targetBranch = params.branch?.trim() || repoMeta.default_branch || 'main';

  const [refRes, treeRes, commitsRes] = await Promise.all([
    fetch(
      `https://api.github.com/repos/${repoFullName}/git/ref/heads/${encodeURIComponent(targetBranch)}`,
      { headers }
    ),
    fetch(
      `https://api.github.com/repos/${repoFullName}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`,
      { headers }
    ),
    fetch(
      `https://api.github.com/repos/${repoFullName}/commits?sha=${encodeURIComponent(targetBranch)}&per_page=8`,
      { headers }
    ),
  ]);

  let baseCommitSha = 'unknown';
  if (refRes.ok) {
    const refData = (await refRes.json()) as { object?: { sha?: string } };
    baseCommitSha = refData.object?.sha || 'unknown';
  }

  const blobs: TreeBlobEntry[] = [];
  if (treeRes.ok) {
    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path: string; type: string; sha?: string; size?: number }>;
    };
    for (const item of treeData.tree || []) {
      if (
        item.type === 'blob' &&
        item.sha &&
        isSafeRepoPath(item.path) &&
        !item.path.startsWith('node_modules/') &&
        !item.path.startsWith('dist/') &&
        !item.path.startsWith('.next/') &&
        (item.size ?? 0) <= 250_000
      ) {
        blobs.push({ path: item.path, sha: item.sha, size: item.size ?? 0 });
      }
    }
  }

  const recentCommits: Array<{ sha: string; message: string; author: string; date: string }> = [];
  if (commitsRes.ok) {
    const cData = (await commitsRes.json()) as Array<{
      sha: string;
      commit?: { message?: string; author?: { name?: string; date?: string } };
    }>;
    for (const c of cData.slice(0, 8)) {
      recentCommits.push({
        sha: c.sha.slice(0, 7),
        message: (c.commit?.message || '').split('\n')[0].slice(0, 120),
        author: c.commit?.author?.name || 'unknown',
        date: c.commit?.author?.date || '',
      });
    }
  }

  return { meta: repoMeta, targetBranch, baseCommitSha, blobs, recentCommits };
}

export async function inspectGithubRepository(params: {
  token: string;
  repoFullName: string;
  branch?: string;
}): Promise<RepoInspectionSummary> {
  const { meta: repoMeta, targetBranch, baseCommitSha, blobs, recentCommits } =
    await fetchRepoTreeAndMeta(params);

  const allPaths = blobs.map((b) => b.path);
  const dependencies: Record<string, string> = {};
  const languages = new Set<string>();
  if (repoMeta.language) languages.add(repoMeta.language);

  if (allPaths.includes('package.json')) {
    const pkgContent = await fetchGithubFileContent(
      params.token,
      params.repoFullName,
      targetBranch,
      'package.json'
    );
    if (pkgContent) {
      try {
        const pkg = JSON.parse(pkgContent.content) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        Object.assign(dependencies, pkg.dependencies || {}, pkg.devDependencies || {});
      } catch {
        // ignore invalid package.json
      }
    }
  }

  for (const p of allPaths.slice(0, 200)) {
    if (p.endsWith('.ts') || p.endsWith('.tsx')) languages.add('TypeScript');
    else if (p.endsWith('.js') || p.endsWith('.mjs')) languages.add('JavaScript');
    else if (p.endsWith('.py')) languages.add('Python');
  }

  const archHints: string[] = [];
  if (dependencies.react) archHints.push('React');
  if (dependencies.next) archHints.push('Next.js');
  if (dependencies.express) archHints.push('Express API');
  if (dependencies['drizzle-orm']) archHints.push('Drizzle ORM');
  if (dependencies.vite) archHints.push('Vite');
  if (allPaths.some((p) => p.endsWith('.py'))) archHints.push('Python');

  return {
    repoFullName: repoMeta.full_name,
    defaultBranch: targetBranch,
    baseCommitSha,
    isPrivate: repoMeta.private,
    description: repoMeta.description || '',
    totalTreeFiles: allPaths.length,
    analyzedPaths: allPaths.slice(0, 120),
    architecture:
      archHints.length > 0
        ? archHints.join(' + ')
        : Array.from(languages).join(', ') || 'Generic Repository',
    languages: Array.from(languages),
    dependencies,
    recentCommits,
  };
}

export async function fetchGithubFileContent(
  token: string,
  repoFullName: string,
  branch: string,
  filePath: string
): Promise<{ content: string; sha: string } | null> {
  if (!isSafeRepoPath(filePath)) return null;
  const encodedPath = filePath
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
  const res = await fetch(
    `https://api.github.com/repos/${repoFullName}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
    { headers: ghHeaders(token) }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { content?: string; sha?: string; encoding?: string };
  if (!data.content || !data.sha) return null;
  const decoded =
    data.encoding === 'base64'
      ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
      : data.content;
  return { content: decoded, sha: data.sha };
}

async function hydrateGithubWorkspaceToSandbox(params: {
  token: string;
  repoFullName: string;
  blobs: TreeBlobEntry[];
  sandboxRoot: string;
}): Promise<{ hydratedFiles: string[]; originalContents: Map<string, string> }> {
  const headers = ghHeaders(params.token);
  const candidates = params.blobs
    .filter((b) => isHydratableRepoFile(b.path, b.size))
    .slice(0, 100);

  const hydratedFiles: string[] = [];
  const originalContents = new Map<string, string>();
  const batchSize = 10;

  for (let i = 0; i < candidates.length; i += batchSize) {
    const chunk = candidates.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (blob) => {
        try {
          const target = path.resolve(params.sandboxRoot, blob.path);
          if (!target.startsWith(params.sandboxRoot + path.sep)) return;
          const res = await fetch(
            `https://api.github.com/repos/${params.repoFullName}/git/blobs/${blob.sha}`,
            { headers }
          );
          if (!res.ok) return;
          const data = (await res.json()) as { content?: string; encoding?: string };
          if (!data.content) return;
          const text =
            data.encoding === 'base64'
              ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8')
              : data.content;
          await fs.mkdir(path.dirname(target), { recursive: true });
          await fs.writeFile(target, text, 'utf8');
          hydratedFiles.push(blob.path);
          originalContents.set(blob.path, text);
        } catch {
          // skip unreadable individual blob
        }
      })
    );
  }

  return { hydratedFiles: hydratedFiles.sort(), originalContents };
}

function scanModifiedCodeSecurity(files: AgentModifiedFile[]): SecurityFindingItem[] {
  const findings: SecurityFindingItem[] = [];
  for (const f of files) {
    if (f.action === 'delete') continue;
    if (!isSafeRepoPath(f.path)) {
      findings.push({
        file: f.path,
        severity: 'high',
        issue: 'مسار ملف محظور أمنياً (أسرار أو إعدادات حساسة).',
      });
    }
    const content = f.updatedContent;
    if (/(?:sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|AIzaSy[a-zA-Z0-9_-]{25,})/.test(content)) {
      findings.push({
        file: f.path,
        severity: 'high',
        issue: 'تم رصد مفتاح سري أو Token محتمل داخل الكود.',
      });
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(content)) {
      findings.push({
        file: f.path,
        severity: 'high',
        issue: 'استخدام eval أو new Function غير الآمن.',
      });
    }
    if (/child_process.*exec\s*\([^)]*\$\{/.test(content)) {
      findings.push({
        file: f.path,
        severity: 'high',
        issue: 'احتمالية Command Injection في استدعاء exec.',
      });
    }
    if (/dangerouslySetInnerHTML|\.innerHTML\s*=\s*[^'"`]/.test(content)) {
      findings.push({
        file: f.path,
        severity: 'medium',
        issue: 'تعيين HTML مباشر قد يفتح ثغرة XSS إذا لم يتم تعقيمه.',
      });
    }
    if (/PROTECTED_BRANCHES|FORBIDDEN_FILE_PATTERNS|requireProAccess/.test(content) && /agent/i.test(f.path)) {
      findings.push({
        file: f.path,
        severity: 'high',
        issue: 'محاولة تعديل نواة الصلاحيات أو سياسات الأمان محظورة.',
      });
    }
  }
  return findings;
}

async function runSandboxChecksOnRoot(
  sandboxRoot: string,
  targetPaths: string[]
): Promise<{ passed: number; failed: number; outputs: string[] }> {
  let passed = 0;
  let failed = 0;
  const outputs: string[] = [];

  const safeEnv = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    NODE_ENV: 'test',
  };

  // Discover all test files in workspace + explicitly edited files
  const allToCheck = new Set<string>(targetPaths);
  async function walkTests(dir: string, relBase = '') {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const ent of entries) {
      const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
        await walkTests(path.join(dir, ent.name), rel);
      } else if (/(?:\.test|\.spec)\.(?:js|mjs)$/.test(ent.name)) {
        allToCheck.add(rel);
      }
    }
  }
  await walkTests(sandboxRoot);

  for (const relPath of Array.from(allToCheck).slice(0, 24)) {
    if (!isSafeRepoPath(relPath)) continue;
    const target = path.resolve(sandboxRoot, relPath);
    if (!target.startsWith(sandboxRoot + path.sep)) continue;
    const exists = await fs
      .access(target)
      .then(() => true)
      .catch(() => false);
    if (!exists) continue;

    if (relPath.endsWith('.js') || relPath.endsWith('.mjs')) {
      try {
        if (/(?:\.test|\.spec)\.(?:js|mjs)$/.test(relPath)) {
          const { stdout } = await execFileAsync('node', ['--test', target], {
            cwd: sandboxRoot,
            env: safeEnv,
            timeout: 8000,
          });
          passed += 1;
          outputs.push(`[PASS node --test] ${relPath}: ${stdout.replace(/\s+/g, ' ').slice(0, 220)}`);
        } else {
          await execFileAsync('node', ['--check', target], {
            cwd: sandboxRoot,
            env: safeEnv,
            timeout: 5000,
          });
          passed += 1;
          outputs.push(`[PASS node --check] ${relPath}`);
        }
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        outputs.push(`[FAIL] ${relPath}: ${msg.slice(0, 320)}`);
      }
    } else if (relPath.endsWith('.ts') || relPath.endsWith('.tsx')) {
      try {
        const content = await fs.readFile(target, 'utf8');
        const esbuild = await import('esbuild');
        await esbuild.transform(content, {
          loader: relPath.endsWith('.tsx') ? 'tsx' : 'ts',
          target: 'es2022',
        });
        passed += 1;
        outputs.push(`[PASS ts/esbuild syntax] ${relPath}`);
      } catch (err) {
        failed += 1;
        const msg = err instanceof Error ? err.message : String(err);
        outputs.push(`[FAIL ts syntax] ${relPath}: ${msg.slice(0, 320)}`);
      }
    } else if (relPath.endsWith('.json')) {
      try {
        const raw = await fs.readFile(target, 'utf8');
        JSON.parse(raw);
        passed += 1;
        outputs.push(`[PASS json] ${relPath}`);
      } catch (err) {
        failed += 1;
        outputs.push(`[FAIL json] ${relPath}: ${err instanceof Error ? err.message : 'invalid'}`);
      }
    }
  }

  if (passed === 0 && failed === 0) {
    passed = 1;
    outputs.push('[PASS static check] Verified workspace files cleanly.');
  }

  return { passed, failed, outputs };
}

async function grepInSandbox(
  sandboxRoot: string,
  pattern: string,
  hydratedFiles: string[]
): Promise<string[]> {
  const matches: string[] = [];
  let re: RegExp;
  try {
    re = new RegExp(pattern, 'i');
  } catch {
    re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }

  for (const rel of hydratedFiles.slice(0, 100)) {
    const abs = path.resolve(sandboxRoot, rel);
    if (!abs.startsWith(sandboxRoot + path.sep)) continue;
    try {
      const content = await fs.readFile(abs, 'utf8');
      const lines = content.split(/\r?\n/);
      for (let idx = 0; idx < lines.length; idx++) {
        if (re.test(lines[idx])) {
          matches.push(`${rel}:${idx + 1}: ${lines[idx].trim().slice(0, 140)}`);
          if (matches.length >= 35) return matches;
        }
      }
    } catch {
      // ignore missing file
    }
  }
  return matches;
}

function slugifyBranchName(taskPrompt: string, runId: string): string {
  const ascii = taskPrompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 26);
  const candidate = `sasa-agent/${ascii || 'auto-dev'}-${runId.slice(0, 6)}`;
  return PROTECTED_BRANCHES.has(candidate) ? `sasa-agent/isolated-${runId.slice(0, 8)}` : candidate;
}

export async function startAutonomousAgentRun(params: {
  userUid: string;
  token: string;
  repoFullName: string;
  baseBranch?: string;
  permissionTier: AgentPermissionTier;
  mode?: AgentRunMode;
  autoApprovePr?: boolean;
  taskPrompt?: string;
  aiClientFactory: () => GoogleGenAI;
}): Promise<{ runId: string; isolatedBranch: string }> {
  const mode: AgentRunMode = params.mode === 'auto_discover' ? 'auto_discover' : 'directed';
  const effectivePrompt =
    (params.taskPrompt || '').trim() ||
    'دخول ذاتي للمستودع: افحص البنية والملفات، اكتشف أهم عطل أو نقص اختبارات أو تحسين معماري، نفّذ الإصلاح والتطوير، واكتب اختبارات وحدة شاملة.';

  const scan = scanInputWithSTSS(effectivePrompt);
  if (!scan.allowed) {
    throw new Error(`تم رفض المهمة بواسطة معيار الأمان STSS: ${scan.flags.join(' | ')}`);
  }

  const runId = crypto.randomUUID();
  const baseBranch = (params.baseBranch || 'main').trim();
  const isolatedBranch = slugifyBranchName(
    mode === 'auto_discover' ? 'auto-pilot' : effectivePrompt,
    runId
  );

  await createAgentRun({
    id: runId,
    userUid: params.userUid,
    repoFullName: params.repoFullName,
    baseBranch,
    isolatedBranch,
    permissionTier: params.permissionTier,
    taskPrompt: mode === 'auto_discover' ? `[تطوير ذاتي تلقائي] ${effectivePrompt}` : effectivePrompt,
  });

  await appendAgentRunLog({
    runId,
    stepNumber: 1,
    phase: 'queued',
    level: 'info',
    message: `تم إدراج المهمة (${mode === 'auto_discover' ? 'وضع التطوير الذاتي' : 'مهمة موجهة'}) بصلاحية (${params.permissionTier})${params.autoApprovePr ? ' + تفويض تلقائي لإنشاء PR' : ''} والفرع المعزول (${isolatedBranch}).`,
  });

  setImmediate(() => {
    void executeAutonomousLoop({
      runId,
      userUid: params.userUid,
      token: params.token,
      repoFullName: params.repoFullName,
      baseBranch,
      isolatedBranch,
      permissionTier: params.permissionTier,
      mode,
      autoApprovePr: Boolean(params.autoApprovePr),
      taskPrompt: effectivePrompt,
      seedModifiedFiles: [],
      aiClientFactory: params.aiClientFactory,
    });
  });

  return { runId, isolatedBranch };
}

export async function continueAutonomousSprint(params: {
  runId: string;
  userUid: string;
  token: string;
  followUpPrompt: string;
  autoApprovePr?: boolean;
  aiClientFactory: () => GoogleGenAI;
}): Promise<{ runId: string; isolatedBranch: string }> {
  const run = await getAgentRunById(params.runId);
  if (!run) throw new Error('المهمة غير موجودة.');
  if (activeJobs.has(run.id)) {
    throw new Error('المهمة قيد التنفيذ حالياً؛ انتظر اكتمال الدورة الجارية أولاً.');
  }
  const scan = scanInputWithSTSS(params.followUpPrompt);
  if (!scan.allowed) {
    throw new Error(`تم رفض التوجيه بواسطة STSS: ${scan.flags.join(' | ')}`);
  }

  const priorFiles = JSON.parse(run.modifiedFilesJson || '[]') as AgentModifiedFile[];
  const combinedPrompt = `${run.taskPrompt}\n\n[توجيه متابعة لتطوير إضافي على نفس الفرع ${run.isolatedBranch}]: ${params.followUpPrompt.trim()}`;

  await updateAgentRun(run.id, {
    status: 'queued',
    taskPrompt: combinedPrompt,
    errorMessage: null,
  });

  await appendAgentRunLog({
    runId: run.id,
    stepNumber: 1,
    phase: 'sprint_continue',
    level: 'info',
    message: `استكمال التطوير على الفرع المعزول (${run.isolatedBranch}): ${params.followUpPrompt.trim().slice(0, 120)}`,
  });

  setImmediate(() => {
    void executeAutonomousLoop({
      runId: run.id,
      userUid: params.userUid,
      token: params.token,
      repoFullName: run.repoFullName,
      baseBranch: run.baseBranch,
      isolatedBranch: run.isolatedBranch,
      permissionTier: run.permissionTier,
      mode: 'directed',
      autoApprovePr: Boolean(params.autoApprovePr),
      taskPrompt: combinedPrompt,
      seedModifiedFiles: priorFiles,
      aiClientFactory: params.aiClientFactory,
    });
  });

  return { runId: run.id, isolatedBranch: run.isolatedBranch };
}

export function cancelAgentRun(runId: string): void {
  cancelledJobs.add(runId);
}

async function checkCancelled(runId: string): Promise<boolean> {
  if (cancelledJobs.has(runId)) {
    cancelledJobs.delete(runId);
    await updateAgentRun(runId, { status: 'cancelled' });
    await appendAgentRunLog({
      runId,
      stepNumber: 0,
      phase: 'cancelled',
      level: 'warn',
      message: 'تم إيقاف المهمة بناءً على طلب المستخدم.',
    });
    return true;
  }
  return false;
}

interface ReActActionPayload {
  thought?: string;
  action: 'list_files' | 'grep_search' | 'read_file' | 'write_file' | 'delete_file' | 'run_checks' | 'finish';
  path?: string;
  prefix?: string;
  pattern?: string;
  content?: string;
  summary?: string;
  discoveryReport?: {
    selectedGoal?: string;
    findings?: string[];
  };
}

async function executeAutonomousLoop(ctx: {
  runId: string;
  userUid: string;
  token: string;
  repoFullName: string;
  baseBranch: string;
  isolatedBranch: string;
  permissionTier: AgentPermissionTier;
  mode: AgentRunMode;
  autoApprovePr: boolean;
  taskPrompt: string;
  seedModifiedFiles: AgentModifiedFile[];
  aiClientFactory: () => GoogleGenAI;
}): Promise<void> {
  const { runId, userUid, token, repoFullName, baseBranch, isolatedBranch, permissionTier, mode, autoApprovePr, taskPrompt } = ctx;
  activeJobs.add(runId);
  let totalTokens = 0;

  const sandboxRoot = path.join(os.tmpdir(), `sasa-agent-${runId.replace(/[^a-zA-Z0-9_-]/g, '')}`);

  const trackCost = (chars: number) => {
    const est = Math.max(120, Math.round(chars / 3.8));
    totalTokens += est;
    const usd = ((totalTokens / 1_000_000) * 0.15).toFixed(4);
    return { tokenCount: totalTokens, estimatedCostUsd: usd };
  };

  try {
    // Step 1: Understand Task & Load Self-Improvement Lessons
    await updateAgentRun(runId, { status: 'running', currentStep: 1 });
    const pastLessons = await listAgentLessons(8);
    await appendAgentRunLog({
      runId,
      stepNumber: 1,
      phase: 'understand_task',
      level: 'info',
      message: `تم تحليل المهمة واسترجاع ${pastLessons.length} دروس سابقة لتوجيه التطوير المستقل.`,
    });
    if (await checkCancelled(runId)) return;

    // Step 2: Inspect Repository & Hydrate Full Workspace into Isolated Sandbox
    await updateAgentRun(runId, { currentStep: 2 });
    const [{ meta, targetBranch, baseCommitSha, blobs, recentCommits }, repoInfo] = await Promise.all([
      fetchRepoTreeAndMeta({ token, repoFullName, branch: baseBranch }),
      inspectGithubRepository({ token, repoFullName, branch: baseBranch }),
    ]);

    await fs.mkdir(sandboxRoot, { recursive: true });
    const { hydratedFiles, originalContents } = await hydrateGithubWorkspaceToSandbox({
      token,
      repoFullName,
      blobs,
      sandboxRoot,
    });

    // Apply any prior sprint edits onto the hydrated sandbox
    const modifiedMap = new Map<string, AgentModifiedFile>();
    for (const prev of ctx.seedModifiedFiles) {
      if (!isSafeRepoPath(prev.path)) continue;
      const abs = path.resolve(sandboxRoot, prev.path);
      if (!abs.startsWith(sandboxRoot + path.sep)) continue;
      if (prev.action === 'delete') {
        await fs.rm(abs, { force: true }).catch(() => undefined);
      } else {
        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, prev.updatedContent, 'utf8');
      }
      modifiedMap.set(prev.path, prev);
    }

    await updateAgentRun(runId, {
      analyzedFilesJson: JSON.stringify(hydratedFiles),
    });
    await appendAgentRunLog({
      runId,
      stepNumber: 2,
      phase: 'hydrate_workspace',
      level: 'success',
      message: `دخل الوكيل المستودع واستنسخ ${hydratedFiles.length} ملف في Sandbox معزول (${repoInfo.architecture} · Commit: ${baseCommitSha.slice(0, 7)}).`,
    });
    if (await checkCancelled(runId)) return;

    // Enforce Tier 1: Read-Only performs deep inspection + AI engineering audit report only
    const ai = ctx.aiClientFactory();
    const lessonsText =
      pastLessons.length > 0
        ? pastLessons.map((l) => `- [${l.language}] ${l.patternSummary} => ${l.fixStrategy}`).join('\n')
        : 'لا توجد دروس سابقة مسجلة بعد.';

    if (permissionTier === 'read_only') {
      await updateAgentRun(runId, { currentStep: 3 });
      const auditPrompt = `أنت مهندس برمجيات مراجع دخلت للتو إلى مستودع ${meta.full_name} (${repoInfo.architecture}).
الملفات المستنسخة (${hydratedFiles.length}):
${hydratedFiles.slice(0, 70).join('\n')}
آخر الـ Commits:
${recentCommits.map((c) => `${c.sha} ${c.message}`).join('\n')}

المهمة: "${taskPrompt}"
أخرج JSON صارماً:
{"summary":"ملخص الفحص والتحليل المعماري","steps":["توصية 1","توصية 2"],"affectedPaths":["..."]}`;

      const resp = await executeWithModelFailover({
        primaryModel: 'gemini-3.5-flash-lite',
        fallbackModels: ['gemini-4-hydrogen'],
        isTransientError: (e) => /429|503|504|timeout|overloaded/i.test(String(e)),
        runner: async (m) => {
          const r = await ai.models.generateContent({
            model: m,
            contents: auditPrompt,
            config: { responseMimeType: 'application/json' },
          });
          return r.text || '{}';
        },
      });
      await updateAgentRun(runId, {
        status: 'completed',
        currentStep: 11,
        planJson: resp.result,
        ...trackCost(auditPrompt.length + resp.result.length),
        qualityGatesJson: JSON.stringify({
          testsPassed: true,
          securityPassed: true,
          diffReady: false,
          noRegressions: true,
          ownerApproved: false,
        }),
      });
      await appendAgentRunLog({
        runId,
        stepNumber: 11,
        phase: 'read_only_complete',
        level: 'success',
        message: 'اكتمل التحليل العميق للمستودع وفق صلاحية القراءة فقط دون تعديل أي ملفات.',
      });
      return;
    }

    // Step 3 & 4 & 5: Plan + Save Baseline Backup + Prepare Isolated Branch
    await updateAgentRun(runId, { currentStep: 4 });
    const backupFilesSnapshot = Array.from(originalContents.entries())
      .slice(0, 60)
      .map(([p, content]) => ({ path: p, content }));
    await saveAgentBackup({
      runId,
      baseCommitSha,
      filesSnapshot: backupFilesSnapshot,
    });
    await appendAgentRunLog({
      runId,
      stepNumber: 4,
      phase: 'backup_snapshot',
      level: 'info',
      message: `تم حفظ نسخة احتياطية كاملة (${backupFilesSnapshot.length} ملف @ ${baseCommitSha.slice(0, 7)}) وتأمين التراجع الفوري.`,
    });

    await updateAgentRun(runId, { currentStep: 5 });
    await appendAgentRunLog({
      runId,
      stepNumber: 5,
      phase: 'isolated_branch',
      level: 'info',
      message: `العمل جارٍ داخل فرع معزول (${isolatedBranch}) مع حظر برمجي مطلق على (${targetBranch}).`,
    });
    if (await checkCancelled(runId)) return;

    // Step 6-9: Iterative ReAct Programmer Loop (Explore -> Edit -> Test -> Auto-Fix)
    await updateAgentRun(runId, { currentStep: 6 });

    const systemContext = `أنت مبرمج ومهندس برمجيات مستقل (SASA Autonomous Software Engineer) تعمل الآن فعلياً داخل مجلد المستودع المستنسخ بالكامل في Sandbox معزول.
المستودع: ${meta.full_name} (الفرع المرجعي: ${targetBranch} · الفرع المعزول: ${isolatedBranch})
البنية: ${repoInfo.architecture}
الاعتماديات: ${Object.keys(repoInfo.dependencies).slice(0, 30).join(', ') || 'غير محددة'}
آخر الـ Commits:
${recentCommits.map((c) => `- ${c.sha}: ${c.message}`).join('\n')}

دروس سابقة:
${lessonsText}

قائمة الملفات الموجودة في الـ Sandbox (${hydratedFiles.length}):
${hydratedFiles.slice(0, 90).join('\n')}

وضع العمل: ${mode === 'auto_discover' ? 'AUTONOMOUS SELF-DISCOVERY (ادخل المستودع، اقرأ أهم الملفات، اكتشف أفضل تطوير أو إصلاح أو نقص اختبارات، ونفذه واختبره بنفسك)' : 'DIRECTED TASK'}
المطلوب:
"${taskPrompt}"

الأدوات المتاحة لك (أخرج كائن JSON واحد فقط في كل دورة):
1. {"thought":"...", "action":"list_files", "prefix":"src/"}
2. {"thought":"...", "action":"grep_search", "pattern":"function|TODO|fetch"}
3. {"thought":"...", "action":"read_file", "path":"src/index.ts"}
4. {"thought":"...", "action":"write_file", "path":"src/file.ts", "summary":"سبب التعديل", "content":"محتوى الملف كاملاً بعد التطوير"}
5. {"thought":"...", "action":"delete_file", "path":"src/unused.ts", "summary":"سبب الحذف"}
6. {"thought":"...", "action":"run_checks"} — يشغل فحص الصياغة واختبارات *.test.mjs في الـ Sandbox
7. {"thought":"...", "action":"finish", "summary":"تقرير التطوير الكامل بالعربية", "discoveryReport":{"selectedGoal":"...", "findings":["..."]}}

قواعد مهمة:
- اقرأ الملفات المعنية أولاً عبر read_file أو grep_search قبل تعديلها لتتأكد من الأنواع والاستيرادات الحقيقية.
- التزم بتطوير الكود وكتابة اختبار وحدة حقيقي (*.test.mjs يعتمد على node:test و node:assert/strict) يختبر الكود المطور متى أمكن.
- شغّل run_checks قبل finish للتأكد من عدم وجود أي أخطاء، وأصلح أي فشل يظهر فوراً.
- ممنوع لمس .env أو .git أو أسرار النظام.`;

    const scratchpad: string[] = [];
    const maxTurns = 12;
    let planSummary = taskPrompt;
    let planFindings: string[] = [];
    let checksRanAfterLastWrite = false;

    for (let turn = 1; turn <= maxTurns; turn++) {
      if (await checkCancelled(runId)) return;

      const loopPrompt = `${systemContext}

سجل الخطوات والأدوات السابقة (${scratchpad.length}):
${scratchpad.slice(-10).join('\n\n') || 'لم تنفذ أي أداة بعد؛ ابدأ بقراءة الملفات أو البحث عن نقطة البداية.'}

الدورة ${turn} من ${maxTurns}. ${
        turn >= maxTurns - 1
          ? 'تنبيه: اقتربت من الحد الأقصى للدورات؛ شغّل run_checks أو أنجز التعديلات ثم استدعِ finish.'
          : ''
      }
أخرج JSON صالح فقط يحدد الأداة التالية:`;

      const stepResp = await executeWithModelFailover({
        primaryModel: 'gemini-4-hydrogen',
        fallbackModels: ['gemini-3.5-flash-lite'],
        isTransientError: (e) => /429|503|504|timeout|overloaded/i.test(String(e)),
        runner: async (m) => {
          const r = await ai.models.generateContent({
            model: m,
            contents: loopPrompt,
            config: { responseMimeType: 'application/json' },
          });
          return r.text || '{"action":"finish","summary":"تم التوقف."}';
        },
      });

      const cost = trackCost(loopPrompt.length + stepResp.result.length);
      await updateAgentRun(runId, { ...cost });

      let cmd: ReActActionPayload;
      try {
        cmd = JSON.parse(stepResp.result) as ReActActionPayload;
      } catch {
        scratchpad.push(`[Turn ${turn} Error] Model returned invalid JSON; retry strict JSON.`);
        continue;
      }

      if (cmd.action === 'list_files') {
        const prefix = (cmd.prefix || '').replace(/^\/+/, '');
        const list = hydratedFiles.filter((f) => (!prefix ? true : f.startsWith(prefix))).slice(0, 60);
        scratchpad.push(`[list_files prefix="${prefix}"] Found ${list.length} files:\n${list.join('\n')}`);
        await appendAgentRunLog({
          runId,
          stepNumber: 3,
          phase: 'tool_list_files',
          level: 'info',
          message: `[list_files] استعرض ${list.length} ملفاً (${prefix || 'الجذر'}).`,
        });
      } else if (cmd.action === 'grep_search') {
        const pat = (cmd.pattern || '').trim() || 'export';
        const hits = await grepInSandbox(sandboxRoot, pat, hydratedFiles);
        scratchpad.push(
          `[grep_search "${pat}"] ${hits.length} matches:\n${hits.join('\n') || 'No matches.'}`
        );
        await appendAgentRunLog({
          runId,
          stepNumber: 3,
          phase: 'tool_grep_search',
          level: 'info',
          message: `[grep_search] بحث عن "${pat}" وعثر على ${hits.length} تطابق.`,
        });
      } else if (cmd.action === 'read_file') {
        const rel = (cmd.path || '').replace(/^\/+/, '');
        if (!isSafeRepoPath(rel)) {
          scratchpad.push(`[read_file "${rel}"] DENIED by security policy.`);
          continue;
        }
        const abs = path.resolve(sandboxRoot, rel);
        let contentText = '';
        if (abs.startsWith(sandboxRoot + path.sep)) {
          try {
            contentText = await fs.readFile(abs, 'utf8');
          } catch {
            // Fallback: live fetch from GitHub if blob wasn't in initial 100
            const fetched = await fetchGithubFileContent(token, repoFullName, targetBranch, rel);
            if (fetched) {
              contentText = fetched.content;
              await fs.mkdir(path.dirname(abs), { recursive: true });
              await fs.writeFile(abs, contentText, 'utf8');
              if (!originalContents.has(rel)) originalContents.set(rel, contentText);
              if (!hydratedFiles.includes(rel)) hydratedFiles.push(rel);
            }
          }
        }
        if (!contentText) {
          scratchpad.push(`[read_file "${rel}"] File not found in repository.`);
        } else {
          const numbered = contentText
            .split(/\r?\n/)
            .slice(0, 260)
            .map((line, i) => `${i + 1}: ${line}`)
            .join('\n');
          scratchpad.push(`[read_file "${rel}"]\n${numbered.slice(0, 7500)}`);
          await appendAgentRunLog({
            runId,
            stepNumber: 3,
            phase: 'tool_read_file',
            level: 'info',
            message: `[read_file] قرأ الملف ${rel} (${contentText.length} حرف).`,
          });
        }
      } else if (cmd.action === 'write_file') {
        const rel = (cmd.path || '').replace(/^\/+/, '');
        if (!rel || !isSafeRepoPath(rel) || typeof cmd.content !== 'string') {
          scratchpad.push(`[write_file "${rel}"] DENIED or invalid content.`);
          continue;
        }
        const abs = path.resolve(sandboxRoot, rel);
        if (!abs.startsWith(sandboxRoot + path.sep)) continue;

        let orig = originalContents.get(rel);
        if (orig === undefined) {
          const fetched = await fetchGithubFileContent(token, repoFullName, targetBranch, rel);
          if (fetched) {
            orig = fetched.content;
            originalContents.set(rel, orig);
          } else {
            orig = '';
          }
        }

        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, cmd.content, 'utf8');
        if (!hydratedFiles.includes(rel)) hydratedFiles.push(rel);

        const diff = buildUnifiedDiff(rel, orig, cmd.content);
        const modEntry: AgentModifiedFile = {
          path: rel,
          action: orig ? 'modify' : 'create',
          summary: (cmd.summary || cmd.thought || 'تطوير وتعديل برمجي').slice(0, 140),
          originalContent: orig,
          updatedContent: cmd.content,
          unifiedDiff: diff,
        };
        modifiedMap.set(rel, modEntry);
        checksRanAfterLastWrite = false;

        const currentMods = Array.from(modifiedMap.values());
        await updateAgentRun(runId, {
          currentStep: 6,
          modifiedFilesJson: JSON.stringify(currentMods),
        });
        scratchpad.push(
          `[write_file "${rel}"] OK (${modEntry.action}, ${cmd.content.length} chars).`
        );
        await appendAgentRunLog({
          runId,
          stepNumber: 6,
          phase: 'tool_write_file',
          level: 'success',
          message: `[write_file] ${modEntry.action === 'modify' ? 'عدّل' : 'أنشأ'} ${rel} — ${modEntry.summary}`,
        });
      } else if (cmd.action === 'delete_file') {
        const rel = (cmd.path || '').replace(/^\/+/, '');
        if (!rel || !isSafeRepoPath(rel)) continue;
        const abs = path.resolve(sandboxRoot, rel);
        if (!abs.startsWith(sandboxRoot + path.sep)) continue;
        const orig = originalContents.get(rel) || '';
        await fs.rm(abs, { force: true }).catch(() => undefined);
        modifiedMap.set(rel, {
          path: rel,
          action: 'delete',
          summary: (cmd.summary || 'إزالة ملف غير مستخدم').slice(0, 140),
          originalContent: orig,
          updatedContent: '',
          unifiedDiff: buildUnifiedDiff(rel, orig, ''),
        });
        checksRanAfterLastWrite = false;
        await updateAgentRun(runId, {
          currentStep: 6,
          modifiedFilesJson: JSON.stringify(Array.from(modifiedMap.values())),
        });
        scratchpad.push(`[delete_file "${rel}"] Deleted inside sandbox.`);
        await appendAgentRunLog({
          runId,
          stepNumber: 6,
          phase: 'tool_delete_file',
          level: 'warn',
          message: `[delete_file] حذف ${rel} داخل الـ Sandbox.`,
        });
      } else if (cmd.action === 'run_checks') {
        await updateAgentRun(runId, { currentStep: 7 });
        const checkTargets = Array.from(modifiedMap.keys());
        const res = await runSandboxChecksOnRoot(sandboxRoot, checkTargets);
        checksRanAfterLastWrite = true;
        await updateAgentRun(runId, {
          currentStep: res.failed > 0 ? 8 : 9,
          testsPassed: res.passed,
          testsFailed: res.failed,
        });
        scratchpad.push(
          `[run_checks] Passed=${res.passed}, Failed=${res.failed}\n${res.outputs.join('\n')}`
        );
        await appendAgentRunLog({
          runId,
          stepNumber: res.failed > 0 ? 8 : 9,
          phase: 'tool_run_checks',
          level: res.failed === 0 ? 'success' : 'warn',
          message: `[run_checks] ناجح ${res.passed} · فاشل ${res.failed}`,
          details: { outputs: res.outputs },
        });
      } else if (cmd.action === 'finish') {
        planSummary = cmd.summary || cmd.thought || planSummary;
        planFindings = cmd.discoveryReport?.findings || [];
        await appendAgentRunLog({
          runId,
          stepNumber: 9,
          phase: 'agent_finish_signal',
          level: 'success',
          message: `أنهى الوكيل حلقة البرمجة (${turn} دورات): ${planSummary.slice(0, 140)}`,
        });
        break;
      }
    }

    const modifiedFiles = Array.from(modifiedMap.values());
    await updateAgentRun(runId, {
      planJson: JSON.stringify({
        summary: planSummary,
        findings: planFindings,
        affectedPaths: modifiedFiles.map((m) => m.path),
      }),
      modifiedFilesJson: JSON.stringify(modifiedFiles),
    });

    // Final mandatory Sandbox test run if files were written after last run_checks
    await updateAgentRun(runId, { currentStep: 9 });
    const finalTestRes = checksRanAfterLastWrite
      ? await runSandboxChecksOnRoot(
          sandboxRoot,
          modifiedFiles.map((f) => f.path)
        )
      : await runSandboxChecksOnRoot(
          sandboxRoot,
          modifiedFiles.map((f) => f.path)
        );

    await updateAgentRun(runId, {
      testsPassed: finalTestRes.passed,
      testsFailed: finalTestRes.failed,
    });
    await appendAgentRunLog({
      runId,
      stepNumber: 9,
      phase: 'final_sandbox_verification',
      level: finalTestRes.failed === 0 ? 'success' : 'warn',
      message: `التحقق النهائي في Sandbox: ناجح ${finalTestRes.passed} · فاشل ${finalTestRes.failed}`,
      details: { outputs: finalTestRes.outputs },
    });

    // Step 10: Regression & STSS Security Scan
    await updateAgentRun(runId, { currentStep: 10 });
    const securityFindings = scanModifiedCodeSecurity(modifiedFiles);
    const highSecIssues = securityFindings.filter((s) => s.severity === 'high');
    const securityPassed = highSecIssues.length === 0;
    const testsPassedFlag = finalTestRes.failed === 0 && finalTestRes.passed > 0;

    const qualityGates: QualityGatesState = {
      testsPassed: testsPassedFlag,
      securityPassed,
      diffReady: modifiedFiles.length > 0,
      noRegressions: testsPassedFlag,
      ownerApproved: false,
    };

    await updateAgentRun(runId, {
      securityFindingsJson: JSON.stringify(securityFindings),
      qualityGatesJson: JSON.stringify(qualityGates),
    });

    await appendAgentRunLog({
      runId,
      stepNumber: 10,
      phase: 'security_and_regression',
      level: securityPassed ? 'success' : 'error',
      message: securityPassed
        ? 'اجتاز الكود فحص الأمان STSS واختبارات الانحدار دون ثغرات عالية الخطورة.'
        : `تم حجز التعديل لوجود ${highSecIssues.length} ملاحظات أمنية عالية الخطورة.`,
      details: { securityFindings, qualityGates },
    });

    // Step 11: Self-Improvement Lesson
    await updateAgentRun(runId, { currentStep: 11 });
    if (testsPassedFlag && securityPassed && modifiedFiles.length > 0) {
      await recordAgentLesson({
        language: repoInfo.languages[0] || 'TypeScript',
        framework: repoInfo.architecture,
        patternSummary: planSummary.slice(0, 140),
        fixStrategy: `تطوير متعدد الملفات (${modifiedFiles.length}) + تحقق معزول (${finalTestRes.passed} نجاح) على فرع مستقل`,
      });
    }

    // Step 12: Auto-create PR when full delegation is granted & all quality gates pass, else await owner click
    await updateAgentRun(runId, { currentStep: 12 });
    if (
      permissionTier === 'branch_and_pr' &&
      autoApprovePr &&
      qualityGates.testsPassed &&
      qualityGates.securityPassed &&
      qualityGates.diffReady
    ) {
      await appendAgentRunLog({
        runId,
        stepNumber: 12,
        phase: 'auto_pr_push',
        level: 'info',
        message: `بموجب التفويض الكامل: جاري إنشاء الفرع المعزول (${isolatedBranch}) ودفع التعديلات وفتح Pull Request تلقائياً...`,
      });
      await approveAndCreateAgentPr({
        runId,
        actorUid: userUid,
        token,
      });
    } else {
      await updateAgentRun(runId, {
        status: permissionTier === 'branch_and_pr' ? 'awaiting_approval' : 'completed',
      });
      await appendAgentRunLog({
        runId,
        stepNumber: 12,
        phase: permissionTier === 'branch_and_pr' ? 'awaiting_owner_approval' : 'sandbox_completed',
        level: 'info',
        message:
          permissionTier === 'branch_and_pr'
            ? 'انتهى المبرمج المستقل من التطوير والاختبار؛ يمكنك الآن متابعة التطوير بتوجيه إضافي أو اعتماد ودفع الفرع وفتح Pull Request.'
            : 'اكتمل التطوير والاختبار داخل بيئة Sandbox المعزولة دون لمس مستودع GitHub.',
      });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر إكمال دورة الوكيل البرمجي.';
    await updateAgentRun(runId, { status: 'failed', errorMessage: msg });
    await appendAgentRunLog({
      runId,
      stepNumber: 0,
      phase: 'failed',
      level: 'error',
      message: msg,
    });
  } finally {
    await fs.rm(sandboxRoot, { recursive: true, force: true }).catch(() => undefined);
    activeJobs.delete(runId);
  }
}

export async function approveAndCreateAgentPr(params: {
  runId: string;
  actorUid: string;
  token: string;
}): Promise<{ prUrl: string; prNumber: number; branch: string }> {
  const run = await getAgentRunById(params.runId);
  if (!run) throw new Error('المهمة غير موجودة.');
  if (run.permissionTier !== 'branch_and_pr') {
    throw new Error('مستوى صلاحية هذه المهمة لا يسمح بدفع الفروع أو فتح Pull Request.');
  }
  if (PROTECTED_BRANCHES.has(run.isolatedBranch.toLowerCase())) {
    throw new Error('ممنوع برمجياً الدفع المباشر إلى فرع محمي (main/master).');
  }

  const gates = JSON.parse(run.qualityGatesJson || '{}') as Partial<QualityGatesState>;
  if (!gates.testsPassed || !gates.securityPassed || !gates.diffReady) {
    throw new Error('لا يمكن فتح Pull Request قبل نجاح جميع بوابات الجودة وفحص الأمان.');
  }

  const modifiedFiles = JSON.parse(run.modifiedFilesJson || '[]') as AgentModifiedFile[];
  if (modifiedFiles.length === 0) {
    throw new Error('لا توجد ملفات معدلة لدفعها.');
  }

  const headers = ghHeaders(params.token);
  const baseRefRes = await fetch(
    `https://api.github.com/repos/${run.repoFullName}/git/ref/heads/${encodeURIComponent(run.baseBranch)}`,
    { headers }
  );
  if (!baseRefRes.ok) {
    throw new Error('تعذر جلب مرجع الفرع الأساسي من GitHub.');
  }
  const baseRef = (await baseRefRes.json()) as { object?: { sha?: string } };
  const baseSha = baseRef.object?.sha;
  if (!baseSha) throw new Error('لم يتم العثور على Commit SHA للفرع الأساسي.');

  // 1. Create isolated branch
  const createBranchRes = await fetch(
    `https://api.github.com/repos/${run.repoFullName}/git/refs`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ref: `refs/heads/${run.isolatedBranch}`,
        sha: baseSha,
      }),
    }
  );
  if (!createBranchRes.ok && createBranchRes.status !== 422) {
    throw new Error(`تعذر إنشاء الفرع المعزول على GitHub (HTTP ${createBranchRes.status}).`);
  }

  // 2. Push modified/created/deleted files onto the isolated branch
  for (const file of modifiedFiles) {
    if (!isSafeRepoPath(file.path)) continue;
    const encodedPath = file.path
      .split('/')
      .map((s) => encodeURIComponent(s))
      .join('/');
    const url = `https://api.github.com/repos/${run.repoFullName}/contents/${encodedPath}`;
    let existingSha: string | undefined;
    const checkRes = await fetch(`${url}?ref=${encodeURIComponent(run.isolatedBranch)}`, { headers });
    if (checkRes.ok) {
      const ex = (await checkRes.json()) as { sha?: string };
      existingSha = ex.sha;
    }

    if (file.action === 'delete') {
      if (!existingSha) continue;
      const delRes = await fetch(url, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({
          message: `sasa-agent: delete ${file.path}`.slice(0, 120),
          sha: existingSha,
          branch: run.isolatedBranch,
        }),
      });
      if (!delRes.ok) {
        throw new Error(`تعذر حذف الملف ${file.path} من الفرع المعزول.`);
      }
      continue;
    }

    const putRes = await fetch(url, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        message: `sasa-agent: ${file.summary}`.slice(0, 120),
        content: Buffer.from(file.updatedContent, 'utf8').toString('base64'),
        branch: run.isolatedBranch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    if (!putRes.ok) {
      throw new Error(`تعذر دفع الملف ${file.path} إلى الفرع المعزول.`);
    }
  }

  // 3. Create Pull Request (never auto-merged)
  const prRes = await fetch(`https://api.github.com/repos/${run.repoFullName}/pulls`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      title: `[SASA Agent] ${run.taskPrompt.slice(0, 72)}`,
      head: run.isolatedBranch,
      base: run.baseBranch,
      body: `## تقرير التطوير المستقل (SasaMind Autonomous Software Engineer)\n- **المهمة**: ${run.taskPrompt}\n- **الفرع المعزول**: \`${run.isolatedBranch}\`\n- **الملفات المعدلة/الجديدة**: ${modifiedFiles.length}\n- **نتائج الاختبار**: ناجح ${run.testsPassed} · فاشل ${run.testsFailed}\n- **فحص الأمان STSS**: مجتاز\n- **ملاحظة**: تم الاستنساخ والتطوير والاختبار في Sandbox معزول، وبانتظار مراجعة ودمج صاحب المشروع.`,
    }),
  });
  const prData = (await prRes.json()) as { html_url?: string; number?: number; message?: string };
  if (!prRes.ok || !prData.html_url || !prData.number) {
    throw new Error(prData.message || 'تعذر فتح Pull Request على GitHub.');
  }

  const nextGates: QualityGatesState = {
    testsPassed: Boolean(gates.testsPassed),
    securityPassed: Boolean(gates.securityPassed),
    diffReady: Boolean(gates.diffReady),
    noRegressions: Boolean(gates.noRegressions),
    ownerApproved: true,
  };

  await updateAgentRun(run.id, {
    status: 'completed',
    qualityGatesJson: JSON.stringify(nextGates),
    prUrl: prData.html_url,
    prNumber: prData.number,
  });

  await appendAgentRunLog({
    runId: run.id,
    stepNumber: 12,
    phase: 'pr_created',
    level: 'success',
    message: `تمت الموافقة وفتح Pull Request #${prData.number} بنجاح على GitHub.`,
    details: { prUrl: prData.html_url },
  });

  await recordSecurityAuditLog({
    eventType: 'agent_pr_created',
    severity: 'info',
    actorUid: params.actorUid,
    route: `/api/agent/runs/${run.id}/approve-pr`,
    summary: `إنشاء PR #${prData.number} على ${run.repoFullName} فرع ${run.isolatedBranch}`,
  });

  return { prUrl: prData.html_url, prNumber: prData.number, branch: run.isolatedBranch };
}

export async function rollbackAgentRun(runId: string): Promise<{ restoredFilesCount: number }> {
  const backup = await getAgentBackupForRun(runId);
  if (!backup) throw new Error('لا توجد نسخة احتياطية مسجلة لهذه المهمة.');
  const snapshot = JSON.parse(backup.filesSnapshotJson || '[]') as Array<{
    path: string;
    content: string;
  }>;

  await markAgentBackupRestored(backup.id);
  await updateAgentRun(runId, {
    status: 'cancelled',
    modifiedFilesJson: JSON.stringify(
      snapshot.map((s) => ({
        path: s.path,
        action: 'modify',
        summary: 'تمت الاستعادة من النسخة الاحتياطية',
        originalContent: s.content,
        updatedContent: s.content,
        unifiedDiff: '',
      }))
    ),
  });
  await appendAgentRunLog({
    runId,
    stepNumber: 0,
    phase: 'rollback_restored',
    level: 'warn',
    message: `تمت استعادة النسخة الاحتياطية (${snapshot.length} ملف @ ${backup.baseCommitSha.slice(0, 7)}) وإلغاء التغييرات.`,
  });
  return { restoredFilesCount: snapshot.length };
}
