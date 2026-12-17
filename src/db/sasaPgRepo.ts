import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  agentBackups,
  agentLessons,
  agentRunLogs,
  agentRuns,
  benchmarkRuns,
  conversations,
  creations,
  developerProfiles,
  enterpriseBots,
  enterpriseDocs,
  ragDocuments,
  securityAuditLogs,
  userMemoryItems,
  userPlugins,
  users,
  walletSubscriptions,
} from './schema.ts';
import crypto from 'node:crypto';

export interface DbPlugin {
  id: string;
  pluginId: string;
  name: string;
  description: string;
  category: string;
  kind: 'builtin' | 'custom_prompt' | 'webhook';
  endpointUrl?: string;
  promptTemplate?: string;
  enabled: boolean;
  createdAt: number;
}

export interface DbEnterpriseDoc {
  id: string;
  botId: string;
  title: string;
  mimeType: string;
  contentText: string;
  charCount: number;
  createdAt: number;
}

export interface DbEnterpriseBot {
  id: string;
  name: string;
  companyName: string;
  systemTone: string;
  welcomeMessage: string;
  strictGrounding: boolean;
  docs: DbEnterpriseDoc[];
  createdAt: number;
  updatedAt: number;
}

export interface DbAppFile {
  path: string;
  language: string;
  content: string;
}

export interface DbMemoryItem {
  id: string;
  key: string;
  value: string;
  updatedAt: number;
}

export interface DbUser {
  id: string;
  dbId: number;
  name: string;
  role: 'developer' | 'user';
  email?: string;
  notes?: string;
  memoryItems: DbMemoryItem[];
  visitCount: number;
  createdAt: number;
  lastActiveAt: number;
}

export interface DbDeveloperProfile {
  developerName: string;
  developerEmail: string;
  developerRole: string;
  developerBio: string;
  updatedAt: number;
}

export interface DbMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  thoughts?: string;
  sources?: Array<{ title: string; uri: string }>;
  generatedMedia?: Record<string, unknown>;
  createdAt: number;
  error?: boolean;
}

export interface DbConversation {
  id: string;
  userId: string;
  mode: 'qa' | 'code';
  title: string;
  messages: DbMessage[];
  updatedAt: number;
}

export interface DbCreation {
  id: string;
  userId: string;
  type: 'image' | 'video' | 'code' | 'audio' | 'app';
  title: string;
  prompt: string;
  dataUrl?: string;
  mimeType?: string;
  code?: string;
  language?: string;
  files?: DbAppFile[];
  lyrics?: string;
  aspectRatio?: string;
  duration?: string;
  resolution?: string;
  createdAt: number;
}

const DEFAULT_DEV_PROFILE: DbDeveloperProfile = {
  developerName: 'المطور صاصا',
  developerEmail: 'sasamo123.1@gmail.com',
  developerRole: 'مطور ومبتكر منصة صاصا للذكاء الاصطناعي',
  developerBio:
    'مطور ومؤسس برنامج صاصا الشامل لبناء التطبيقات التفاعلية وتشغيل الأكواد الحي وإنتاج الوسائط وحفظ ذاكرة المستخدمين في PostgreSQL.',
  updatedAt: Date.now(),
};

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getDeveloperProfile(): Promise<DbDeveloperProfile> {
  try {
    const rows = await db.select().from(developerProfiles).limit(1);
    if (rows.length > 0) {
      const r = rows[0];
      return {
        developerName: r.developerName,
        developerEmail: r.developerEmail,
        developerRole: r.developerRole,
        developerBio: r.developerBio,
        updatedAt: r.updatedAt,
      };
    }
    const now = Date.now();
    const inserted = await db
      .insert(developerProfiles)
      .values({
        developerName: DEFAULT_DEV_PROFILE.developerName,
        developerEmail: DEFAULT_DEV_PROFILE.developerEmail,
        developerRole: DEFAULT_DEV_PROFILE.developerRole,
        developerBio: DEFAULT_DEV_PROFILE.developerBio,
        updatedAt: now,
      })
      .returning();
    const r = inserted[0];
    return {
      developerName: r.developerName,
      developerEmail: r.developerEmail,
      developerRole: r.developerRole,
      developerBio: r.developerBio,
      updatedAt: r.updatedAt,
    };
  } catch (error) {
    console.error('Failed to get developer profile:', error);
    return DEFAULT_DEV_PROFILE;
  }
}

export async function updateDeveloperProfile(
  patch: Partial<DbDeveloperProfile>
): Promise<DbDeveloperProfile> {
  try {
    const current = await getDeveloperProfile();
    const next: DbDeveloperProfile = {
      developerName: (patch.developerName ?? current.developerName).trim() || 'المطور صاصا',
      developerEmail: (patch.developerEmail ?? current.developerEmail).trim(),
      developerRole: (patch.developerRole ?? current.developerRole).trim(),
      developerBio: (patch.developerBio ?? current.developerBio).trim(),
      updatedAt: Date.now(),
    };
    const existing = await db.select().from(developerProfiles).limit(1);
    if (existing.length > 0) {
      await db
        .update(developerProfiles)
        .set(next)
        .where(eq(developerProfiles.id, existing[0].id));
    } else {
      await db.insert(developerProfiles).values(next);
    }
    return next;
  } catch (error) {
    console.error('Failed to update developer profile:', error);
    throw new Error('تعذر تحديث بيانات المطوّر في قاعدة البيانات.', { cause: error });
  }
}

async function hydrateUserRow(row: typeof users.$inferSelect): Promise<DbUser> {
  const memRows = await db
    .select()
    .from(userMemoryItems)
    .where(eq(userMemoryItems.userId, row.id))
    .orderBy(desc(userMemoryItems.updatedAt));

  return {
    id: row.uid,
    dbId: row.id,
    name: row.name,
    role: row.role === 'developer' ? 'developer' : 'user',
    email: row.email || undefined,
    notes: row.notes || '',
    memoryItems: memRows.map((m) => ({
      id: String(m.id),
      key: m.factKey,
      value: m.factValue,
      updatedAt: m.updatedAt,
    })),
    visitCount: row.visitCount,
    createdAt: row.createdAt,
    lastActiveAt: row.lastActiveAt,
  };
}

