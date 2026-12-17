import type { Conversation, SavedCreation } from '../types/sasa';

export function normalizeArabicSearchText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesKeywords(
  query: string,
  fields: Array<string | undefined | null>
): boolean {
  const normQuery = normalizeArabicSearchText(query);
  if (!normQuery) return true;
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return true;

  const haystack = normalizeArabicSearchText(
    fields.filter((f): f is string => typeof f === 'string' && f.length > 0).join(' ')
  );
  return tokens.every((token) => haystack.includes(token));
}

export function findConversationSnippet(
  conv: Conversation,
  query: string
): string | null {
  const normQuery = normalizeArabicSearchText(query);
  if (!normQuery) return null;
  const firstToken = normQuery.split(' ').filter(Boolean)[0];
  if (!firstToken) return null;

  for (let i = conv.messages.length - 1; i >= 0; i--) {
    const rawText = conv.messages[i]?.text || '';
    const normMsg = normalizeArabicSearchText(rawText);
    const idx = normMsg.indexOf(firstToken);
    if (idx !== -1) {
      const compact = rawText.replace(/\s+/g, ' ').trim();
      const start = Math.max(0, idx - 24);
      const end = Math.min(compact.length, idx + 64);
      return (start > 0 ? '...' : '') + compact.slice(start, end) + (end < compact.length ? '...' : '');
    }
  }
  return null;
}

const CREATION_TYPE_LABELS: Record<SavedCreation['type'], string> = {
  app: 'تطبيق واجهة',
  code: 'كود برمجي',
  image: 'صورة رسم',
  video: 'فيديو',
  audio: 'صوت موسيقى',
};

export function creationMatchesQuery(item: SavedCreation, query: string): boolean {
  return matchesKeywords(query, [
    item.title,
    item.prompt,
    item.language,
    item.type,
    CREATION_TYPE_LABELS[item.type],
  ]);
}
