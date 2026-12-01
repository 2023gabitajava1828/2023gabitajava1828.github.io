import { useEffect, useRef, useId, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './Icons';
import { usePrefs } from './preferences';
import { DialogNotice } from './noticeContext';

export function Button({
  children,
  icon,
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <button {...props} className={`button button-${variant} ${className}`}>
      {icon && <Icon name={icon} size={19} />}
      <span>{children}</span>
    </button>
  );
}
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'good' | 'warn' | 'danger' | 'accent';
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Empty({
  icon = 'cards',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon name={icon} size={38} />
      </div>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function PageTitle({
  eyebrow,
  title,
  description,
  actions,
  level = 1,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  level?: 1 | 2;
}) {
  const Heading = level === 1 ? 'h1' : 'h2';
  return (
    <header className="page-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <Heading>{title}</Heading>
        {description && <p>{description}</p>}
      </div>
      <div className="page-actions">{actions}</div>
    </header>
  );
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    closeRef = useRef(onClose);
  const titleId = useId();
  const { t } = usePrefs();
  closeRef.current = onClose;
  useEffect(() => {
    const el = ref.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el?.showModal();
    const close = (e: Event) => {
      e.preventDefault();
      closeRef.current();
    };
    el?.addEventListener('cancel', close);
    return () => {
      el?.removeEventListener('cancel', close);
      el?.close();
      // React may detach the dialog before the browser's native close restores
      // focus. Return to the still-connected trigger, unless another modal owns it.
      const topDialog = [...document.querySelectorAll('dialog[open]')].at(-1);
      if (previousFocus?.isConnected && (!topDialog || topDialog.contains(previousFocus)))
        previousFocus.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`modal ${wide ? 'modal-wide' : ''}`}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            onClose();
        }
      }}
    >
      <div className="modal-heading">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label={t('بستن', 'Close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <DialogNotice />
      {children}
    </dialog>
  );
}
export function Confirm({
  title,
  description,
  onConfirm,
  onClose,
  busy = false,
}: {
  title: string;
  description: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const { t } = usePrefs();
  return (
    <Modal title={title} onClose={onClose}>
      <p>{description}</p>
      <div className="actions">
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {t('تایید', 'Confirm')}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          {t('انصراف', 'Cancel')}
        </Button>
      </div>
    </Modal>
  );
}
export function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search">
      <Icon name="search" size={20} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function safeLink(url: unknown): string | undefined {
  if (typeof url !== 'string') return;
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : undefined;
  } catch {
    return;
  }
}