export async function getUserByUid(uid: string): Promise<DbUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (rows.length === 0) return null;
    return await hydrateUserRow(rows[0]);
  } catch (error) {
    console.error('Database user lookup failed:', error);
    throw new Error('تعذر قراءة بيانات المستخدم.', { cause: error });
  }
}

export async function syncFirebaseUserSession(params: {
  uid: string;
  email?: string;
  name?: string;
  incrementVisit?: boolean;
}): Promise<{ user: DbUser; previousLastActiveAt: number; daysAway: number }> {
  try {
    const now = Date.now();
    const cleanEmail = params.email?.trim().toLowerCase() || undefined;
    const cleanName =
      params.name?.trim() || (cleanEmail ? cleanEmail.split('@')[0] : 'مستخدم صاصا');

    const devProfile = await getDeveloperProfile();
    const isDeveloper =
      Boolean(cleanEmail) &&
      cleanEmail === devProfile.developerEmail.trim().toLowerCase();

    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    const previousLastActiveAt =
      existing.length > 0 ? existing[0].lastActiveAt : now;
    const daysAway =
      existing.length > 0
        ? Math.max(0, Math.floor((now - previousLastActiveAt) / (1000 * 60 * 60 * 24)))
        : 0;

    const nextVisitCount =
      existing.length > 0
        ? existing[0].visitCount + (params.incrementVisit !== false ? 1 : 0)
        : 1;

    const upserted = await db
      .insert(users)
      .values({
        uid: params.uid,
        name: cleanName,
        email: cleanEmail ?? null,
        role: isDeveloper ? 'developer' : 'user',
        notes: isDeveloper ? 'مطور ومؤسس المنصة' : '',
        visitCount: 1,
        createdAt: now,
        lastActiveAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail ?? (existing[0]?.email ?? null),
          name: existing[0]?.name || cleanName,
          role: isDeveloper ? 'developer' : existing[0]?.role || 'user',
          visitCount: nextVisitCount,
          lastActiveAt: now,
        },
      })
      .returning();

    const hydrated = await hydrateUserRow(upserted[0]);
    return { user: hydrated, previousLastActiveAt, daysAway };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('تعذر مزامنة الحساب مع قاعدة البيانات.', { cause: error });
  }
}

export async function getUserWorkspaceData(uid: string): Promise<{
  user: DbUser | null;
  conversations: DbConversation[];
  creations: DbCreation[];
}> {
  try {
    const user = await getUserByUid(uid);
    if (!user) return { user: null, conversations: [], creations: [] };

    const [convRows, creationRows] = await Promise.all([
      db
        .select()
        .from(conversations)
        .where(eq(conversations.userId, user.dbId))
        .orderBy(desc(conversations.updatedAt)),
      db
        .select()
        .from(creations)
        .where(eq(creations.userId, user.dbId))
        .orderBy(desc(creations.createdAt)),
    ]);

    return {
      user,
      conversations: convRows.map((c) => ({
        id: c.id,
        userId: user.id,
        mode: c.mode === 'code' ? 'code' : 'qa',
        title: c.title,
        messages: safeParseJson<DbMessage[]>(c.messagesJson, []),
        updatedAt: c.updatedAt,
      })),
      creations: creationRows.map((cr) => ({
        id: cr.id,
        userId: user.id,
        type: cr.type as DbCreation['type'],
        title: cr.title,
        prompt: cr.prompt,
        dataUrl: cr.dataUrl || undefined,
        mimeType: cr.mimeType || undefined,
        code: cr.code || undefined,
        language: cr.language || undefined,
        files: cr.filesJson ? safeParseJson<DbAppFile[]>(cr.filesJson, []) : undefined,
        lyrics: cr.lyrics || undefined,
        aspectRatio: cr.aspectRatio || undefined,
        duration: cr.duration || undefined,
        resolution: cr.resolution || undefined,
        createdAt: cr.createdAt,
      })),
    };
  } catch (error) {
    console.error('Failed to load workspace data:', error);
    throw new Error('تعذر تحميل بيانات مساحة العمل.', { cause: error });
  }
}

export async function upsertUserMemoryFact(
  uid: string,
  key: string,
  value: string
): Promise<DbUser | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return null;
    const userRow = userRows[0];

    const cleanKey = key.trim().slice(0, 60);
    const cleanVal = value.trim().slice(0, 300);
    if (!cleanKey || !cleanVal) return await hydrateUserRow(userRow);

    const existingFacts = await db
      .select()
      .from(userMemoryItems)
      .where(eq(userMemoryItems.userId, userRow.id));

    const match = existingFacts.find(
      (f) => f.factKey.trim().toLowerCase() === cleanKey.toLowerCase()
    );
    const now = Date.now();

    if (match) {
      await db
        .update(userMemoryItems)
        .set({ factValue: cleanVal, updatedAt: now })
        .where(eq(userMemoryItems.id, match.id));
    } else {
      await db.insert(userMemoryItems).values({
        userId: userRow.id,
        factKey: cleanKey,
        factValue: cleanVal,
        updatedAt: now,
      });
    }

    await db.update(users).set({ lastActiveAt: now }).where(eq(users.id, userRow.id));
    return await hydrateUserRow(userRow);
  } catch (error) {
    console.error('Failed to save memory fact:', error);
    throw new Error('تعذر حفظ المعلومة في الذاكرة الدائمة.', { cause: error });
  }
}

export async function deleteUserMemoryFact(
  uid: string,
  factId: string
): Promise<DbUser | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return null;
    const userRow = userRows[0];
    const numericId = Number(factId);
    if (Number.isInteger(numericId) && numericId > 0) {
      await db
        .delete(userMemoryItems)
        .where(
          and(
            eq(userMemoryItems.id, numericId),
            eq(userMemoryItems.userId, userRow.id)
          )
        );
    }
    return await hydrateUserRow(userRow);
  } catch (error) {
    console.error('Failed to delete memory fact:', error);
    throw new Error('تعذر حذف المعلومة.', { cause: error });
  }
}

export async function updateUserDetails(
  uid: string,
  patch: { name?: string; notes?: string }
): Promise<DbUser | null> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return null;
    const current = userRows[0];
    const updated = await db
      .update(users)
      .set({
        name: patch.name?.trim() || current.name,
        notes: typeof patch.notes === 'string' ? patch.notes.trim() : current.notes,
      })
      .where(eq(users.id, current.id))
      .returning();
    return await hydrateUserRow(updated[0]);
  } catch (error) {
    console.error('Failed to update user details:', error);
    throw new Error('تعذر تحديث بيانات المستخدم.', { cause: error });
  }
}

