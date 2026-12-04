/**
 * Policy pages (terms, privacy, refund, shipping, about): the five slugs the database allows
 * (shop_pages.slug check) and the light text format the owner writes in:
 *   • a blank line starts a new paragraph,
 *   • a line starting "## " is a heading,
 *   • lines starting "- " are list items (consecutive ones form one list).
 * The page renders the blocks with normal text bindings — never innerHTML — so nothing the
 * owner types can become markup. Pure and unit-tested.
 */

export const POLICY_SLUGS = ['terms', 'privacy', 'refund', 'shipping', 'about'] as const;
export type PolicySlug = (typeof POLICY_SLUGS)[number];

export function isPolicySlug(value: unknown): value is PolicySlug {
  return typeof value === 'string' && (POLICY_SLUGS as readonly string[]).includes(value);
}

/** Max characters per language for a page body (admin editor limit). */
export const POLICY_BODY_MAX = 20_000;
export const POLICY_TITLE_MAX = 200;

export type PolicyBlock = { type: 'h2'; text: string } | { type: 'p'; text: string } | { type: 'ul'; items: string[] };

// Control characters except tab / newline.
const CONTROL = new RegExp('[\\u0000-\\u0008\\u000B-\\u001F\\u007F]', 'g');

/** Splits the light format into blocks. Paragraph lines keep their line breaks ("\n"). */
export function parsePolicyText(body: string | null | undefined): PolicyBlock[] {
  const lines = (body ?? '').replace(/\r\n?/g, '\n').replace(CONTROL, '').split('\n');
  const blocks: PolicyBlock[] = [];
  let para: string[] = [];
  let list: string[] = [];

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join('\n') });
    para = [];
  };
  const flushList = () => {
    if (list.length) blocks.push({ type: 'ul', items: list });
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    if (line === '##' || line.startsWith('## ')) {
      flushPara();
      flushList();
      const text = line.slice(2).trim();
      if (text) blocks.push({ type: 'h2', text });
      continue;
    }
    if (line === '-' || line.startsWith('- ')) {
      flushPara();
      const item = line.slice(1).trim();
      if (item) list.push(item);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  return blocks;
}
