import {
  Conversation,
  InstalledPlugin,
  MediaAttachment,
  QueuedChatMessage,
  SavedCreation,
  ThemeAccent,
  ThemeMode,
  ThemeSettings,
} from '../types/sasa';
import { authFetch, getOptionalIdToken } from './firebase';

const CONVERSATIONS_KEY_PREFIX = 'sasa_conversations_v2_';
const LEGACY_CONVERSATIONS_KEY = 'sasa_conversations_v1';
const ACTIVE_USER_KEY = 'sasa_active_user_id_v1';
const THEME_KEY = 'sasa_theme_v1';
const THEME_SETTINGS_KEY = 'sasa_theme_settings_v2';
const LOCAL_PLUGINS_KEY = 'sasa_local_plugins_v1';
const PERSISTENT_QUEUE_KEY = 'sasa_persistent_queue_v1';
const PERSISTENT_QUEUE_PAUSED_KEY = 'sasa_persistent_queue_paused_v1';
const DB_NAME = 'sasa_studio_db';
const DB_VERSION = 2;
const CREATIONS_STORE = 'creations';
const MESSAGE_QUEUE_STORE = 'message_queue';

const VALID_MODES: ThemeMode[] = ['dark', 'light', 'auto'];
const VALID_ACCENTS: ThemeAccent[] = ['cobalt', 'emerald', 'violet', 'amber', 'rose'];

export function loadTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function loadThemeSettings(): ThemeSettings {
  try {
    const raw = localStorage.getItem(THEME_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemeSettings>;
      const mode = VALID_MODES.includes(parsed.mode as ThemeMode)
        ? (parsed.mode as ThemeMode)
        : 'dark';
      const accent = VALID_ACCENTS.includes(parsed.accent as ThemeAccent)
        ? (parsed.accent as ThemeAccent)
        : 'cobalt';
      return { mode, accent };
    }
    return { mode: loadTheme(), accent: 'cobalt' };
  } catch {
    return { mode: 'dark', accent: 'cobalt' };
  }
}

export function saveThemeSettings(settings: ThemeSettings): void {
  try {
    localStorage.setItem(THEME_SETTINGS_KEY, JSON.stringify(settings));
    if (settings.mode === 'dark' || settings.mode === 'light') {
      saveTheme(settings.mode);
    }
  } catch {
    // ignore
  }
}

export function resolveEffectiveThemeMode(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'dark' || mode === 'light') return mode;
  const hour = new Date().getHours();
  return hour >= 6 && hour < 18 ? 'light' : 'dark';
}