export async function saveConversationRecord(
  uid: string,
  conv: DbConversation
): Promise<void> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return;
    const userRow = userRows[0];

    const sanitizedMessages: DbMessage[] = (conv.messages || []).map((m) => {
      const cleanMedia = m.generatedMedia
        ? {
            ...m.generatedMedia,
            inlineDataUrl: undefined,
          }
        : undefined;
      return {
        id: m.id,
        role: m.role,
        text: (m.text || '').slice(0, 60_000),
        thoughts: m.thoughts ? m.thoughts.slice(0, 20_000) : undefined,
        sources: m.sources,
        generatedMedia: cleanMedia,
        createdAt: m.createdAt,
        error: m.error,
      };
    });

    const now = Date.now();
    const recordValues = {
      id: conv.id,
      userId: userRow.id,
      mode: conv.mode === 'code' ? 'code' : 'qa',
      title: (conv.title || 'محادثة جديدة').slice(0, 100),
      messagesJson: JSON.stringify(sanitizedMessages),
      updatedAt: conv.updatedAt || now,
    };

    const existingConv = await db
      .select({ userId: conversations.userId })
      .from(conversations)
      .where(eq(conversations.id, conv.id))
      .limit(1);

    if (existingConv.length > 0 && existingConv[0].userId !== userRow.id) {
      throw new Error('غير مصرح بتعديل هذه المحادثة.');
    }

    await db
      .insert(conversations)
      .values(recordValues)
      .onConflictDoUpdate({
        target: conversations.id,
        set: {
          mode: recordValues.mode,
          title: recordValues.title,
          messagesJson: recordValues.messagesJson,
          updatedAt: recordValues.updatedAt,
        },
      });

    await db.update(users).set({ lastActiveAt: now }).where(eq(users.id, userRow.id));
  } catch (error) {
    console.error('Failed to save conversation:', error);
    throw new Error('تعذر حفظ المحادثة في PostgreSQL.', { cause: error });
  }
}

export async function deleteConversationRecord(
  uid: string,
  conversationId: string,
  isDeveloper = false
): Promise<void> {
  try {
    if (isDeveloper) {
      await db.delete(conversations).where(eq(conversations.id, conversationId));
      return;
    }
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return;
    await db
      .delete(conversations)
      .where(
        and(
          eq(conversations.id, conversationId),
          eq(conversations.userId, userRows[0].id)
        )
      );
  } catch (error) {
    console.error('Failed to delete conversation:', error);
    throw new Error('تعذر حذف المحادثة.', { cause: error });
  }
}

export async function saveCreationRecord(
  uid: string,
  creation: DbCreation
): Promise<void> {
  try {
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return;
    const userRow = userRows[0];

    const safeDataUrl =
      creation.dataUrl && creation.dataUrl.length <= 900_000 ? creation.dataUrl : null;
    const now = Date.now();

    const existing = await db
      .select({ userId: creations.userId })
      .from(creations)
      .where(eq(creations.id, creation.id))
      .limit(1);

    if (existing.length > 0 && existing[0].userId !== userRow.id) {
      throw new Error('غير مصرح بتعديل هذا المشروع.');
    }

    const rowData = {
      id: creation.id,
      userId: userRow.id,
      type: creation.type,
      title: (creation.title || 'مشروع بدون عنوان').slice(0, 120),
      prompt: (creation.prompt || '').slice(0, 8000),
      dataUrl: safeDataUrl,
      mimeType: creation.mimeType || null,
      code: creation.code ? creation.code.slice(0, 250_000) : null,
      language: creation.language || null,
      filesJson: creation.files ? JSON.stringify(creation.files) : null,
      lyrics: creation.lyrics || null,
      aspectRatio: creation.aspectRatio || null,
      duration: creation.duration || null,
      resolution: creation.resolution || null,
      createdAt: creation.createdAt || now,
    };

    await db
      .insert(creations)
      .values(rowData)
      .onConflictDoUpdate({
        target: creations.id,
        set: {
          title: rowData.title,
          prompt: rowData.prompt,
          dataUrl: rowData.dataUrl,
          mimeType: rowData.mimeType,
          code: rowData.code,
          language: rowData.language,
          filesJson: rowData.filesJson,
          lyrics: rowData.lyrics,
        },
      });

    await db.update(users).set({ lastActiveAt: now }).where(eq(users.id, userRow.id));
  } catch (error) {
    console.error('Failed to save creation:', error);
    throw new Error('تعذر حفظ المشروع في PostgreSQL.', { cause: error });
  }
}

export async function deleteCreationRecord(
  uid: string,
  creationId: string,
  isDeveloper = false
): Promise<void> {
  try {
    if (isDeveloper) {
      await db.delete(creations).where(eq(creations.id, creationId));
      return;
    }
    const userRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (userRows.length === 0) return;
    await db
      .delete(creations)
      .where(
        and(eq(creations.id, creationId), eq(creations.userId, userRows[0].id))
      );
  } catch (error) {
    console.error('Failed to delete creation:', error);
    throw new Error('تعذر حذف المشروع.', { cause: error });
  }
}

