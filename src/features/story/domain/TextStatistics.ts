/** Local, model-free text statistics shared by cafe memory recall and reactions. */

const stopwords = new Set([
  '的',
  '了',
  '是',
  '我',
  '你',
  '他',
  '她',
  '它',
  '们',
  '在',
  '有',
  '和',
  '就',
  '不',
  '也',
  '都',
  '这',
  '那',
  '一个',
  '什么',
  '怎么',
  '吗',
  '呢',
  '吧',
  '啊',
  '呀',
  '哦',
  '嗯',
  '很',
  '还',
  '又',
  '把',
  '被',
  '给',
  '让',
  '对',
  '从',
  '到',
  '与',
  '及',
  '或',
  '但',
  '而',
  '因为',
  '所以',
  '如果',
  '然后',
  '今天',
  '现在',
  '时候',
  '一下',
  '一点',
  '有点',
  '这个',
  '那个',
  '我们',
  '你们',
  '他们',
  '我在',
  '了一',
  '得很',
  '会',
  '儿',
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'be',
  'to',
  'of',
  'and',
  'or',
  'in',
  'on',
  'at',
  'it',
  'this',
  'that',
  'i',
  'you',
  'he',
  'she',
  'we',
  'they',
  'my',
  'your',
  'me',
  'with',
  'for',
]);

interface WordSegment {
  segment: string;
  isWordLike?: boolean;
}

type SegmenterLike = new (
  locales?: string | string[],
  options?: { granularity: 'word' },
) => { segment(input: string): Iterable<WordSegment> };

export interface TextVector {
  readonly terms: ReadonlyMap<string, number>;
  readonly norm: number;
}

export interface SimilarityMatch {
  id: string;
  similarity: number;
  shared: readonly string[];
}

function usable(token: string): boolean {
  if (!token || stopwords.has(token)) return false;
  if (/^[a-z0-9]+$/i.test(token)) return token.length >= 2;
  return /[\p{L}\p{N}]/u.test(token);
}

function fallbackTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const match of text.matchAll(/[a-z0-9]+|[\u3400-\u9fff]+/gi)) {
    const part = match[0];
    if (/^[a-z0-9]+$/i.test(part) || part.length === 1) {
      tokens.push(part);
      continue;
    }
    for (let index = 0; index < part.length - 1; index++) tokens.push(part.slice(index, index + 2));
  }
  return tokens;
}

function pushToken(tokens: string[], raw: string): void {
  const token = raw.trim().toLocaleLowerCase();
  if (!usable(token)) return;
  tokens.push(token);
  if (/^[\u3400-\u9fff]+$/.test(token) && token.length >= 3)
    for (let index = 0; index < token.length - 1; index++) {
      const bigram = token.slice(index, index + 2);
      if (usable(bigram)) tokens.push(bigram);
    }
}

/** Split text into lowercase content words; falls back to CJK bigrams without Intl.Segmenter. */
export function tokenize(text: string): readonly string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterLike }).Segmenter;
  const tokens: string[] = [];
  if (Segmenter) {
    for (const part of new Segmenter('zh', { granularity: 'word' }).segment(text)) {
      if (part.isWordLike === false) continue;
      pushToken(tokens, part.segment);
    }
  } else for (const raw of fallbackTokens(text)) pushToken(tokens, raw);
  return tokens;
}

export function termFrequency(tokens: readonly string[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  return counts;
}

export function buildVector(
  tokens: readonly string[],
  documentFrequency: ReadonlyMap<string, number>,
  documentCount: number,
): TextVector {
  const weights = new Map<string, number>();
  let sumSquares = 0;
  for (const [term, count] of termFrequency(tokens)) {
    const idf = Math.log((documentCount + 1) / ((documentFrequency.get(term) ?? 0) + 1)) + 1;
    const weight = (1 + Math.log(count)) * idf;
    weights.set(term, weight);
    sumSquares += weight * weight;
  }
  return { terms: weights, norm: Math.sqrt(sumSquares) };
}

export function cosineSimilarity(left: TextVector, right: TextVector): number {
  if (!left.norm || !right.norm) return 0;
  const [small, large] =
    left.terms.size <= right.terms.size ? [left.terms, right.terms] : [right.terms, left.terms];
  let dot = 0;
  for (const [term, weight] of small) {
    const other = large.get(term);
    if (other) dot += weight * other;
  }
  return dot / (left.norm * right.norm);
}

function documentFrequencies(documents: readonly (readonly string[])[]): Map<string, number> {
  const frequency = new Map<string, number>();
  for (const tokens of documents)
    for (const term of new Set(tokens)) frequency.set(term, (frequency.get(term) ?? 0) + 1);
  return frequency;
}

/** Rank the most distinctive words of one text against an optional background corpus. */
export function extractKeywords(
  text: string,
  corpus: readonly string[] = [],
  limit = 4,
): readonly string[] {
  const tokens = tokenize(text);
  if (!tokens.length) return [];
  const documents = corpus.map(tokenize);
  const frequency = documentFrequencies(documents);
  const total = documents.length + 1;
  const firstSeen = new Map<string, number>();
  tokens.forEach((term, index) => {
    if (!firstSeen.has(term)) firstSeen.set(term, index);
  });
  const scored = [...termFrequency(tokens).entries()].map(([term, count]) => {
    const idf = Math.log((total + 1) / ((frequency.get(term) ?? 0) + 1)) + 1;
    return { term, score: (1 + Math.log(count)) * idf, order: firstSeen.get(term) ?? 0 };
  });
  scored.sort(
    (left, right) =>
      right.score - left.score || right.term.length - left.term.length || left.order - right.order,
  );
  return scored.slice(0, limit).map(({ term }) => term);
}

/** Rank documents by TF-IDF cosine similarity to a query, keeping shared terms for traces. */
export function rankBySimilarity(
  query: string,
  documents: readonly { id: string; text: string }[],
): readonly SimilarityMatch[] {
  const queryTokens = tokenize(query);
  if (!queryTokens.length || !documents.length) return [];
  const documentTokens = documents.map((doc) => tokenize(doc.text));
  const frequency = documentFrequencies(documentTokens);
  const queryVector = buildVector(queryTokens, frequency, documents.length);
  const querySet = new Set(queryTokens);
  return documents
    .map((doc, index) => {
      const tokens = documentTokens[index];
      const vector = buildVector(tokens, frequency, documents.length);
      const shared = [...new Set(tokens)].filter((term) => querySet.has(term));
      return { id: doc.id, similarity: cosineSimilarity(queryVector, vector), shared };
    })
    .filter((match) => match.similarity > 0)
    .sort((left, right) => right.similarity - left.similarity || left.id.localeCompare(right.id));
}
