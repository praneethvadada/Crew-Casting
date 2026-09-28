import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Modal, useToast } from '../../components/ui';
import { post } from '../../lib/api';

export function NewThreadModal({ open, onClose, talentUserId, talentName, requirementId, subject: initialSubject }: { open: boolean; onClose: () => void; talentUserId: string; talentName: string; requirementId?: string; subject?: string }) {
  const nav = useNavigate();
  const toast = useToast();
  const [subject, setSubject] = useState(initialSubject ?? '');
  const [category, setCategory] = useState('casting_inquiry');
  const [body, setBody] = useState('');
  return (
    <Modal open={open} onClose={onClose} eyebrow={`To ${talentName}`} title="New message" footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn btn-gold" disabled={subject.trim().length < 2 || !body.trim()} onClick={async () => {
        try { const r = await post<{ thread: { id: string } }>('/hiring/admin/threads', { talentUserId, subject, category, body, requirementId }); toast('Message sent. The user is notified by email.'); onClose(); nav(`/admin/messages/${r.thread.id}`); }
        catch (e) { toast((e as Error).message, 'error'); }
      }}>Send message</button>
    </>}>
      <div className="stack gap-16">
        <label className="field"><span className="field-label">Type</span><select className="select" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="casting_inquiry">Casting inquiry</option><option value="audition">Audition information</option><option value="info_request">Request for information</option><option value="production">Production communication</option><option value="opportunity">Casting opportunity</option><option value="general">General</option>
        </select></label>
        <label className="field"><span className="field-label">Subject</span><input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <label className="field"><span className="field-label">Message</span><textarea className="textarea" rows={7} value={body} onChange={(e) => setBody(e.target.value)} /></label>
      </div>
    </Modal>
  );
}
