/**
 * Rich text for `rich_text` form fields.
 *
 * Answers are stored as a small, safe markdown subset — never as HTML — so
 * nothing a user types can inject markup into admin or casting screens:
 *   **bold**   *italic*   [link text](https://…)   "- " bullets   "1. " numbered
 *   blank line = new paragraph, single newline = line break, \x = literal x
 * `richTextToHtml` escapes everything first and only then adds the few tags
 * above, so its output is safe to insert as HTML.
 */

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]!);

/** Characters that carry meaning in the stored format. */
export const escapeRichText = (s: string) => s.replace(/([\\*_[\]])/g, '\\$1');

const SAFE_URL = /^(https?:\/\/|mailto:)[^\s"'<>]+$/i;

function inline(raw: string): string {
  // Protect backslash-escaped characters, escape HTML, then apply formatting.
  const literals: string[] = [];
  let s = raw.replace(/\\([\\*_[\]])/g, (_, ch: string) => `\u0000${literals.push(ch) - 1}\u0000`);
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text: string, url: string) => {
    const href = url.replace(/&amp;/g, '&');
    return SAFE_URL.test(href) ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>` : text;
  });
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*(?=\S)([^*]*?\S)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/(^|\W)_(?=\S)([^_]*?\S)_(?=\W|$)/g, '$1<em>$2</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => escapeHtml(literals[Number(i)]!));
}

export function richTextToHtml(text: unknown): string {
  if (typeof text !== 'string' || !text.trim()) return '';
  const out: string[] = [];
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const bullet = line.match(/^\s*[-•]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      flushPara();
      const tag = bullet ? 'ul' : 'ol';
      if (list && list.tag !== tag) flushList();
      list ??= { tag, items: [] };
      list.items.push((bullet ?? numbered)![1]!);
    } else if (!line.trim()) {
      flushPara(); flushList();
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara(); flushList();
  return out.join('');
}

/** Plain-text version (exports, summaries, character counts). */
export function richTextToPlain(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1 ($2)')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/(^|[^*\\])\*([^*]+)\*/g, '$1$2')
    .replace(/\\([\\*_[\]])/g, '$1')
    .trim();
}