export async function getDatabaseSnapshotForUser(uid: string) {
  try {
    const devProfile = await getDeveloperProfile();
    const callerRows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    const caller = callerRows[0];
    const isDeveloper =
      caller?.role === 'developer' ||
      (caller?.email || '').toLowerCase() === devProfile.developerEmail.toLowerCase();

    const userRows = isDeveloper
      ? await db.select().from(users).orderBy(desc(users.lastActiveAt))
      : caller
        ? [caller]
        : [];

    const hydratedUsers = await Promise.all(userRows.map(hydrateUserRow));
    const dbIdToUid = new Map<number, string>(hydratedUsers.map((u) => [u.dbId, u.id]));

    const convRows = isDeveloper
      ? await db.select().from(conversations).orderBy(desc(conversations.updatedAt))
      : caller
        ? await db
            .select()
            .from(conversations)
            .where(eq(conversations.userId, caller.id))
            .orderBy(desc(conversations.updatedAt))
        : [];

    const creationRows = isDeveloper
      ? await db.select().from(creations).orderBy(desc(creations.createdAt))
      : caller
        ? await db
            .select()
            .from(creations)
            .where(eq(creations.userId, caller.id))
            .orderBy(desc(creations.createdAt))
        : [];

    return {
      developerProfile: devProfile,
      users: hydratedUsers,
      conversations: convRows.map((c) => {
        const msgs = safeParseJson<DbMessage[]>(c.messagesJson, []);
        return {
          id: c.id,
          userId: dbIdToUid.get(c.userId) || uid,
          mode: (c.mode === 'code' ? 'code' : 'qa') as 'qa' | 'code',
          title: c.title,
          messages: msgs,
          messageCount: msgs.length,
          updatedAt: c.updatedAt,
        };
      }),
      creations: creationRows.map((cr) => ({
        id: cr.id,
        userId: dbIdToUid.get(cr.userId) || uid,
        type: cr.type as DbCreation['type'],
        title: cr.title,
        prompt: cr.prompt,
        dataUrl: cr.dataUrl || undefined,
        mimeType: cr.mimeType || undefined,
        code: cr.code || undefined,
        language: cr.language || undefined,
        files: cr.filesJson ? safeParseJson<DbAppFile[]>(cr.filesJson, []) : undefined,
        lyrics: cr.lyrics || undefined,
        aspectRatio: cr.aspectRatio || undefined,
        duration: cr.duration || undefined,
        resolution: cr.resolution || undefined,
        createdAt: cr.createdAt,
      })),
    };
  } catch (error) {
    console.error('Failed to load database snapshot:', error);
    throw new Error('تعذر قراءة جدول البيانات من PostgreSQL.', { cause: error });
  }
}

async function ensureUserRowByUid(uid: string): Promise<typeof users.$inferSelect | null> {
  const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (rows.length > 0) return rows[0];
  return null;
}

export async function listUserPlugins(uid: string): Promise<DbPlugin[]> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return [];
    const rows = await db
      .select()
      .from(userPlugins)
      .where(eq(userPlugins.userId, userRow.id))
      .orderBy(desc(userPlugins.createdAt));

    return rows.map((r) => ({
      id: r.id,
      pluginId: r.pluginId,
      name: r.name,
      description: r.description,
      category: r.category,
      kind: (r.kind === 'custom_prompt' || r.kind === 'webhook' ? r.kind : 'builtin') as DbPlugin['kind'],
      endpointUrl: r.endpointUrl || undefined,
      promptTemplate: r.promptTemplate || undefined,
      enabled: r.enabled,
      createdAt: r.createdAt,
    }));
  } catch (error) {
    console.error('Failed to list user plugins:', error);
    throw new Error('تعذر تحميل الإضافات المثبتة.', { cause: error });
  }
}

export async function installUserPlugin(
  uid: string,
  plugin: Omit<DbPlugin, 'id' | 'createdAt'> & { id?: string }
): Promise<DbPlugin[]> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) {
      throw new Error('يرجى مزامنة الحساب أولاً.');
    }

    const existing = await db
      .select()
      .from(userPlugins)
      .where(and(eq(userPlugins.userId, userRow.id), eq(userPlugins.pluginId, plugin.pluginId)))
      .limit(1);

    const now = Date.now();
    if (existing.length > 0) {
      await db
        .update(userPlugins)
        .set({
          name: plugin.name.trim().slice(0, 80),
          description: plugin.description.trim().slice(0, 400),
          category: plugin.category.trim().slice(0, 40),
          kind: plugin.kind,
          endpointUrl: plugin.endpointUrl || null,
          promptTemplate: plugin.promptTemplate || null,
          enabled: plugin.enabled,
        })
        .where(and(eq(userPlugins.id, existing[0].id), eq(userPlugins.userId, userRow.id)));
    } else {
      await db.insert(userPlugins).values({
        id: plugin.id || crypto.randomUUID(),
        userId: userRow.id,
        pluginId: plugin.pluginId.trim().slice(0, 80),
        name: plugin.name.trim().slice(0, 80),
        description: plugin.description.trim().slice(0, 400),
        category: plugin.category.trim().slice(0, 40),
        kind: plugin.kind,
        endpointUrl: plugin.endpointUrl || null,
        promptTemplate: plugin.promptTemplate || null,
        enabled: plugin.enabled,
        createdAt: now,
      });
    }
    return await listUserPlugins(uid);
  } catch (error) {
    console.error('Failed to install user plugin:', error);
    throw new Error(error instanceof Error ? error.message : 'تعذر تثبيت الإضافة.', { cause: error });
  }
}

export async function toggleUserPlugin(
  uid: string,
  id: string,
  enabled: boolean
): Promise<DbPlugin[]> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return [];
    await db
      .update(userPlugins)
      .set({ enabled: Boolean(enabled) })
      .where(and(eq(userPlugins.id, id), eq(userPlugins.userId, userRow.id)));
    return await listUserPlugins(uid);
  } catch (error) {
    console.error('Failed to toggle plugin:', error);
    throw new Error('تعذر تحديث حالة الإضافة.', { cause: error });
  }
}

export async function deleteUserPlugin(uid: string, id: string): Promise<DbPlugin[]> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return [];
    await db
      .delete(userPlugins)
      .where(and(eq(userPlugins.id, id), eq(userPlugins.userId, userRow.id)));
    return await listUserPlugins(uid);
  } catch (error) {
    console.error('Failed to delete plugin:', error);
    throw new Error('تعذر إلغاء تثبيت الإضافة.', { cause: error });
  }
}

