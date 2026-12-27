import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ar } from '../lib/arabic';
import { bookPlace } from '../lib/library';
import { statusLabel, UserFacingError, type Book, type NamedItem, type Status } from '../lib/models';
import { useLibrary, useLibraryState } from './context';

// ---------- أيقونات (Material Icons، رخصة Apache 2.0) ----------

const PATHS = {
  shelf: 'M3 3h2v1h14V3h2v18h-2v-1H5v1H3V3zm2 3v5h14V6H5zm0 7v5h14v-5H5z',
  book: 'M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z',
  settings:
    'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58a.49.49 0 0 0 .12-.61l-1.92-3.32a.49.49 0 0 0-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54a.48.48 0 0 0-.48-.41h-3.84a.47.47 0 0 0-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96a.48.48 0 0 0-.59.22L2.74 8.87a.47.47 0 0 0 .12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58a.49.49 0 0 0-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32a.47.47 0 0 0-.12-.61l-2.01-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z',
  search:
    'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  filter: 'M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  delete: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  camera:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10z',
  image: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  chart: 'M5 9.2h3V19H5V9.2zM10.6 5h2.8v14h-2.8V5zm5.6 8H19v6h-2.8v-6z',
  download: 'M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z',
  upload: 'M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z',
  check: 'M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
};

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg className={`icon ${className ?? ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

// ---------- رسائل الخطأ ----------

const toastListeners = new Set<(message: string) => void>();
export const toast = (message: string) => toastListeners.forEach((l) => l(message));

export function Toaster() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const show = (m: string) => {
      setMessage(m);
      clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), 4000);
    };
    toastListeners.add(show);
    return () => {
      toastListeners.delete(show);
      clearTimeout(timer);
    };
  }, []);
  return message ? (
    <div className="toast" role="status">
      {message}
    </div>
  ) : null;
}

/** ينفذ الإجراء ويعرض أي خطأ للمستخدم. يعيد undefined عند الفشل. */
export async function guarded<T>(action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch (e) {
    toast(e instanceof UserFacingError ? e.message : `حدث خطأ غير متوقع: ${e}`);
    return undefined;
  }
}

// ---------- عناصر مشتركة ----------

export function Header({ title, back, children }: { title: string; back?: boolean; children?: ReactNode }) {
  return (
    <header className="appbar">
      {back && (
        <button className="icon-btn" onClick={() => history.back()} aria-label="رجوع">
          <Icon name="back" className="flip-rtl" />
        </button>
      )}
      <h1>{title}</h1>
      <div className="appbar-actions">{children}</div>
    </header>
  );
}

/** غلاف الكتاب. في القائمة (thumb) لا تُحمَّل الصورة إلا عند ظهورها على الشاشة. */
export function Cover({ imageId, thumb = false, className = '' }: { imageId?: string; thumb?: boolean; className?: string }) {
  const lib = useLibrary();
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(!thumb);
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (visible || !ref.current) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: '300px' },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    setUrl(undefined);
    if (!imageId || !visible) return;
    let live = true;
    let objectUrl: string | undefined;
    lib.getImage(imageId, thumb).then((blob) => {
      if (live && blob) setUrl((objectUrl = URL.createObjectURL(blob)));
    });
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [lib, imageId, thumb, visible]);

  return (
    <div ref={ref} className={`cover ${className}`}>
      {url ? <img src={url} alt="" /> : <Icon name="book" />}
    </div>
  );
}

export function StatusChip({ status }: { status: Status }) {
  return <span className={`chip status-${status}`}>{statusLabel(status)}</span>;
}

/** التنقل داخل «مكتبتي». */
export function LibraryTabs({ active }: { active: 'books' | 'sections' | 'shelves' }) {
  const tabs = [
    ['books', '#/', 'الكتب'],
    ['sections', '#/sections', 'التصنيفات'],
    ['shelves', '#/shelves', 'الأرفف'],
  ];
  return (
    <nav className="tabs" aria-label="أقسام المكتبة">
      {tabs.map(([id, href, label]) => (
        <a key={id} href={href} aria-current={id === active ? 'page' : undefined}>
          {label}
        </a>
      ))}
    </nav>
  );
}

export function BookList({ books }: { books: Book[] }) {
  const state = useLibraryState();
  return (
    <ul className="book-list">
      {books.map((b) => (
        <li key={b.id}>
          <a href={`#/book/${b.id}`} className="book-row">
            <Cover imageId={b.imageId} thumb className="small" />
            <div className="book-text">
              <strong>{b.title}</strong>
              <span>{b.author}</span>
              <div className="book-meta">
                <StatusChip status={b.status} />
                <span>{bookPlace(state, b)}</span>
              </div>
            </div>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ItemSelect(props: {
  label: string;
  items: NamedItem[];
  value?: number;
  onChange: (id: number | undefined) => void;
  noneLabel?: string;
  required?: boolean;
  error?: string;
  onAdd?: () => void;
}) {
  const { label, items, value, onChange, noneLabel, required, error, onAdd } = props;
  return (
    <label className="field">
      <span>
        {label}
        {required && ' *'}
      </span>
      <div className="field-row">
        <select
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
          aria-invalid={!!error}
        >
          <option value="">{noneLabel ?? 'اختر…'}</option>
          {items.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
        </select>
        {onAdd && (
          <button type="button" className="icon-btn outlined" onClick={onAdd} aria-label={`إضافة ${label}`} title={`إضافة ${label}`}>
            <Icon name="add" />
          </button>
        )}
      </div>
      {error && <small className="error">{error}</small>}
    </label>
  );
}

export const formatDate = (ms: number) => {
  const d = new Date(ms);
  return ar(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`);
};
