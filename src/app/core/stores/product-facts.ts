/**
 * Pure helpers that derive display "facts" from product DATA, so skins can show
 * feature checklists, hotspots and spec tables without any shop-specific copy in
 * code (PROJECT_GUIDE.md §7 rule 3). Works for any language: it only splits on
 * punctuation and a few English list words; other text is kept whole.
 */

/** Splits a description into short feature bullets, e.g. for checklists and hotspots. */
export function toFeatureList(text: string | null | undefined, max = 8): string[] {
  if (!text) return [];
  const out: string[] = [];
  const sentences = text
    .split(/(?<=[.!?।])\s+/u)
    .map((s) => s.trim().replace(/[.!?।]+$/u, ''))
    .filter(Boolean);
  for (const sentence of sentences) {
    for (const part of sentence.split(/\s+plus\s+/i)) {
      const commaParts = part.split(/\s*[,;]\s*/);
      // "a, b and c" → the last item of a comma list may hold two items.
      const items = commaParts.flatMap((piece, i) =>
        commaParts.length > 1 && i === commaParts.length - 1 ? piece.split(/\s+and\s+/i) : [piece],
      ).map((p) => p.trim()).filter(Boolean);
      // Only treat it as a list when every item reads as a feature (2+ words); otherwise
      // plain prose like "Flat, honest sound" or "treats, tea, home and self-care" stays whole.
      const isList = items.length > 1 && items.every((p) => p.split(/\s+/).length >= 2);
      for (const clean of isList ? items : [part.trim()]) {
        if (clean.length >= 3) out.push(clean.charAt(0).toUpperCase() + clean.slice(1));
      }
    }
  }
  return [...new Set(out)].slice(0, max);
}

/** First sentence of a description (cards, subtitles). */
export function firstSentence(text: string | null | undefined): string {
  if (!text) return '';
  const m = text.trim().match(/^.+?[.!?।](?=\s|$)/u);
  return (m ? m[0] : text).trim();
}

/** Text without its first sentence (long-form copy under a headline). */
export function restAfterFirstSentence(text: string | null | undefined): string {
  if (!text) return '';
  return text.trim().slice(firstSentence(text).length).trim();
}
