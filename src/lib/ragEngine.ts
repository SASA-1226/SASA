import crypto from 'node:crypto';
import type { DbRagChunk } from '../db/sasaPgRepo.ts';

export interface RagChunkMatch {
  id: string;
  title: string;
  sourceUrl?: string;
  publishedDate?: string;
  trustScore: number;
  chunkIndex: number;
  contentText: string;
  relevanceScore: number;
}

export interface RagQueryReport {
  matches: RagChunkMatch[];
  duplicateGroups: number;
  contradictions: string[];
  sufficientEvidence: boolean;
}

const STOP_WORDS = new Set([
  'في',
  'من',
  'على',
  'إلى',
  'عن',
  'مع',
  'هذا',
  'هذه',
  'التي',
  'الذي',
  'أن',
  'ما',
  'هو',
  'هي',
  'كان',
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'are',
]);

export function normalizeArabicAndLatin(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

export function tokenizeForRag(raw: string): string[] {
  return normalizeArabicAndLatin(raw)
    .split(/[^a-z0-9\u0600-\u06FF]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function chunkDocumentText(rawText: string, maxChunkChars = 750, overlapChars = 120): string[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < cleaned.length) {
    let end = Math.min(cleaned.length, cursor + maxChunkChars);
    if (end < cleaned.length) {
      const breakPoint = cleaned.lastIndexOf('\n', end);
      const spacePoint = cleaned.lastIndexOf(' ', end);
      if (breakPoint > cursor + 220) end = breakPoint;
      else if (spacePoint > cursor + 220) end = spacePoint;
    }
    const slice = cleaned.slice(cursor, end).trim();
    if (slice) chunks.push(slice);
    if (end >= cleaned.length) break;
    cursor = Math.max(cursor + 120, end - overlapChars);
  }
  return chunks;
}

export function hashChunkContent(text: string): string {
  const normalized = normalizeArabicAndLatin(text).replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function detectNumericContradictions(chunks: RagChunkMatch[]): string[] {
  const contradictions: string[] = [];
  if (chunks.length < 2) return contradictions;

  const metricRegex =
    /([a-zA-Z\u0600-\u06FF]{3,20})\s*(?:[:=]|هو|هي|تبلغ|تصل|يصل|يساوي|تساوي|is|equals)\s*(\d+(?:\.\d+)?%?)/gi;
  const seenFacts = new Map<string, { val: string; title: string }>();

  for (const ch of chunks) {
    let m: RegExpExecArray | null;
    metricRegex.lastIndex = 0;
    while ((m = metricRegex.exec(ch.contentText)) !== null) {
      const key = normalizeArabicAndLatin(m[1]);
      const val = m[2];
      const prev = seenFacts.get(key);
      if (prev && prev.val !== val && prev.title !== ch.title) {
        contradictions.push(
          `تعارض محتمل حول "${m[1]}": ذكر "${prev.title}" القيمة (${prev.val}) بينما ذكر "${ch.title}" القيمة (${val}).`
        );
      } else if (!prev) {
        seenFacts.set(key, { val, title: ch.title });
      }
    }
  }

  return contradictions.slice(0, 5);
}

export function queryRagCorpus(query: string, corpus: DbRagChunk[], topK = 5): RagQueryReport {
  const queryTokens = tokenizeForRag(query);
  if (corpus.length === 0) {
    return { matches: [], duplicateGroups: 0, contradictions: [], sufficientEvidence: false };
  }

  const hashCounts = new Map<string, number>();
  for (const item of corpus) {
    hashCounts.set(item.contentHash, (hashCounts.get(item.contentHash) || 0) + 1);
  }
  let duplicateGroups = 0;
  for (const count of hashCounts.values()) {
    if (count > 1) duplicateGroups++;
  }

  // Document frequency for BM25-style IDF weighting
  const docFreq = new Map<string, number>();
  const tokenizedCorpus = corpus.map((item) => {
    const tokens = tokenizeForRag(`${item.title} ${item.contentText}`);
    const unique = new Set(tokens);
    for (const t of unique) {
      docFreq.set(t, (docFreq.get(t) || 0) + 1);
    }
    return { item, tokens };
  });

  const N = corpus.length;
  const avgLen =
    tokenizedCorpus.reduce((acc, c) => acc + c.tokens.length, 0) / Math.max(1, N);

  const scored: RagChunkMatch[] = tokenizedCorpus.map(({ item, tokens }) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) || 0) + 1);

    let score = 0;
    const k1 = 1.5;
    const b = 0.75;
    for (const qt of queryTokens) {
      const f = tf.get(qt) || 0;
      if (f === 0) continue;
      const df = docFreq.get(qt) || 1;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const denom = f + k1 * (1 - b + b * (tokens.length / Math.max(1, avgLen)));
      score += idf * ((f * (k1 + 1)) / denom);
    }

    // Substring boost for exact Arabic/English phrase matches
    const normContent = normalizeArabicAndLatin(`${item.title} ${item.contentText}`);
    const normQuery = normalizeArabicAndLatin(query.trim());
    if (normQuery.length >= 4 && normContent.includes(normQuery)) {
      score += 3.5;
    }

    // Reliability weighting
    const reliabilityFactor = 0.6 + (Math.max(20, Math.min(100, item.trustScore)) / 100) * 0.4;
    const finalScore = Number((score * reliabilityFactor).toFixed(3));

    return {
      id: item.id,
      title: item.title,
      sourceUrl: item.sourceUrl || undefined,
      publishedDate: item.publishedDate || undefined,
      trustScore: item.trustScore,
      chunkIndex: item.chunkIndex,
      contentText: item.contentText,
      relevanceScore: finalScore,
    };
  });

  const ranked = scored
    .filter((m) => m.relevanceScore > 0)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, topK);

  const contradictions = detectNumericContradictions(ranked);

  return {
    matches: ranked,
    duplicateGroups,
    contradictions,
    sufficientEvidence: ranked.length > 0 && ranked[0].relevanceScore >= 0.45,
  };
}
