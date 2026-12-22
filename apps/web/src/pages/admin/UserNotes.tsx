import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Confirm, Empty, ErrorNote, PageLoading, Spinner, useToast } from '../../components/ui';
import { del, get, post, put } from '../../lib/api';
import { dateTime } from '../../lib/format';
import { Drawer } from './kit';

/*
 * Internal notes about a user: text only (a title and a body made of headings, paragraphs and
 * lists), written by administrators and never shown to the user. No images or files.
 */
export type BlockType = 'heading' | 'subheading' | 'paragraph' | 'bullets' | 'numbered';
export interface NoteBlock { type: BlockType; text: string }
export interface Note {
  id: string; title: string; body: NoteBlock[]; createdAt: string; updatedAt: string; edited: boolean;
  createdBy: { id: string; name: string } | null; updatedBy: { id: string; name: string } | null;
}

const BLOCK_LABEL: Record<BlockType, string> = { heading: 'Heading', subheading: 'Subheading', paragraph: 'Paragraph', bullets: 'Bulleted list', numbered: 'Numbered list' };
const BLOCK_TYPES = Object.keys(BLOCK_LABEL) as BlockType[];
const isLine = (t: BlockType) => t === 'heading' || t === 'subheading';
const isList = (t: BlockType) => t === 'bullets' || t === 'numbered';

/** A note's body as it is read: headings, paragraphs and lists. Everything is drawn as plain text. */
export function NoteBody({ blocks }: { blocks: NoteBlock[] }) {
  if (!blocks.length) return null;
  return (
    <div className="note-body">
      {blocks.map((b, i) => {
        if (b.type === 'heading') return <h4 key={i}>{b.text}</h4>;
        if (b.type === 'subheading') return <h5 key={i}>{b.text}</h5>;
        if (b.type === 'paragraph') return <p key={i}>{b.text}</p>;
        const items = b.text.split('\n').map((t, k) => <li key={k}>{t}</li>);
        return b.type === 'bullets' ? <ul key={i}>{items}</ul> : <ol key={i}>{items}</ol>;
      })}
    </div>
  );
}

const noop = () => undefined;
type Draft = NoteBlock & { key: number };
let nextKey = 1;
const draft = (type: BlockType = 'paragraph', text = ''): Draft => ({ key: nextKey++, type, text });
const plain = (blocks: NoteBlock[]) => JSON.stringify(blocks.filter((b) => b.text.trim()).map((b) => [b.type, b.text.trim()]));

