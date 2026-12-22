import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { STATUS } from '../lib/format';
import { useMonetization } from '../lib/monetization';
import { Icon } from './Icon';

/** Wording used while monetization is off. */
const FREE_LABELS: Record<string, string> = { form_completed: 'Awaiting activation', payment_pending: 'Awaiting activation', paid: 'Submitted' };

export function Status({ status, label }: { status: string; label?: string }) {
  const { on: paid } = useMonetization();
  const base = STATUS[status] ?? { label: status.replace(/_/g, ' '), tone: 'neutral' as const };
  const s = !paid && FREE_LABELS[status] ? { ...base, label: FREE_LABELS[status] } : base;
  return <span className={`status ${s.tone}`}>{label ?? s.label}</span>;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} role="status" aria-label="Loading" />;
}

export function PageLoading() {
  return <div className="page-loading"><Spinner size={26} /></div>;
}

/** A photograph the person uploaded (headshot, gallery): fades in as it loads. */
export function Photo({ src, alt = '', className, style, children, shade, priority }: { src?: string | null; alt?: string; className?: string; style?: React.CSSProperties; children?: ReactNode; shade?: boolean; priority?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={`photo ${className ?? ''}`} style={style}>
      {src && <img src={src} alt={alt} loading={priority ? 'eager' : 'lazy'} decoding="async" data-loaded={loaded} onLoad={() => setLoaded(true)} />}
      {shade && <div className="shade" />}
      {children}
    </div>
  );
}

export function Modal({ open, onClose, title, eyebrow, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; eyebrow?: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <div className="stack gap-8">
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h2 className="display-s">{title}</h2>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

interface Toast { id: number; message: string; tone: 'info' | 'error' }
const ToastCtx = createContext<(message: string, tone?: 'info' | 'error') => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.message}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

export function Ring({ value, size = 88, stroke = 3, label }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }} aria-label={label ?? `${value}% complete`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sky-soft)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sky-deep)" strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} strokeLinecap="round" style={{ transition: 'stroke-dashoffset 1s var(--ease)' }} />
      </svg>
      <span className="val num" style={{ fontSize: Math.max(18, size * 0.26) }}>{value}<span style={{ fontSize: '0.55em' }}>%</span></span>
    </div>
  );
}

export function Empty({ icon = 'film', title, children, action }: { icon?: string; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={64} stroke={1.6} />
      <div className="display-s">{title}</div>
      {children && <p style={{ maxWidth: 480 }}>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return <div className="callout danger" role="alert"><Icon name="alert" /><span>{msg}</span></div>;
}

export function Confirm({ open, title, body, confirmLabel = 'Confirm', danger, onConfirm, onClose, busy }: { open: boolean; title: string; body: ReactNode; confirmLabel?: string; danger?: boolean; onConfirm: () => void; onClose: () => void; busy?: boolean }) {
  return (
    <Modal open={open} onClose={onClose} title={title} footer={<>
      <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
      <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>{busy ? <Spinner size={14} /> : confirmLabel}</button>
    </>}>
      <div className="muted">{body}</div>
    </Modal>
  );
}

/** Password box with an eye button that shows or hides what was typed. */
export function PasswordInput({ className = 'input', ...rest }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-wrap">
      <input {...rest} className={className} type={show ? 'text' : 'password'} />
      <button type="button" className="pw-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} title={show ? 'Hide password' : 'Show password'}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={20} />
      </button>
    </span>
  );
}