export async function listEnterpriseBots(uid: string): Promise<DbEnterpriseBot[]> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return [];
    const [botRows, docRows] = await Promise.all([
      db
        .select()
        .from(enterpriseBots)
        .where(eq(enterpriseBots.userId, userRow.id))
        .orderBy(desc(enterpriseBots.updatedAt)),
      db
        .select()
        .from(enterpriseDocs)
        .where(eq(enterpriseDocs.userId, userRow.id))
        .orderBy(desc(enterpriseDocs.createdAt)),
    ]);

    const docsByBot = new Map<string, DbEnterpriseDoc[]>();
    for (const d of docRows) {
      const list = docsByBot.get(d.botId) || [];
      list.push({
        id: d.id,
        botId: d.botId,
        title: d.title,
        mimeType: d.mimeType,
        contentText: d.contentText,
        charCount: d.charCount,
        createdAt: d.createdAt,
      });
      docsByBot.set(d.botId, list);
    }

    return botRows.map((b) => ({
      id: b.id,
      name: b.name,
      companyName: b.companyName,
      systemTone: b.systemTone,
      welcomeMessage: b.welcomeMessage,
      strictGrounding: b.strictGrounding,
      docs: docsByBot.get(b.id) || [],
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    }));
  } catch (error) {
    console.error('Failed to list enterprise bots:', error);
    throw new Error('تعذر تحميل المساعدين المخصصين للشركات.', { cause: error });
  }
}

export async function getEnterpriseBotById(
  uid: string,
  botId: string
): Promise<DbEnterpriseBot | null> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return null;
    const rows = await db
      .select()
      .from(enterpriseBots)
      .where(and(eq(enterpriseBots.id, botId), eq(enterpriseBots.userId, userRow.id)))
      .limit(1);
    if (rows.length === 0) return null;
    const b = rows[0];
    const docs = await db
      .select()
      .from(enterpriseDocs)
      .where(and(eq(enterpriseDocs.botId, b.id), eq(enterpriseDocs.userId, userRow.id)))
      .orderBy(desc(enterpriseDocs.createdAt));

    return {
      id: b.id,
      name: b.name,
      companyName: b.companyName,
      systemTone: b.systemTone,
      welcomeMessage: b.welcomeMessage,
      strictGrounding: b.strictGrounding,
      docs: docs.map((d) => ({
        id: d.id,
        botId: d.botId,
        title: d.title,
        mimeType: d.mimeType,
        contentText: d.contentText,
        charCount: d.charCount,
        createdAt: d.createdAt,
      })),
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    };
  } catch (error) {
    console.error('Failed to get enterprise bot:', error);
    throw new Error('تعذر قراءة بيانات مساعد الشركة.', { cause: error });
  }
}

export async function upsertEnterpriseBot(
  uid: string,
  bot: {
    id?: string;
    name: string;
    companyName: string;
    systemTone: string;
    welcomeMessage: string;
    strictGrounding?: boolean;
  }
): Promise<DbEnterpriseBot> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) {
      throw new Error('يرجى مزامنة الحساب أولاً.');
    }
    const now = Date.now();
    const targetId = bot.id?.trim() || crypto.randomUUID();
    const existing = await db
      .select()
      .from(enterpriseBots)
      .where(eq(enterpriseBots.id, targetId))
      .limit(1);

    if (existing.length > 0 && existing[0].userId !== userRow.id) {
      throw new Error('غير مصرح بتعديل هذا المساعد.');
    }

    const rowData = {
      id: targetId,
      userId: userRow.id,
      name: (bot.name || 'مساعد خدمة العملاء').trim().slice(0, 80),
      companyName: (bot.companyName || 'شركتي').trim().slice(0, 80),
      systemTone: (bot.systemTone || 'احترافي وودود ودقيق').trim().slice(0, 400),
      welcomeMessage: (bot.welcomeMessage || 'مرحباً بك! كيف يمكنني مساعدتك اليوم؟')
        .trim()
        .slice(0, 400),
      strictGrounding: bot.strictGrounding !== false,
      createdAt: existing[0]?.createdAt || now,
      updatedAt: now,
    };

    await db
      .insert(enterpriseBots)
      .values(rowData)
      .onConflictDoUpdate({
        target: enterpriseBots.id,
        set: {
          name: rowData.name,
          companyName: rowData.companyName,
          systemTone: rowData.systemTone,
          welcomeMessage: rowData.welcomeMessage,
          strictGrounding: rowData.strictGrounding,
          updatedAt: rowData.updatedAt,
        },
      });

    const hydrated = await getEnterpriseBotById(uid, targetId);
    if (!hydrated) throw new Error('تعذر حفظ المساعد المخصص.');
    return hydrated;
  } catch (error) {
    console.error('Failed to upsert enterprise bot:', error);
    throw new Error(error instanceof Error ? error.message : 'تعذر حفظ مساعد الشركة.', {
      cause: error,
    });
  }
}

export async function deleteEnterpriseBot(uid: string, botId: string): Promise<void> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return;
    await db
      .delete(enterpriseBots)
      .where(and(eq(enterpriseBots.id, botId), eq(enterpriseBots.userId, userRow.id)));
  } catch (error) {
    console.error('Failed to delete enterprise bot:', error);
    throw new Error('تعذر حذف مساعد الشركة.', { cause: error });
  }
}

export async function addEnterpriseDoc(
  uid: string,
  botId: string,
  doc: { title: string; mimeType: string; contentText: string }
): Promise<DbEnterpriseBot> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) throw new Error('يرجى مزامنة الحساب أولاً.');

    const botRows = await db
      .select()
      .from(enterpriseBots)
      .where(and(eq(enterpriseBots.id, botId), eq(enterpriseBots.userId, userRow.id)))
      .limit(1);
    if (botRows.length === 0) {
      throw new Error('المساعد المطلوب غير موجود أو غير مصرح بالوصول إليه.');
    }

    const cleanText = doc.contentText.trim().slice(0, 120_000);
    if (!cleanText) {
      throw new Error('محتوى الملف فارغ.');
    }

    const now = Date.now();
    await db.insert(enterpriseDocs).values({
      id: crypto.randomUUID(),
      botId,
      userId: userRow.id,
      title: (doc.title || 'مستند شركة').trim().slice(0, 140),
      mimeType: (doc.mimeType || 'text/plain').slice(0, 80),
      contentText: cleanText,
      charCount: cleanText.length,
      createdAt: now,
    });

    await db
      .update(enterpriseBots)
      .set({ updatedAt: now })
      .where(and(eq(enterpriseBots.id, botId), eq(enterpriseBots.userId, userRow.id)));

    const hydrated = await getEnterpriseBotById(uid, botId);
    if (!hydrated) throw new Error('تعذر تحديث مستندات المساعد.');
    return hydrated;
  } catch (error) {
    console.error('Failed to add enterprise doc:', error);
    throw new Error(error instanceof Error ? error.message : 'تعذر إضافة مستند المعرفة.', {
      cause: error,
    });
  }
}