function NoteEditor({ note, busy, error, onSave, onCancel, onDirty }: {
  note: Note | null; busy: boolean; error: unknown;
  onSave: (v: { title: string; body: NoteBlock[] }) => void; onCancel: () => void; onDirty: (dirty: boolean) => void;
}) {
  const [title, setTitle] = useState(note?.title ?? '');
  const [blocks, setBlocks] = useState<Draft[]>(() => (note?.body.length ? note.body.map((b) => draft(b.type, b.text)) : [draft()]));
  const [problem, setProblem] = useState('');
  /** The block that was just added gets the cursor, so typing can start at once (also on a phone). */
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const start = useRef({ title: note?.title ?? '', body: plain(note?.body ?? []) });
  const dirty = title.trim() !== start.current.title || plain(blocks) !== start.current.body;
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const patch = (key: number, p: Partial<NoteBlock>) => setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...p } : b)));
  const move = (i: number, by: -1 | 1) => setBlocks((bs) => {
    const j = i + by;
    if (j < 0 || j >= bs.length) return bs;
    const next = bs.slice();
    [next[i], next[j]] = [next[j]!, next[i]!];
    return next;
  });

  function save() {
    const t = title.trim();
    if (!t) { setProblem('Give the note a title.'); return; }
    setProblem('');
    onSave({ title: t, body: blocks.filter((b) => b.text.trim()).map(({ type, text }) => ({ type, text })) });
  }

  return (
    <div className="note-editor">
      <label className="field">
        <span className="field-label">Title</span>
        <input className={`input ${problem ? 'invalid' : ''}`} value={title} maxLength={140} autoFocus={!note} placeholder="For example: Call about headshots" onChange={(e) => { setTitle(e.target.value); setProblem(''); }} />
        {problem && <span className="field-error" role="alert"><Icon name="alert" size={16} /> {problem}</span>}
      </label>

      <div className="stack gap-12">
        <span className="field-label">Note</span>
        {blocks.map((b, i) => (
          <div className="nb" key={b.key}>
            <div className="nb-bar">
              <select className="select nb-type" value={b.type} aria-label={`Type of block ${i + 1}`} onChange={(e) => patch(b.key, { type: e.target.value as BlockType })}>
                {BLOCK_TYPES.map((t) => <option key={t} value={t}>{BLOCK_LABEL[t]}</option>)}
              </select>
              <div className="nb-acts">
                <button type="button" className="icon-btn" aria-label={`Move block ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="arrowUp" size={20} /></button>
                <button type="button" className="icon-btn" aria-label={`Move block ${i + 1} down`} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}><Icon name="arrowDown" size={20} /></button>
                <button type="button" className="icon-btn danger" aria-label={`Remove block ${i + 1}`} onClick={() => setBlocks((bs) => bs.filter((x) => x.key !== b.key))}><Icon name="trash" size={20} /></button>
              </div>
            </div>
            {isLine(b.type)
              ? <input className={`input nb-${b.type}`} value={b.text} maxLength={200} autoFocus={b.key === focusKey} aria-label={BLOCK_LABEL[b.type]} placeholder={b.type === 'heading' ? 'Heading' : 'Subheading'} onChange={(e) => patch(b.key, { text: e.target.value })} />
              : <textarea className="textarea" rows={isList(b.type) ? 4 : 5} value={b.text} maxLength={8000} autoFocus={b.key === focusKey} aria-label={BLOCK_LABEL[b.type]}
                placeholder={isList(b.type) ? 'One item per line' : 'Write here'} onChange={(e) => patch(b.key, { text: e.target.value })} />}
            {isList(b.type) && <span className="field-help">One item per line. {b.type === 'numbered' ? 'The numbers are added for you.' : 'The bullets are added for you.'}</span>}
          </div>
        ))}
        {!blocks.length && <p className="muted">This note has a title only. Add a heading, paragraph or list below if you need more.</p>}
        <div className="nb-add" role="group" aria-label="Add a block">
          <span className="muted">Add</span>
          {BLOCK_TYPES.map((t) => (
            <button key={t} type="button" className="btn btn-soft btn-xs" onClick={() => { const b = draft(t); setFocusKey(b.key); setBlocks((bs) => [...bs, b]); }}><Icon name="plus" size={16} /> {BLOCK_LABEL[t]}</button>
          ))}
        </div>
      </div>

      <ErrorNote error={error} />
      <div className="nb-foot">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>{busy ? <Spinner size={16} /> : 'Save note'}</button>
        <button type="button" className="btn btn-soft btn-sm" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** The notes of one user: the list, and adding, editing and deleting. Used in the drawer and on the user page. */
export function UserNotes({ userId, name, onDirty = noop }: { userId: string; name: string; onDirty?: (dirty: boolean) => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['a-user-notes', userId], queryFn: () => get<{ notes: Note[] }>(`/auth/admin/users/${userId}/notes`) });
  const [editing, setEditing] = useState<Note | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [removing, setRemoving] = useState<Note | null>(null);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['a-user-notes', userId] });
    qc.invalidateQueries({ queryKey: ['a-user', userId] });
    qc.invalidateQueries({ queryKey: ['a-users'] });
  };
  async function save(v: { title: string; body: NoteBlock[] }) {
    setBusy(true); setError(null);
    try {
      if (editing === 'new') await post(`/auth/admin/users/${userId}/notes`, v);
      else await put(`/auth/admin/users/${userId}/notes/${(editing as Note).id}`, v);
      toast(editing === 'new' ? 'Note added' : 'Note saved');
      setEditing(null);
      refresh();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true);
    try { await del(`/auth/admin/users/${userId}/notes/${removing.id}`); toast('Note deleted'); setRemoving(null); refresh(); }
    catch (e) { toast((e as Error).message, 'error'); } finally { setBusy(false); }
  }

  if (editing) {
    return <NoteEditor note={editing === 'new' ? null : editing} busy={busy} error={error} onSave={save} onCancel={() => { setEditing(null); setError(null); }} onDirty={onDirty} />;
  }
  const notes = q.data?.notes ?? [];
  return (
    <div className="notes">
      <div className="notes-top">
        <p className="muted">Only administrators can see these notes. {name} cannot.</p>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setError(null); setEditing('new'); }}><Icon name="plus" size={18} /> Add note</button>
      </div>
      {q.isLoading ? <PageLoading /> : q.error ? <ErrorNote error={q.error} /> : !notes.length ? (
        <Empty icon="note" title="No notes yet">Add a note to keep track of calls, requests or anything the team should remember.</Empty>
      ) : notes.map((n) => (
        <article className="note-card" key={n.id}>
          <header>
            <h3>{n.title}</h3>
            <div className="note-acts">
              <button type="button" className="btn btn-outline btn-xs" onClick={() => { setError(null); setEditing(n); }}><Icon name="edit" size={16} /> Edit</button>
              <button type="button" className="btn btn-danger btn-xs" onClick={() => setRemoving(n)}><Icon name="trash" size={16} /> Delete</button>
            </div>
          </header>
          <p className="note-meta">
            {n.createdBy?.name ?? 'A staff member'} · {dateTime(n.createdAt)}
            {n.edited && <> · Edited {dateTime(n.updatedAt)}{n.updatedBy && n.updatedBy.id !== n.createdBy?.id ? ` by ${n.updatedBy.name}` : ''}</>}
          </p>
          <NoteBody blocks={n.body} />
        </article>
      ))}
      <Confirm open={!!removing} danger busy={busy} title="Delete this note?" confirmLabel="Delete note" onClose={() => setRemoving(null)} onConfirm={remove}
        body={<>“{removing?.title}” will be deleted for good. This cannot be undone.</>} />
    </div>
  );
}

/** The notes of one user in a panel that slides in from the right (full width on a phone). */
export function NotesDrawer({ user, onClose }: { user: { id: string; firstName: string; lastName: string; email: string } | null; onClose: () => void }) {
  const dirty = useRef(false);
  const [ask, setAsk] = useState(false);
  const setDirty = useRef((d: boolean) => { dirty.current = d; }).current;
  if (!user) return null;
  const name = `${user.firstName} ${user.lastName}`.trim() || user.email;
  const tryClose = () => (dirty.current ? setAsk(true) : onClose());
  return (
    <>
      <Drawer open onClose={ask ? () => undefined : tryClose} title="Notes" eyebrow={name}>
        <UserNotes userId={user.id} name={name} onDirty={setDirty} />
      </Drawer>
      <Confirm open={ask} danger title="Discard this note?" confirmLabel="Discard" onClose={() => setAsk(false)}
        body="What you typed has not been saved." onConfirm={() => { dirty.current = false; setAsk(false); onClose(); }} />
    </>
  );
}
