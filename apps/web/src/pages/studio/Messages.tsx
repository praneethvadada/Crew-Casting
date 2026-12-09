import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Icon } from '../../components/Icon';
import { Empty, Modal, PageLoading, Spinner } from '../../components/ui';
import { get, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { dateTime, relative } from '../../lib/format';
import { useDocumentTitle } from '../../lib/hooks';

const CATEGORY: Record<string, string> = { casting_inquiry: 'Casting inquiry', info_request: 'Information request', production: 'Production', audition: 'Audition', support: 'Support', general: 'General' };

/** Shared inbox for talent (`/hiring/me/threads`) and staff (`/hiring/admin/threads`). */
export function Inbox({ base, apiBase, staff }: { base: string; apiBase: string; staff?: boolean }) {
  const { id } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const threads = useQuery({ queryKey: ['threads', apiBase], queryFn: () => get<{ items: any[] }>(apiBase), refetchInterval: 30_000 });
  const thread = useQuery({ queryKey: ['thread', apiBase, id], enabled: !!id, queryFn: () => get<{ thread: any; messages: any[] }>(`${apiBase}/${id}`), refetchInterval: 15_000 });
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [compose, setCompose] = useState(false);
  const [closing, setClosing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [thread.data?.messages.length]);
  useEffect(() => { if (thread.data) qc.invalidateQueries({ queryKey: ['threads'] }); }, [thread.data?.thread.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    if (!body.trim()) return;
    setSending(true);
    try { await post(`${apiBase}/${id}/messages`, { body }); setBody(''); thread.refetch(); threads.refetch(); } finally { setSending(false); }
  }
  async function closeThread() {
    setClosing(true);
    try { await post(`${apiBase}/${id}/close`); thread.refetch(); threads.refetch(); } finally { setClosing(false); }
  }
  const closed = thread.data?.thread.status === 'closed';

  return (
    <>
      <div className={`inbox ${id ? 'has-thread' : ''}`}>
        <div className="threads">
          {!staff && <div style={{ padding: 14, borderBottom: '1px solid var(--border)' }}><button className="btn btn-dark btn-sm btn-block" onClick={() => setCompose(true)}><Icon name="plus" size={16} /> Contact our team</button></div>}
          {threads.isLoading && <div style={{ padding: 20 }}><Spinner /></div>}
          {threads.data?.items.map((t) => (
            <Link to={`${base}/${t.id}`} key={t.id} className={t.id === id ? 'on' : ''}>
              <div className="row between gap-8"><span className="cat">{CATEGORY[t.category] ?? t.category}</span><span className="xsmall muted">{relative(t.lastMessageAt)}</span></div>
              <div className="row gap-8">{t.unread > 0 && <span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--green)', flex: 'none' }} />}<strong>{t.subject}</strong>{t.status === 'closed' && <span className="status neutral" style={{ fontSize: 14 }}>Closed</span>}</div>
              {staff && <span className="xsmall">{t.talentName}</span>}
              <span className="xsmall muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.lastMessage?.senderName}: {t.lastMessage?.body}</span>
            </Link>
          ))}
          {threads.data?.items.length === 0 && <Empty icon="mail" title="No conversations">{staff ? 'Start a conversation from a talent profile.' : 'Casting inquiries, audition details and production messages will appear here.'}</Empty>}
        </div>
        <div className="conv">
          {!id ? <div className="empty" style={{ margin: 'auto' }}><Icon name="mail" size={30} stroke={1.2} /><span>Select a conversation</span></div> : thread.isLoading || !thread.data ? <PageLoading /> : (
            <>
              <header>
                <button className="btn btn-ghost btn-xs show-mobile" style={{ alignSelf: 'flex-start' }} onClick={() => nav(base)}><Icon name="arrowLeft" size={14} /> All messages</button>
                <span className="cat" style={{ fontSize: 15, fontWeight: 700, color: 'var(--accent-text)' }}>{CATEGORY[thread.data.thread.category]}{staff ? ` · ${thread.data.thread.talentName}` : ''}</span>
                <div className="row between wrap gap-12">
                  <span className="title" style={{ fontSize: 28 }}>{thread.data.thread.subject}</span>
                  {closed
                    ? <span className="status neutral">Closed</span>
                    : staff && <button className="btn btn-outline btn-xs" onClick={closeThread} disabled={closing}>{closing ? <Spinner size={14} /> : <><Icon name="check" size={14} /> Close conversation</>}</button>}
                </div>
                {closed && <span className="small muted">{staff ? 'This conversation is closed. Sending a message reopens it.' : 'This conversation was closed by our team. Reply if you need anything else — it will reopen.'}</span>}
              </header>
              <div className="msgs">
                {thread.data.messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return <div key={m.id} className={`msg ${mine ? 'mine' : ''}`}><span className="who">{mine ? 'You' : m.senderName} · {dateTime(m.createdAt)}</span><div className="bubble">{m.body}</div></div>;
                })}
                <div ref={end} />
              </div>
              <div className="compose">
                <textarea className="textarea grow" rows={2} placeholder="Write a message…" value={body} onChange={(e) => setBody(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} />
                <button className="btn btn-primary btn-icon" style={{ '--h': '54px' } as React.CSSProperties} onClick={send} disabled={sending || !body.trim()} aria-label="Send">{sending ? <Spinner size={14} /> : <Icon name="send" size={16} />}</button>
              </div>
            </>
          )}
        </div>
      </div>
      {!staff && <NewThread open={compose} onClose={() => setCompose(false)} onCreated={(tid) => { setCompose(false); threads.refetch(); nav(`${base}/${tid}`); }} />}
    </>
  );
}

function NewThread({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} eyebrow="Canada Casting Studio" title="Contact our team" footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy || subject.length < 2 || !body.trim()} onClick={async () => { setBusy(true); try { const r = await post<{ thread: { id: string } }>('/hiring/me/threads', { subject, body }); setSubject(''); setBody(''); onCreated(r.thread.id); } finally { setBusy(false); } }}>Send</button>
    </>}>
      <div className="stack gap-16">
        <label className="field"><span className="field-label">Subject</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <label className="field"><span className="field-label">Message</span><textarea className="textarea" rows={6} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      </div>
    </Modal>
  );
}

export default function Messages() {
  useDocumentTitle('Messages');
  return (
    <div className="container">
      <div className="page-head"><div className="stack"><span className="eyebrow">Production communication</span><h1 className="display-l">Messages</h1></div></div>
      <Inbox base="/studio/messages" apiBase="/hiring/me/threads" />
    </div>
  );
}