export async function deleteEnterpriseDoc(uid: string, docId: string): Promise<void> {
  try {
    const userRow = await ensureUserRowByUid(uid);
    if (!userRow) return;
    await db
      .delete(enterpriseDocs)
      .where(and(eq(enterpriseDocs.id, docId), eq(enterpriseDocs.userId, userRow.id)));
  } catch (error) {
    console.error('Failed to delete enterprise doc:', error);
    throw new Error('تعذر حذف المستند.', { cause: error });
  }
}

export interface DbWalletSubscription {
  id: string;
  userUid: string;
  userEmail?: string;
  planTier: 'pro_monthly' | 'pro_quarterly' | 'pro_yearly';
  walletProvider: string;
  recipientNumber: string;
  senderNumber: string;
  transactionRef: string;
  amountEgp: number;
  status: 'pending_review' | 'active' | 'rejected';
  notes: string;
  createdAt: number;
  activatedAt?: number;
  expiresAt?: number;
}

export interface DbRagChunk {
  id: string;
  title: string;
  sourceUrl?: string;
  publishedDate?: string;
  trustScore: number;
  chunkIndex: number;
  contentText: string;
  contentHash: string;
  keywords: string[];
  createdAt: number;
}

export interface DbSecurityAuditLog {
  id: number;
  eventType: string;
  severity: string;
  actorUid?: string;
  route: string;
  summary: string;
  metadataJson: string;
  createdAt: number;
}

export interface DbBenchmarkRunRecord {
  id: string;
  versionLabel: string;
  suiteType: string;
  totalCases: number;
  passedCases: number;
  accuracyPercent: number;
  hallucinationRate: number;
  avgLatencyMs: number;
  resultsJson: string;
  createdAt: number;
}

function mapWalletRow(r: typeof walletSubscriptions.$inferSelect): DbWalletSubscription {
  return {
    id: r.id,
    userUid: r.userUid,
    userEmail: r.userEmail || undefined,
    planTier: (r.planTier as DbWalletSubscription['planTier']) || 'pro_monthly',
    walletProvider: r.walletProvider,
    recipientNumber: r.recipientNumber,
    senderNumber: r.senderNumber,
    transactionRef: r.transactionRef,
    amountEgp: r.amountEgp,
    status: (r.status as DbWalletSubscription['status']) || 'pending_review',
    notes: r.notes,
    createdAt: r.createdAt,
    activatedAt: r.activatedAt || undefined,
    expiresAt: r.expiresAt || undefined,
  };
}

export async function submitOrangeCashSubscription(params: {
  userUid: string;
  userEmail?: string;
  planTier: 'pro_monthly' | 'pro_quarterly' | 'pro_yearly';
  senderNumber: string;
  transactionRef: string;
  amountEgp: number;
  notes?: string;
}): Promise<DbWalletSubscription> {
  const now = Date.now();
  const id = crypto.randomUUID();
  const inserted = await db
    .insert(walletSubscriptions)
    .values({
      id,
      userUid: params.userUid,
      userEmail: params.userEmail || null,
      planTier: params.planTier,
      walletProvider: 'orange_cash',
      recipientNumber: '01214899889',
      senderNumber: params.senderNumber,
      transactionRef: params.transactionRef,
      amountEgp: params.amountEgp,
      status: 'pending_review',
      notes: (params.notes || '').slice(0, 300),
      createdAt: now,
      activatedAt: null,
      expiresAt: null,
    })
    .returning();
  return mapWalletRow(inserted[0]);
}

export async function getUserWalletSubscriptions(
  userUid: string
): Promise<DbWalletSubscription[]> {
  try {
    const rows = await db
      .select()
      .from(walletSubscriptions)
      .where(eq(walletSubscriptions.userUid, userUid))
      .orderBy(desc(walletSubscriptions.createdAt));
    return rows.map(mapWalletRow);
  } catch {
    return [];
  }
}

export async function listAllWalletSubscriptions(): Promise<DbWalletSubscription[]> {
  try {
    const rows = await db
      .select()
      .from(walletSubscriptions)
      .orderBy(desc(walletSubscriptions.createdAt))
      .limit(100);
    return rows.map(mapWalletRow);
  } catch {
    return [];
  }
}

export async function reviewWalletSubscription(params: {
  subscriptionId: string;
  decision: 'active' | 'rejected';
  notes?: string;
}): Promise<DbWalletSubscription | null> {
  const rows = await db
    .select()
    .from(walletSubscriptions)
    .where(eq(walletSubscriptions.id, params.subscriptionId))
    .limit(1);
  if (rows.length === 0) return null;
  const sub = rows[0];
  const now = Date.now();
  const durationDays =
    sub.planTier === 'pro_yearly'
      ? 365
      : sub.planTier === 'pro_quarterly'
        ? 90
        : 30;
  const expiresAt =
    params.decision === 'active'
      ? now + durationDays * 24 * 60 * 60 * 1000
      : null;

  const updated = await db
    .update(walletSubscriptions)
    .set({
      status: params.decision,
      activatedAt: params.decision === 'active' ? now : null,
      expiresAt,
      notes: params.notes ? params.notes.slice(0, 300) : sub.notes,
    })
    .where(eq(walletSubscriptions.id, sub.id))
    .returning();
  return updated[0] ? mapWalletRow(updated[0]) : null;
}

export async function hasActiveProSubscription(userUid: string): Promise<{
  isPro: boolean;
  activeSub?: DbWalletSubscription;
}> {
  if (!userUid) return { isPro: false };
  const subs = await getUserWalletSubscriptions(userUid);
  const now = Date.now();
  const active = subs.find(
    (s) => s.status === 'active' && (!s.expiresAt || s.expiresAt > now)
  );
  return { isPro: Boolean(active), activeSub: active };
}

export async function listRagChunksForUser(userUid: string): Promise<DbRagChunk[]> {
  try {
    const rows = await db
      .select()
      .from(ragDocuments)
      .where(eq(ragDocuments.userUid, userUid))
      .orderBy(desc(ragDocuments.createdAt))
      .limit(250);
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      sourceUrl: r.sourceUrl || undefined,
      publishedDate: r.publishedDate || undefined,
      trustScore: r.trustScore,
      chunkIndex: r.chunkIndex,
      contentText: r.contentText,
      contentHash: r.contentHash,
      keywords: safeParseJson<string[]>(r.keywordsJson, []),
      createdAt: r.createdAt,
    }));
  } catch {
    return [];
  }
}

