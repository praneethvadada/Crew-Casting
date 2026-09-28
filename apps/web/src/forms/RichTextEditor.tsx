import { escapeRichText, richTextToHtml, richTextToPlain } from '@ccs/shared/form-engine';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';

/**
 * WYSIWYG editor for `rich_text` fields. People see real bold, italics, lists
 * and links while typing; the value is stored as a safe markdown subset
 * (see packages/shared/src/form-engine/rich-text.ts), never as HTML.
 */

/** Converts the editor's DOM back to the stored format. */
export function serialize(root: HTMLElement): string {
  const blocks: string[] = [];
  let line = '';
  const flush = () => { blocks.push(line); line = ''; };

  const inline = (n: Node): string => {
    if (n.nodeType === Node.TEXT_NODE) return escapeRichText((n.textContent ?? '').replace(/ /g, ' '));
    if (!(n instanceof HTMLElement)) return '';
    const inner = () => [...n.childNodes].map(inline).join('');
    switch (n.tagName) {
      case 'B': case 'STRONG': { const t = inner(); return t.trim() ? `**${t}**` : t; }
      case 'I': case 'EM': { const t = inner(); return t.trim() ? `*${t}*` : t; }
      case 'A': { const href = n.getAttribute('href') ?? ''; const t = inner(); return /^(https?:\/\/|mailto:)/i.test(href) ? `[${t}](${href})` : t; }
      case 'BR': return '\n';
      default: return inner();
    }
  };

  const block = (n: Node) => {
    if (n instanceof HTMLElement && (n.tagName === 'UL' || n.tagName === 'OL')) {
      if (line) flush();
      let i = 1;
      for (const li of n.children) {
        const text = [...li.childNodes].map(inline).join('').replace(/\n+/g, ' ').trim();
        if (text) blocks.push(`${n.tagName === 'UL' ? '-' : `${i++}.`} ${text}`);
      }
      blocks.push('');
      return;
    }
    if (n instanceof HTMLElement && (n.tagName === 'DIV' || n.tagName === 'P')) {
      if (line) flush();
      const hasBlocks = [...n.children].some((c) => ['DIV', 'P', 'UL', 'OL'].includes(c.tagName));
      if (hasBlocks) { n.childNodes.forEach(block); return; }
      line = [...n.childNodes].map(inline).join('');
      if (line === '\n') line = '';
      flush();
      if (n.tagName === 'P') blocks.push('');
      return;
    }
    line += inline(n);
  };

  root.childNodes.forEach(block);
  if (line) flush();
  return blocks.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function RichTextEditor({ id, value, onChange, placeholder, maxLength, disabled }: {
  id?: string; value: string; onChange: (v: string) => void; placeholder?: string; maxLength?: number; disabled?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const [linking, setLinking] = useState<{ url: string; range: Range | null } | null>(null);

  // Only rewrite the DOM when the value changes from outside (keeps the caret still while typing).
  useEffect(() => {
    if (ref.current && value !== last.current) {
      ref.current.innerHTML = richTextToHtml(value) || '';
      last.current = value;
    }
  }, [value]);

  const emit = () => {
    if (!ref.current) return;
    const v = serialize(ref.current);
    last.current = v;
    onChange(v);
  };
  const cmd = (name: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(name, false, arg);
    emit();
  };
  const startLink = () => {
    const sel = window.getSelection();
    setLinking({ url: 'https://', range: sel && sel.rangeCount && ref.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null });
  };
  const applyLink = () => {
    if (!linking) return;
    const url = linking.url.trim();
    if (!/^(https?:\/\/|mailto:)\S+$/i.test(url)) return;
    ref.current?.focus();
    const sel = window.getSelection();
    if (linking.range && sel) { sel.removeAllRanges(); sel.addRange(linking.range); }
    if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url);
    else document.execCommand('insertHTML', false, `<a href="${url.replace(/"/g, '%22')}">${url.replace(/[<>&]/g, '')}</a>`);
    setLinking(null);
    emit();
  };

  const plainLength = richTextToPlain(value).length;
  const tools: [string, string, () => void][] = [
    ['Bold', 'B', () => cmd('bold')],
    ['Italic', 'I', () => cmd('italic')],
    ['Bulleted list', '•', () => cmd('insertUnorderedList')],
    ['Numbered list', '1.', () => cmd('insertOrderedList')],
  ];

  return (
    <div className={`rte ${disabled ? 'disabled' : ''}`}>
      <div className="rte-bar" role="toolbar" aria-label="Formatting">
        {tools.map(([label, glyph, fn]) => (
          <button key={label} type="button" title={label} aria-label={label} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={fn}
            style={glyph === 'B' ? { fontWeight: 800 } : glyph === 'I' ? { fontStyle: 'italic', fontFamily: 'var(--font-display)' } : undefined}>{glyph}</button>
        ))}
        <button type="button" title="Link" aria-label="Add link" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={startLink}><Icon name="external" size={16} /></button>
        {linking && (
          <span className="rte-link">
            <input className="input" autoFocus value={linking.url} onChange={(e) => setLinking({ ...linking, url: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } if (e.key === 'Escape') setLinking(null); }} aria-label="Link address" />
            <button type="button" className="btn btn-dark btn-xs" onClick={applyLink}>Add</button>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => setLinking(null)}>Cancel</button>
          </span>
        )}
      </div>
      <div
        ref={ref}
        id={id}
        className="rte-area rich-text"
        contentEditable={!disabled}
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder ?? ''}
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
        onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }}
      />
      {maxLength && <span className={`xsmall ${plainLength > maxLength ? 'field-error' : 'muted'}`} style={{ alignSelf: 'flex-end' }}>{plainLength} / {maxLength}</span>}
    </div>
  );
}

/** Read-only display of a rich text answer (safe: rendered from the escaped subset). */
export function RichText({ value, className }: { value: unknown; className?: string }) {
  const html = richTextToHtml(value);
  return html ? <div className={`rich-text ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} /> : null;
}
