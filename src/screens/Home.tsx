import { useEffect, useMemo, useRef, useState } from 'react';
import { useLibrary, useLibraryState, useSessionsByBook } from '../app/context';
import { dismissBackupReminder, loadBackupReminderDismissed, loadLastBackup } from '../app/files';
import { Cover, formatDate, guarded, Header, Icon, ProgressLine, toast, toDateInput } from '../app/ui';
import { ar, countOf, parseCount } from '../lib/arabic';
import { finishStats, HIJRI_MONTHS, hijriToday } from '../lib/hijri';
import { backupReminder } from '../lib/library';
import type { Book } from '../lib/models';
import { NoteCard } from './Notes';
import { startReading } from './Reading';

/** الوقت الآن، ويتجدد عند تغيّر اليوم والتطبيق مفتوح أو في الخلفية. */
function useToday() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const check = () => setNow((old) => (toDateInput(old) === toDateInput(Date.now()) ? old : Date.now()));
    const t = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return now;
}

/** كتب «قيد القراءة» يقلّبها المستخدم: صاحب الجلسة الجارية أولاً، ثم آخر ما قُرئ منه. */
function CurrentBooks({ books }: { books: Book[] }) {
  const lib = useLibrary();
  const { timer } = useLibraryState();
  const sessions = useSessionsByBook();
  const track = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(0);
  const settle = useRef<number>(undefined);
  const at = Math.min(shown, books.length - 1);
  const show = (i: number) => {
    const el = track.current!;
    setShown(i); // فوراً، حتى تُحسب الضغطة التالية من الكتاب الجديد أثناء الحركة
    // في الاتجاه من اليمين لليسار تكون قيمة التمرير سالبة
    el.scrollTo({ left: (getComputedStyle(el).direction === 'rtl' ? -1 : 1) * i * el.clientWidth });
  };
  return (
    <>
      <h2>تتابع القراءة</h2>
      <ul
        className="flip"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          clearTimeout(settle.current);
          settle.current = window.setTimeout(() => el.clientWidth && setShown(Math.round(Math.abs(el.scrollLeft) / el.clientWidth)), 120);
        }}
      >
        {books.map((b) => (
          <li key={b.id}>
            <a className="continue-book" href={`#/book/${b.id}`}>
              <Cover imageId={b.imageId} thumb className="small" />
              <span className="book-text">
                <strong>{b.title}</strong>
                <span>{b.author}</span>
                <ProgressLine book={b} sessions={sessions.get(b.id)} large />
              </span>
            </a>
            {timer ? (
              <a className="btn" href="#/timer">
                <Icon name="clock" /> {timer.bookId === b.id ? 'الجلسة الجارية' : 'العودة إلى الجلسة الجارية'}
              </a>
            ) : (
              <button className="btn" onClick={async () => (await startReading(lib, b.id)) && (location.hash = '#/timer')}>
                <Icon name="play" /> استكمال القراءة
              </button>
            )}
          </li>
        ))}
      </ul>
      {books.length > 1 && (
        <div className="flip-nav">
          <button className="icon-btn" disabled={at === 0} onClick={() => show(at - 1)} aria-label="الكتاب السابق" title="السابق">
            <Icon name="next" />
          </button>
          <span>
            <span className="sr-only" role="status">{`الكتاب ${ar(at + 1)} من ${ar(books.length)}: ${books[at].title}`}</span>
            {books.length > 8 ? `${ar(at + 1)} / ${ar(books.length)}` : books.map((b, i) => <i key={b.id} className={i === at ? 'dot on' : 'dot'} />)}
          </span>
          <button className="icon-btn" disabled={at === books.length - 1} onClick={() => show(at + 1)} aria-label="الكتاب التالي" title="التالي">
            <Icon name="next" className="flip-rtl" />
          </button>
        </div>
      )}
    </>
  );
}

/** ما أُتمّ هذا الشهر وهذه السنة الهجرية، والهدف السنوي. */
function Finished({ now }: { now: number }) {
  const lib = useLibrary();
  const { books, goal } = useLibraryState();
  const f = useMemo(() => finishStats(books, now), [books, now]);
  const year = `${ar(f.now.year)} هـ`;
  const editGoal = () => {
    const text = prompt('كم كتابًا تريد أن تقرأ في السنة الهجرية؟\nاتركه فارغًا لإلغاء الهدف.', ar(goal ?? ''));
    if (text === null) return;
    const n = parseCount(text);
    if (Number.isNaN(n)) return toast('أدخل عددًا صحيحًا');
    guarded(() => lib.setGoal(n));
  };
  return (
    <>
      <h2>ما أتممته</h2>
      <div className="tiles two">
        <a className="tile" href="#/reading-done">
          <strong>{ar(f.month)}</strong>
          <span>في {HIJRI_MONTHS[f.now.month - 1]}</span>
        </a>
        <a className="tile" href="#/stats">
          <strong>{ar(f.year)}</strong>
          <span>في {year}</span>
        </a>
      </div>
      {goal ? (
        <button className="card goal" onClick={editGoal} aria-label={`هدف ${year}: ${ar(f.year)} من ${ar(goal)}. تعديل الهدف`}>
          <span className="note-head">
            <strong>هدف {year}</strong>
            <span>
              {ar(f.year)} / {ar(goal)}
            </span>
          </span>
          <span className="bar-track">
            <span className="bar-fill" style={{ width: `${Math.min(100, (f.year / goal) * 100)}%` }} />
          </span>
          <span className="muted">{f.year >= goal ? 'أتممت هدفك لهذا العام' : `المتبقي: ${countOf(goal - f.year, 'book')}`}</span>
        </button>
      ) : (
        <button className="text-btn center-self" onClick={editGoal}>
          <Icon name="add" /> حدّد هدفًا لهذا العام
        </button>
      )}
    </>
  );
}

export function Home() {
  const { books, notes, timer } = useLibraryState();
  const sessions = useSessionsByBook();
  const now = useToday();
  const current = useMemo(() => {
    const last = (b: Book) => (b.id === timer?.bookId ? Number.MAX_VALUE : (sessions.get(b.id)?.[0].start ?? b.updatedAt));
    return books.filter((b) => b.status === 3 || b.id === timer?.bookId).sort((a, b) => last(b) - last(a));
  }, [books, sessions, timer]);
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
            <small className="today">{hijriToday(now)}</small>
            <small>أهلًا بك في</small>
            الخزانة الجوهرية
          </h1>
          <a className="icon-btn" href="#/settings" aria-label="الإعدادات" title="الإعدادات">
            <Icon name="settings" />
          </a>
        </div>
        <section className="continue">
          {current.length ? (
            <CurrentBooks books={current} />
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
        {books.length > 0 && <Finished now={now} />}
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
