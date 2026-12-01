import { createContext, useContext } from 'react';

export interface AppNotice {
  tone: 'good' | 'warn' | 'danger';
  text: string;
  code?: string;
  translations?: readonly [string, string];
  issueCodes?: readonly string[];
}

// A dialog is in the browser's top layer: the page's alert is inert behind it.
// Keep the presentation context independent from the application/storage layer.
export const DialogNoticeContext = createContext<AppNotice | null>(null);

export function DialogNotice() {
  const notice = useContext(DialogNoticeContext);
  if (!notice || notice.tone === 'good') return null;
  return (
    <div className={`notice notice-${notice.tone}`} role="alert">
      <span>{notice.text}</span>
      {notice.code && (
        <small>
          <bdi>{notice.code}</bdi>
        </small>
      )}
    </div>
  );
}