export async function ingestRagChunks(
  userUid: string,
  chunks: Array<{
    title: string;
    sourceUrl?: string;
    publishedDate?: string;
    trustScore: number;
    chunkIndex: number;
    contentText: string;
    contentHash: string;
    keywords: string[];
  }>
): Promise<{ inserted: number; skippedDuplicates: number }> {
  const existing = await listRagChunksForUser(userUid);
  const existingHashes = new Set(existing.map((e) => e.contentHash));
  let inserted = 0;
  let skippedDuplicates = 0;
  const now = Date.now();

  for (const ch of chunks) {
    if (existingHashes.has(ch.contentHash)) {
      skippedDuplicates++;
      continue;
    }
    existingHashes.add(ch.contentHash);
    await db.insert(ragDocuments).values({
      id: crypto.randomUUID(),
      userUid,
      title: ch.title.slice(0, 140),
      sourceUrl: ch.sourceUrl ? ch.sourceUrl.slice(0, 300) : null,
      publishedDate: ch.publishedDate ? ch.publishedDate.slice(0, 32) : null,
      trustScore: Math.max(10, Math.min(100, Math.round(ch.trustScore))),
      chunkIndex: ch.chunkIndex,
      contentText: ch.contentText.slice(0, 4000),
      contentHash: ch.contentHash,
      keywordsJson: JSON.stringify(ch.keywords.slice(0, 20)),
      createdAt: now + ch.chunkIndex,
    });
    inserted++;
  }

  return { inserted, skippedDuplicates };
}

export async function deleteRagChunk(userUid: string, chunkId: string): Promise<void> {
  await db
    .delete(ragDocuments)
    .where(and(eq(ragDocuments.id, chunkId), eq(ragDocuments.userUid, userUid)));
}

export async function recordSecurityAuditLog(params: {
  eventType: string;
  severity: 'info' | 'low' | 'medium' | 'high' | 'critical';
  actorUid?: string;
  route: string;
  summary: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(securityAuditLogs).values({
      eventType: params.eventType.slice(0, 60),
      severity: params.severity,
      actorUid: params.actorUid ? params.actorUid.slice(0, 120) : null,
      route: params.route.slice(0, 120),
      summary: params.summary.slice(0, 300),
      metadataJson: JSON.stringify(params.metadata || {}).slice(0, 4000),
      createdAt: Date.now(),
    });
  } catch (err) {
    console.error('Audit log write skipped:', err);
  }
}

export async function listSecurityAuditLogs(limit = 50): Promise<DbSecurityAuditLog[]> {
  try {
    const rows = await db
      .select()
      .from(securityAuditLogs)
      .orderBy(desc(securityAuditLogs.createdAt))
      .limit(Math.min(100, Math.max(5, limit)));
    return rows.map((r) => ({
      id: r.id,
      eventType: r.eventType,
      severity: r.severity,
      actorUid: r.actorUid || undefined,
      route: r.route,
      summary: r.summary,
      metadataJson: r.metadataJson,
      createdAt: r.createdAt,
    }));
  } catch {
    return [];
  }
}

export async function saveBenchmarkRunRecord(
  record: Omit<DbBenchmarkRunRecord, 'createdAt'> & { createdAt?: number }
): Promise<void> {
  await db.insert(benchmarkRuns).values({
    id: record.id,
    versionLabel: record.versionLabel.slice(0, 80),
    suiteType: record.suiteType.slice(0, 40),
    totalCases: record.totalCases,
    passedCases: record.passedCases,
    accuracyPercent: record.accuracyPercent,
    hallucinationRate: record.hallucinationRate,
    avgLatencyMs: record.avgLatencyMs,
    resultsJson: record.resultsJson.slice(0, 80_000),
    createdAt: record.createdAt || Date.now(),
  });
}

export async function listBenchmarkRuns(limit = 20): Promise<DbBenchmarkRunRecord[]> {
  try {
    const rows = await db
      .select()
      .from(benchmarkRuns)
      .orderBy(desc(benchmarkRuns.createdAt))
      .limit(Math.min(50, Math.max(1, limit)));
    return rows;
  } catch {
    return [];
  }
}

