import { useMemo, useState } from 'react';
import { useLibrary, useLibraryState, useSessionsByBook } from '../app/context';
import { dismissBackupReminder, loadBackupReminderDismissed, loadLastBackup } from '../app/files';
import { Cover, formatDate, Header, Icon, ProgressLine } from '../app/ui';
import { ar, countOf } from '../lib/arabic';
import { backupReminder } from '../lib/library';
import { newestFirst } from '../lib/reading';
import { NoteCard } from './Notes';
import { startReading } from './Reading';

/** الكتاب الذي له جلسة جارية، وإلا آخر كتاب قُرئ منه ولم يكتمل. */
function useCurrentBook() {
  const { books, sessions, timer } = useLibraryState();
  return useMemo(() => {
    const reading = books.filter((b) => b.status === 3);
    const lastId = timer?.bookId ?? newestFirst(sessions).find((s) => reading.some((b) => b.id === s.bookId))?.bookId;
    return books.find((b) => b.id === lastId) ?? reading.sort((a, b) => b.updatedAt - a.updatedAt)[0];
  }, [books, sessions, timer]);
}

export function Home() {
  const lib = useLibrary();
  const { books, notes, timer } = useLibraryState();
  const sessions = useSessionsByBook();
  const current = useCurrentBook();
  const [dismissed, setDismissed] = useState(loadBackupReminderDismissed);
  const [lastBackup] = useState(loadLastBackup);
  const reminder = backupReminder(books, lastBackup, dismissed);
  const latest = useMemo(() => [...notes].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3), [notes]);
  const count = (status: number) => books.filter((b) => b.status === status).length;

  return (
    <>
      <header className="home-head">
        <div className="home-title">
          <h1>
            <small>أهلًا بك في</small>
            الخزانة الجوهرية
          </h1>
          <a className="icon-btn" href="#/settings" aria-label="الإعدادات" title="الإعدادات">
            <Icon name="settings" />
          </a>
        </div>
        <section className="continue">
          {current ? (
            <>
              <h2>تتابع القراءة</h2>
              <a className="continue-book" href={`#/book/${current.id}`}>
                <Cover imageId={current.imageId} thumb className="small" />
                <span className="book-text">
                  <strong>{current.title}</strong>
                  <span>{current.author}</span>
                  <ProgressLine book={current} sessions={sessions.get(current.id)} large />
                </span>
              </a>
              <button className="btn" onClick={async () => (await startReading(lib, current.id)) && (location.hash = '#/timer')}>
                <Icon name="play" /> {timer ? 'الجلسة الجارية' : 'استكمال القراءة'}
              </button>
            </>
          ) : books.length ? (
            <>
              <h2>ماذا تقرأ اليوم؟</h2>
              <a className="btn" href="#/choose-book">
                <Icon name="play" /> ابدأ القراءة
              </a>
            </>
          ) : (
            <>
              <h2>ابدأ بإضافة أول كتاب إلى مكتبتك</h2>
              <a className="btn" href="#/new">
                <Icon name="add" /> إضافة كتاب
              </a>
            </>
          )}
        </section>
      </header>

      <div className="settings">
        {reminder !== undefined && (
          <div className="card reminder" role="status">
            <span>{lastBackup ? `مضى ${countOf(reminder, 'day')} على آخر نسخة احتياطية.` : 'لم تُنشئ نسخة احتياطية بعد.'}</span>
            <a className="text-btn" href="#/backup">
              أنشئ نسخة
            </a>
            <button
              className="icon-btn"
              aria-label="إخفاء التذكير أسبوعًا"
              title="إخفاء أسبوعًا"
              onClick={() => {
                dismissBackupReminder(Date.now());
                setDismissed(Date.now());
              }}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        <h2>مكتبتي</h2>
        <div className="tiles">
          {(
            [
              [books.length, 'كتاب', '#/books'],
              [count(3), 'قيد القراءة', '#/reading'],
              [count(2), 'مقروء', '#/reading-done'],
            ] as const
          ).map(([n, label, href]) => (
            <a key={href} className="tile" href={href}>
              <strong>{ar(n)}</strong>
              <span>{label}</span>
            </a>
          ))}
        </div>
        <h2>إجراءات سريعة</h2>
        <div className="tiles">
          <a className="quick" href="#/new">
            <Icon name="add" /> إضافة كتاب
          </a>
          <a className="quick" href="#/note-new/benefit">
            <Icon name="note" /> إضافة فائدة
          </a>
          <a className="quick" href="#/stats">
            <Icon name="chart" /> إحصاءاتي
          </a>
        </div>
        {latest.length > 0 && (
          <>
            <div className="note-head">
              <h2>آخر الفوائد</h2>
              <a className="text-btn" href="#/notes">
                عرض الكل
              </a>
            </div>
            {latest.map((n) => (
              <NoteCard key={n.id} note={n} book={books.find((b) => b.id === n.bookId)} />
            ))}
          </>
        )}
      </div>
    </>
  );
}

export function More() {
  const last = loadLastBackup();
  const links = [
    ['chart', 'الإحصاءات', 'الكتب والأقسام والوحدات', '#/stats'],
    ['download', 'النسخ الاحتياطي والتصدير', last ? `آخر نسخة: ${formatDate(last)}` : 'لم تُنشأ نسخة بعد', '#/backup'],
    ['settings', 'الإعدادات', 'المظهر والبيانات', '#/settings'],
  ] as const;
  return (
    <>
      <Header title="المزيد" />
      <div className="settings">
        <div className="card actions">
          {links.map(([icon, title, detail, href]) => (
            <a key={href} className="action" href={href}>
              <Icon name={icon} />
              <span>
                <strong>{title}</strong>
                <small className="muted">{detail}</small>
              </span>
            </a>
          ))}
        </div>
      </div>
    </>
  );
}