export function loadLocalPlugins(): InstalledPlugin[] {
  try {
    const raw = localStorage.getItem(LOCAL_PLUGINS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InstalledPlugin[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalPlugins(plugins: InstalledPlugin[]): void {
  try {
    localStorage.setItem(LOCAL_PLUGINS_KEY, JSON.stringify(plugins.slice(0, 40)));
  } catch {
    // ignore
  }
}

export function loadActiveUserId(): string {
  try {
    return localStorage.getItem(ACTIVE_USER_KEY) || 'user_sasa_dev';
  } catch {
    return 'user_sasa_dev';
  }
}

export function saveActiveUserId(userId: string): void {
  try {
    localStorage.setItem(ACTIVE_USER_KEY, userId);
  } catch {
    // ignore
  }
}

export function loadConversations(userId?: string): Conversation[] {
  try {
    const key = userId ? `${CONVERSATIONS_KEY_PREFIX}${userId}` : LEGACY_CONVERSATIONS_KEY;
    const raw =
      localStorage.getItem(key) ||
      (userId === 'user_sasa_dev' ? localStorage.getItem(LEGACY_CONVERSATIONS_KEY) : null);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[], userId?: string): void {
  try {
    // Strip heavy base64 attachments from old messages if storage is tight
    const trimmed = conversations.slice(0, 30).map((conv) => ({
      ...conv,
      messages: conv.messages.map((m) => ({
        ...m,
        generatedMedia: m.generatedMedia
          ? {
              ...m.generatedMedia,
              inlineDataUrl: undefined,
            }
          : undefined,
        attachments: m.attachments
          ?.map((att) => ({
            ...att,
            // Keep small attachments, avoid overflowing localStorage 5MB quota
            data: att.data.length > 350_000 ? '' : att.data,
            previewUrl: att.data.length > 350_000 ? '' : att.previewUrl,
            textContent:
              att.textContent && att.textContent.length > 40_000
                ? att.textContent.slice(0, 40_000)
                : att.textContent,
          }))
          .filter((att) => Boolean(att.data || att.textContent)),
      })),
    }));
    const key = userId ? `${CONVERSATIONS_KEY_PREFIX}${userId}` : LEGACY_CONVERSATIONS_KEY;
    localStorage.setItem(key, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

export async function syncConversationToServer(
  _userId: string,
  conversation: Conversation
): Promise<void> {
  try {
    const token = await getOptionalIdToken();
    if (!token) return;
    await authFetch('/api/db/conversations/save', {
      method: 'POST',
      body: JSON.stringify({ conversation }),
    });
  } catch {
    // ignore offline errors
  }
}

export async function deleteConversationFromServer(conversationId: string): Promise<void> {
  try {
    const token = await getOptionalIdToken();
    if (!token) return;
    await authFetch(`/api/db/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
}

export async function syncCreationToServer(
  _userId: string,
  creation: SavedCreation
): Promise<void> {
  try {
    const token = await getOptionalIdToken();
    if (!token) return;
    await authFetch('/api/db/creations/save', {
      method: 'POST',
      body: JSON.stringify({ creation }),
    });
  } catch {
    // ignore
  }
}

export async function deleteCreationFromServer(creationId: string): Promise<void> {
  try {
    const token = await getOptionalIdToken();
    if (!token) return;
    await authFetch(`/api/db/creations/${encodeURIComponent(creationId)}`, {
      method: 'DELETE',
    });
  } catch {
    // ignore
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CREATIONS_STORE)) {
        db.createObjectStore(CREATIONS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MESSAGE_QUEUE_STORE)) {
        db.createObjectStore(MESSAGE_QUEUE_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listCreations(userId?: string): Promise<SavedCreation[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CREATIONS_STORE, 'readonly');
      const store = tx.objectStore(CREATIONS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        let items = (req.result as SavedCreation[]) || [];
        if (userId) {
          items = items.filter((item) => !item.userId || item.userId === userId);
        }
        items.sort((a, b) => b.createdAt - a.createdAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCreation(item: SavedCreation): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CREATIONS_STORE, 'readwrite');
      const store = tx.objectStore(CREATIONS_STORE);
      const req = store.put(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore indexedDB failures gracefully
  }
}

export async function deleteCreation(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CREATIONS_STORE, 'readwrite');
      const store = tx.objectStore(CREATIONS_STORE);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // ignore
  }
}

function normalizeRecoveredQueueItems(items: QueuedChatMessage[]): QueuedChatMessage[] {
  const seen = new Set<string>();
  const out: QueuedChatMessage[] = [];
  for (const item of items) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    // Any item interrupted mid-flight when browser closed/reloaded is safely recovered back to 'pending'
    out.push({
      ...item,
      status: 'pending',
      attachments: Array.isArray(item.attachments) ? item.attachments : [],
      attempts: Number(item.attempts || 0),
    });
  }
  out.sort((a, b) => (a.orderIndex ?? a.createdAt) - (b.orderIndex ?? b.createdAt));
  return out;
}

function mirrorQueueToLocalStorage(items: QueuedChatMessage[]): void {
  try {
    const lightweight = items.map((item, idx) => ({
      ...item,
      orderIndex: idx,
      text: item.text.length > 250_000 ? item.text.slice(0, 250_000) : item.text,
      attachments: (item.attachments || []).map((att) => ({
        ...att,
        data: att.data.length > 150_000 ? '' : att.data,
        previewUrl: att.data.length > 150_000 ? '' : att.previewUrl,
        textContent:
          att.textContent && att.textContent.length > 40_000
            ? att.textContent.slice(0, 40_000)
            : att.textContent,
      })),
    }));
    localStorage.setItem(PERSISTENT_QUEUE_KEY, JSON.stringify(lightweight));
  } catch {
    // ignore localStorage quota limits; full payloads remain in IndexedDB
  }
}

export function loadQueueSync(): QueuedChatMessage[] {
  try {
    const raw = localStorage.getItem(PERSISTENT_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? normalizeRecoveredQueueItems(parsed as QueuedChatMessage[])
      : [];
  } catch {
    return [];
  }
}

export async function loadPersistentQueue(): Promise<QueuedChatMessage[]> {
  const lsFallback = loadQueueSync();
  try {
    const db = await openDatabase();
    const idbItems = await new Promise<QueuedChatMessage[]>((resolve, reject) => {
      const tx = db.transaction(MESSAGE_QUEUE_STORE, 'readonly');
      const store = tx.objectStore(MESSAGE_QUEUE_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as QueuedChatMessage[]) || []);
      req.onerror = () => reject(req.error);
    });
    if (idbItems.length > 0) {
      const normalized = normalizeRecoveredQueueItems(idbItems);
      mirrorQueueToLocalStorage(normalized);
      return normalized;
    }
    if (lsFallback.length > 0) {
      await savePersistentQueue(lsFallback);
    }
    return lsFallback;
  } catch {
    return lsFallback;
  }
}

export async function savePersistentQueue(items: QueuedChatMessage[]): Promise<void> {
  const ordered = items.map((item, idx) => ({ ...item, orderIndex: idx }));
  mirrorQueueToLocalStorage(ordered);
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MESSAGE_QUEUE_STORE, 'readwrite');
      const store = tx.objectStore(MESSAGE_QUEUE_STORE);
      store.clear();
      for (const item of ordered) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // localStorage mirror already persisted synchronously
  }
}

export function loadQueuePaused(): boolean {
  try {
    return localStorage.getItem(PERSISTENT_QUEUE_PAUSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveQueuePaused(paused: boolean): void {
  try {
    localStorage.setItem(PERSISTENT_QUEUE_PAUSED_KEY, paused ? '1' : '0');
  } catch {
    // ignore
  }
}

const TEXT_FILE_EXT_RE =
  /\.(txt|md|markdown|json|csv|tsv|html|htm|css|scss|js|jsx|ts|tsx|py|java|c|cpp|h|hpp|rs|go|php|rb|sql|xml|yaml|yml|env|sh|bat|log)$/i;

export function fileToAttachment(file: File): Promise<MediaAttachment> {
  const isTextLike =
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/xml' ||
    file.type === 'application/javascript' ||
    TEXT_FILE_EXT_RE.test(file.name);

  if (isTextLike) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const textContent = typeof reader.result === 'string' ? reader.result : '';
        resolve({
          id: crypto.randomUUID(),
          name: file.name,
          mimeType: file.type || 'text/plain',
          data: '',
          previewUrl: '',
          textContent: textContent.slice(0, 60_000),
        });
      };
      reader.onerror = () => reject(new Error('تعذر قراءة الملف المرفق.'));
      reader.readAsText(file, 'utf-8');
    });
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      const base64 = commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
      resolve({
        id: crypto.randomUUID(),
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        data: base64,
        previewUrl: result,
      });
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف المرفق.'));
    reader.readAsDataURL(file);
  });
}

export function dataUrlToRawBase64(dataUrl: string): { data: string; mimeType: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} دقيقة`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `منذ ${diffHr} ساعة`;
  const diffDay = Math.floor(diffHr / 24);
  return `منذ ${diffDay} يوم`;
}