export type AgentPermissionTier = 'read_only' | 'sandbox_only' | 'branch_and_pr';
export type AgentRunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DbAgentRun {
  id: string;
  userUid: string;
  repoFullName: string;
  baseBranch: string;
  isolatedBranch: string;
  permissionTier: AgentPermissionTier;
  status: AgentRunStatus;
  currentStep: number;
  taskPrompt: string;
  planJson: string;
  analyzedFilesJson: string;
  modifiedFilesJson: string;
  testsPassed: number;
  testsFailed: number;
  securityFindingsJson: string;
  qualityGatesJson: string;
  tokenCount: number;
  estimatedCostUsd: string;
  prUrl: string | null;
  prNumber: number | null;
  errorMessage: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface DbAgentRunLog {
  id: number;
  runId: string;
  stepNumber: number;
  phase: string;
  level: string;
  message: string;
  detailsJson: string;
  createdAt: number;
}

export interface DbAgentBackup {
  id: string;
  runId: string;
  baseCommitSha: string;
  filesSnapshotJson: string;
  restoredAt: number | null;
  createdAt: number;
}

export interface DbAgentLesson {
  id: string;
  language: string;
  framework: string;
  patternSummary: string;
  fixStrategy: string;
  successCount: number;
  createdAt: number;
}

export async function createAgentRun(params: {
  id: string;
  userUid: string;
  repoFullName: string;
  baseBranch: string;
  isolatedBranch: string;
  permissionTier: AgentPermissionTier;
  taskPrompt: string;
}): Promise<DbAgentRun> {
  const now = Date.now();
  const rows = await db
    .insert(agentRuns)
    .values({
      id: params.id,
      userUid: params.userUid,
      repoFullName: params.repoFullName,
      baseBranch: params.baseBranch,
      isolatedBranch: params.isolatedBranch,
      permissionTier: params.permissionTier,
      status: 'queued',
      currentStep: 1,
      taskPrompt: params.taskPrompt.slice(0, 8000),
      planJson: '{}',
      analyzedFilesJson: '[]',
      modifiedFilesJson: '[]',
      testsPassed: 0,
      testsFailed: 0,
      securityFindingsJson: '[]',
      qualityGatesJson: '{}',
      tokenCount: 0,
      estimatedCostUsd: '0.0000',
      prUrl: null,
      prNumber: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  return rows[0] as DbAgentRun;
}

export async function updateAgentRun(
  runId: string,
  patch: Partial<Omit<DbAgentRun, 'id' | 'userUid' | 'createdAt'>>
): Promise<DbAgentRun | null> {
  const rows = await db
    .update(agentRuns)
    .set({ ...patch, updatedAt: Date.now() })
    .where(eq(agentRuns.id, runId))
    .returning();
  return (rows[0] as DbAgentRun) || null;
}

export async function getAgentRunById(runId: string): Promise<DbAgentRun | null> {
  const rows = await db.select().from(agentRuns).where(eq(agentRuns.id, runId)).limit(1);
  return (rows[0] as DbAgentRun) || null;
}

export async function listAgentRunsForUser(userUid: string, limit = 25): Promise<DbAgentRun[]> {
  try {
    const rows = await db
      .select()
      .from(agentRuns)
      .where(eq(agentRuns.userUid, userUid))
      .orderBy(desc(agentRuns.createdAt))
      .limit(Math.min(50, Math.max(1, limit)));
    return rows as DbAgentRun[];
  } catch {
    return [];
  }
}

export async function appendAgentRunLog(params: {
  runId: string;
  stepNumber: number;
  phase: string;
  level?: 'info' | 'warn' | 'error' | 'success';
  message: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  await db.insert(agentRunLogs).values({
    runId: params.runId,
    stepNumber: params.stepNumber,
    phase: params.phase.slice(0, 60),
    level: params.level || 'info',
    message: params.message.slice(0, 800),
    detailsJson: JSON.stringify(params.details || {}).slice(0, 8000),
    createdAt: Date.now(),
  });
}

export async function listAgentRunLogs(runId: string): Promise<DbAgentRunLog[]> {
  try {
    const rows = await db
      .select()
      .from(agentRunLogs)
      .where(eq(agentRunLogs.runId, runId))
      .orderBy(agentRunLogs.id)
      .limit(400);
    return rows as DbAgentRunLog[];
  } catch {
    return [];
  }
}

export async function saveAgentBackup(params: {
  runId: string;
  baseCommitSha: string;
  filesSnapshot: Array<{ path: string; content: string; sha?: string }>;
}): Promise<DbAgentBackup> {
  const rows = await db
    .insert(agentBackups)
    .values({
      id: crypto.randomUUID(),
      runId: params.runId,
      baseCommitSha: params.baseCommitSha,
      filesSnapshotJson: JSON.stringify(params.filesSnapshot).slice(0, 500_000),
      restoredAt: null,
      createdAt: Date.now(),
    })
    .returning();
  return rows[0] as DbAgentBackup;
}

export async function getAgentBackupForRun(runId: string): Promise<DbAgentBackup | null> {
  const rows = await db
    .select()
    .from(agentBackups)
    .where(eq(agentBackups.runId, runId))
    .orderBy(desc(agentBackups.createdAt))
    .limit(1);
  return (rows[0] as DbAgentBackup) || null;
}

export async function markAgentBackupRestored(backupId: string): Promise<void> {
  await db
    .update(agentBackups)
    .set({ restoredAt: Date.now() })
    .where(eq(agentBackups.id, backupId));
}

export async function recordAgentLesson(params: {
  language: string;
  framework: string;
  patternSummary: string;
  fixStrategy: string;
}): Promise<void> {
  const existing = await db
    .select()
    .from(agentLessons)
    .where(
      and(
        eq(agentLessons.language, params.language),
        eq(agentLessons.patternSummary, params.patternSummary.slice(0, 200))
      )
    )
    .limit(1);

  if (existing.length > 0) {
    await db
      .update(agentLessons)
      .set({ successCount: existing[0].successCount + 1 })
      .where(eq(agentLessons.id, existing[0].id));
    return;
  }

  await db.insert(agentLessons).values({
    id: crypto.randomUUID(),
    language: params.language.slice(0, 40),
    framework: params.framework.slice(0, 60),
    patternSummary: params.patternSummary.slice(0, 200),
    fixStrategy: params.fixStrategy.slice(0, 600),
    successCount: 1,
    createdAt: Date.now(),
  });
}

export async function listAgentLessons(limit = 20): Promise<DbAgentLesson[]> {
  try {
    const rows = await db
      .select()
      .from(agentLessons)
      .orderBy(desc(agentLessons.successCount), desc(agentLessons.createdAt))
      .limit(limit);
    return rows as DbAgentLesson[];
  } catch {
    return [];
  }
}

export async function exportHaBackupSnapshot() {
  const [devRows, subsRows, ragRows, runsRows, lessonsRows, auditRows] = await Promise.all([
    db.select().from(developerProfiles).limit(5),
    db.select().from(walletSubscriptions).orderBy(desc(walletSubscriptions.createdAt)).limit(50),
    db.select().from(ragDocuments).orderBy(desc(ragDocuments.createdAt)).limit(50),
    db.select().from(benchmarkRuns).orderBy(desc(benchmarkRuns.createdAt)).limit(20),
    db.select().from(agentLessons).orderBy(desc(agentLessons.createdAt)).limit(30),
    db.select().from(securityAuditLogs).orderBy(desc(securityAuditLogs.createdAt)).limit(30),
  ]);

  const payload = {
    exportedAt: Date.now(),
    counts: {
      developerProfiles: devRows.length,
      walletSubscriptions: subsRows.length,
      ragDocuments: ragRows.length,
      benchmarkRuns: runsRows.length,
      agentLessons: lessonsRows.length,
      securityAuditLogs: auditRows.length,
    },
    sampleChecksums: {
      subs: subsRows.map((s) => s.id),
      benchmarks: runsRows.map((b) => b.id),
    },
  };
  const serialized = JSON.stringify(payload);
  const sha256 = crypto.createHash('sha256').update(serialized).digest('hex');
  return { ...payload, sha256, bytes: Buffer.byteLength(serialized, 'utf8') };
}

