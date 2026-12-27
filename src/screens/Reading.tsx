import { useEffect, useMemo, useReducer, useState } from 'react';
import { useLibrary, useLibraryState, useSessionsByBook } from '../app/context';
import { useUnsaved } from '../app/router';
import { BookList, BookSearch, Cover, dayLabel, Empty, formatDuration, fromDateInput, guarded, Header, Icon, ProgressLine, Tabs, toDateInput } from '../app/ui';
import { ar, countOf, parseCount } from '../lib/arabic';
import { hijriDate } from '../lib/hijri';
import type { Book, Session, SessionInput } from '../lib/models';
import { newestFirst, nextStart, progressOf, recentTotals, sessionErrors, type SessionErrors } from '../lib/reading';
import type { Library } from '../lib/store';

export function ReadingTabs({ active }: { active: string }) {
  return (
    <Tabs
      label="أقسام القراءة"
      active={active}
      items={[
        ['now', '#/reading', 'الحالية'],
        ['done', '#/reading-done', 'المكتملة'],
        ['lists', '#/lists', 'القوائم'],
        ['sessions', '#/sessions', 'الجلسات'],
      ]}
    />
  );
}
const StartButton = () => (
  <a className="fab" href="#/choose-book">
    <Icon name="play" /> ابدأ القراءة
  </a>
);

/** الوقت منذ [since]، يتجدد كل ثانية. يُحسب من وقت البدء فلا يتأثر بإغلاق التطبيق. */
function Elapsed({ since, className }: { since: number; className?: string }) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return (
    <span className={className} role="timer" dir="ltr">
      {ar(`${h ? `${h}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`)}
    </span>
  );
}

export function RunningSession() {
  const { timer, books } = useLibraryState();
  const book = books.find((b) => b.id === timer?.bookId);
  if (!timer || !book) return null;
  return (
    <a className="running" href="#/timer">
      <Icon name="clock" />
      <strong>جلسة جارية: {book.title}</strong>
      <Elapsed since={timer.start} />
    </a>
  );
}

export function ReadingNow() {
  const { books } = useLibraryState();
  const sessions = useSessionsByBook();
  const current = useMemo(() => {
    const last = (b: Book) => sessions.get(b.id)?.[0].start ?? b.updatedAt;
    return books.filter((b) => b.status === 3).sort((a, b) => last(b) - last(a));
  }, [books, sessions]);
  return (
    <>
      <Header title="قراءاتي" />
      <ReadingTabs active="now" />
      <RunningSession />
      {current.length ? (
        <BookList books={current} extra={(b) => <ProgressLine book={b} sessions={sessions.get(b.id)} />} />
      ) : (
        <Empty icon="read">لا يوجد كتاب قيد القراءة. اختر كتابًا وابدأ أول جلسة.</Empty>
      )}
      <StartButton />
    </>
  );
}

export function ReadingDone() {
  const { books } = useLibraryState();
  const sessions = useSessionsByBook();
  const done = useMemo(() => books.filter((b) => b.status === 2).sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0) || b.updatedAt - a.updatedAt), [books]);
  const summary = (list: Session[] = []) => {
    if (!list.length) return 'بلا جلسات مسجلة';
    const minutes = list.reduce((n, s) => n + (s.minutes ?? 0), 0);
    return countOf(list.length, 'session') + (minutes ? `، المدة ${formatDuration(minutes)}` : '');
  };
  return (
    <>
      <Header title="قراءاتي" />
      <ReadingTabs active="done" />
      {done.length ? (
        <>
          <p className="count">{countOf(done.length, 'book')} تمت قراءتها</p>
          <BookList books={done} extra={(b) => (
              <>
                <span>{b.finishedAt === undefined ? 'بلا تاريخ إتمام' : `أتممته في ${hijriDate(b.finishedAt)}`}</span>
                <span>{summary(sessions.get(b.id))}</span>
              </>
            )} />
        </>
      ) : (
        <Empty icon="read">الكتب التي حالتها «مقروء» تظهر هنا.</Empty>
      )}
    </>
  );
}

export const sessionPages = (s: Pick<Session, 'volume' | 'from' | 'to'>) =>
  `${s.volume ? `المجلد ${ar(s.volume)}، ` : ''}من ${ar(s.from)} إلى ${ar(s.to)}`;

export function SessionRow({ session: s, title }: { session: Session; title: string }) {
  return (
    <a className="session" href={`#/session/${s.id}`} aria-label={`تعديل جلسة ${title}، ${sessionPages(s)}`}>
      <span>
        <strong>{title}</strong>
        <span className="muted">{sessionPages(s)}</span>
      </span>
      <span className="session-end">
        <strong>{countOf(s.to - s.from + 1, 'page')}</strong>
        {s.minutes && <span className="muted">{countOf(s.minutes, 'minute')}</span>}
      </span>
      <Icon name="edit" />
    </a>
  );
}

export function Sessions() {
  const { sessions, books } = useLibraryState();
  const titles = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const days = useMemo(() => {
    const groups: { day: string; list: Session[] }[] = [];
    for (const s of newestFirst(sessions)) {
      const day = dayLabel(s.start);
      if (groups.at(-1)?.day === day) groups.at(-1)!.list.push(s);
      else groups.push({ day, list: [s] });
    }
    return groups;
  }, [sessions]);
  const week = recentTotals(sessions);
  return (
    <>
      <Header title="قراءاتي">
        <a className="icon-btn" href="#/choose-book/manual" aria-label="تسجيل جلسة سابقة" title="تسجيل جلسة سابقة">
          <Icon name="add" />
        </a>
      </Header>
      <ReadingTabs active="sessions" />
      {sessions.length ? (
        <div className="stack fab-space">
          <div className="tiles two">
            <div className="tile">
              <strong>{ar(week.pages)}</strong>
              <span>صفحة في آخر ٧ أيام</span>
            </div>
            <div className="tile">
              <strong>{formatDuration(week.minutes)}</strong>
              <span>ساعة في آخر ٧ أيام</span>
            </div>
          </div>
          {days.map((d) => (
            <section key={d.day} className="day">
              <h2>{d.day}</h2>
              {d.list.map((s) => (
                <SessionRow key={s.id} session={s} title={titles.get(s.bookId) ?? ''} />
              ))}
            </section>
          ))}
        </div>
      ) : (
        <Empty icon="clock">لا توجد جلسات بعد.</Empty>
      )}
      <StartButton />
    </>
  );
}

/** اختيار كتاب لبدء جلسة، أو لتسجيل جلسة سابقة ([manual]). */
export function ChooseBook({ manual }: { manual: boolean }) {
  const lib = useLibrary();
  const sessions = useSessionsByBook();
  const pick = async (b: Book) => {
    if (manual) return location.replace(`#/session-new/${b.id}`);
    if (await startReading(lib, b.id)) location.replace('#/timer');
  };
  const where = (b: Book) => {
    const list = sessions.get(b.id);
    if (!list) return undefined;
    const { volume, from } = nextStart(b, list);
    return from ? <span>تكمل من {volume ? `المجلد ${ar(volume)}، ` : ''}صفحة {ar(from)}</span> : undefined;
  };
  return (
    <>
      <Header title={manual ? 'تسجيل جلسة سابقة' : 'ماذا تقرأ اليوم؟'} back />
      <BookSearch onPick={pick} extra={where} />
      {!manual && (
        <div className="form">
          <a className="btn outline" href="#/choose-book/manual">
            تسجيل جلسة سابقة دون مؤقت
          </a>
        </div>
      )}
    </>
  );
}

/** يبدأ المؤقت، أو يكمل الجلسة الجارية إن كانت للكتاب نفسه. */
export const startReading = (lib: Library, bookId: number) =>
  guarded(async () => {
    if (lib.getState().timer?.bookId !== bookId) await lib.startTimer(bookId);
    return true;
  });

const NoSession = ({ title }: { title: string }) => (
  <>
    <Header title={title} back />
    <Empty icon="clock">لا توجد جلسة جارية.</Empty>
    <StartButton />
  </>
);

/** رابط إضافة فائدة مع الكتاب والمجلد والصفحة. */
export const newNoteLink = (bookId: number, volume?: number, page?: number) => `#/note-new/benefit/${bookId}/${volume ?? ''}/${page ?? ''}`;

export function TimerScreen() {
  const lib = useLibrary();
  const { timer, books } = useLibraryState();
  const sessions = useSessionsByBook();
  const book = books.find((b) => b.id === timer?.bookId);
  if (!timer || !book) return <NoSession title="جلسة قراءة" />;
  const { volume, from } = nextStart(book, sessions.get(book.id) ?? []);
  const cancel = async () => {
    if (!confirm('إلغاء الجلسة دون تسجيل؟')) return;
    await guarded(() => lib.cancelTimer());
    history.back();
  };
  return (
    <>
      <Header title="جلسة قراءة" back />
      <div className="timer-page">
        <Cover imageId={book.imageId} className="large" />
        <h2 className="book-title">{book.title}</h2>
        {from && (
          <span className="muted">
            تبدأ من {volume ? `المجلد ${ar(volume)}، ` : ''}صفحة {ar(from)}
          </span>
        )}
        <Elapsed since={timer.start} className="clock" />
        <span className="muted">يستمر المؤقت حتى لو أغلقت التطبيق</span>
      </div>
      <div className="form">
        <a className="btn outline" href={newNoteLink(book.id, volume, from)}>
          <Icon name="note" /> إضافة فائدة من هذا الكتاب
        </a>
        <a className="btn" href="#/finish">
          <Icon name="check" /> إنهاء الجلسة
        </a>
        <button className="text-btn center-self" onClick={cancel}>
          إلغاء الجلسة
        </button>
      </div>
    </>
  );
}

interface SessionFields {
  volume: string;
  from: string;
  to: string;
  minutes: string;
  date: string;
}
/** ما كُتب في نموذج الإنهاء، ليبقى عند الذهاب لإضافة فائدة والرجوع. */
let finishDraft: { start: number; fields: SessionFields; minutesEdited: boolean } | undefined;

export function FinishSession() {
  const { timer, books, sessions } = useLibraryState();
  const book = books.find((b) => b.id === timer?.bookId);
  // تبقى الشاشة كما هي أثناء الحفظ والانتقال بعد أن يُحذف المؤقت
  const [first] = useState(() => timer && book && { timer, book, sessions: sessions.filter((s) => s.bookId === book.id) });
  if (!first) return <NoSession title="إنهاء الجلسة" />;
  return <SessionForm book={first.book} sessions={first.sessions} timerStart={first.timer.start} />;
}

export function EditSession({ id }: { id: number }) {
  const { sessions, books } = useLibraryState();
  const [old] = useState(() => sessions.find((s) => s.id === id));
  const book = books.find((b) => b.id === old?.bookId);
  if (!old || !book) return <Missing text="الجلسة غير موجودة" />;
  return <SessionForm book={book} sessions={sessions.filter((s) => s.bookId === book.id && s.id !== id)} old={old} />;
}

export function NewSession({ bookId }: { bookId: number }) {
  const { sessions, books } = useLibraryState();
  const book = books.find((b) => b.id === bookId);
  if (!book) return <Missing text="الكتاب غير موجود" />;
  return <SessionForm book={book} sessions={sessions.filter((s) => s.bookId === bookId)} />;
}

const Missing = ({ text }: { text: string }) => (
  <>
    <Header title="" back />
    <Empty>{text}</Empty>
  </>
);

function SessionForm({ book, sessions, old, timerStart }: { book: Book; sessions: Session[]; old?: Session; timerStart?: number }) {
  const lib = useLibrary();
  const multi = (book.volumes ?? 1) > 1;
  const draft = finishDraft?.start === timerStart ? finishDraft : undefined;
  const [fields, setFields] = useState<SessionFields>(() => {
    const minutes = timerStart === undefined ? old?.minutes : Math.round((Date.now() - timerStart) / 60_000) || undefined;
    // الوقت يستمر بعد كتابة المسودة، فتُحسب المدة من جديد ما لم يكتبها المستخدم
    if (draft) return draft.minutesEdited ? draft.fields : { ...draft.fields, minutes: ar(minutes ?? '') };
    const next = nextStart(book, sessions);
    return {
      volume: ar((old ? old.volume : next.volume) ?? ''),
      from: ar((old ? old.from : next.from) ?? ''),
      to: ar(old?.to ?? ''),
      minutes: ar(minutes ?? ''),
      date: toDateInput(old?.start ?? timerStart ?? Date.now()),
    };
  });
  const [errors, setErrors] = useState<SessionErrors>({});
  const [fromEdited, setFromEdited] = useState(!!old);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const allowLeave = useUnsaved(dirty && timerStart === undefined); // نموذج الإنهاء له مسودة

  const update = (patch: Partial<SessionFields>) => {
    const f = { ...fields, ...patch };
    // تغيير المجلد يقترح صفحة البداية فيه، ما لم يكتبها المستخدم
    if (patch.volume !== undefined && !fromEdited) f.from = ar(nextStart(book, sessions, parseCount(f.volume) || 1).from ?? '');
    if (patch.from !== undefined) setFromEdited(true);
    if (timerStart !== undefined) finishDraft = { start: timerStart, fields: f, minutesEdited: patch.minutes !== undefined || !!draft?.minutesEdited };
    setFields(f);
    setErrors({});
    setDirty(true);
  };

  const sameDay = old && fields.date === toDateInput(old.start);
  const input = {
    id: old?.id,
    bookId: book.id,
    start: timerStart ?? (sameDay ? old.start : fromDateInput(fields.date)),
    volume: multi ? parseCount(fields.volume) : undefined,
    from: parseCount(fields.from),
    to: parseCount(fields.to),
    minutes: parseCount(fields.minutes),
  };
  const current = sessionErrors(book, input as SessionInput);
  const valid = !Object.keys(current).length;
  const last = nextStart(book, sessions, input.volume || undefined).last;

  const save = async () => {
    setErrors(current);
    if (!valid) return;
    setBusy(true);
    const id = await guarded(() => lib.saveSession(input as SessionInput, timerStart !== undefined));
    setBusy(false);
    if (id === undefined) return;
    finishDraft = undefined;
    allowLeave();
    const now = lib.getState();
    const saved = now.books.find((b) => b.id === book.id)!;
    const all = now.sessions.filter((s) => s.bookId === book.id);
    if (saved.status !== 2 && progressOf(saved, all).done && confirm('قرأت كل صفحات الكتاب.\nهل تريد تغيير حالته إلى «مقروء»؟')) {
      await guarded(() => lib.setStatus(book.id, 2, timerStart === undefined ? Math.min(Date.now(), Math.max(...all.map((s) => s.start))) : undefined)); // جلسة سابقة: الكتاب اكتمل يومها لا اليوم
    }
    if (old) history.back();
    else location.replace(timerStart === undefined ? '#/sessions' : '#/reading');
  };
  const remove = async () => {
    if (!confirm('حذف هذه الجلسة؟')) return;
    if (!(await guarded(async () => (await lib.deleteSession(old!.id), true)))) return;
    allowLeave();
    history.back();
  };

  const field = (key: keyof SessionFields, label: string, type?: 'date') => {
    const error = errors[key === 'date' ? 'start' : key];
    return (
      <label className="field">
        <span>{label}</span>
        <input
          type={type ?? 'text'}
          inputMode={type ? undefined : 'numeric'}
          max={type && toDateInput(Date.now())}
          value={fields[key]}
          onChange={(e) => update({ [key]: e.target.value })}
          aria-invalid={!!error}
        />
        {error && <small className="error">{error}</small>}
      </label>
    );
  };
  const after = valid && progressOf(book, [...sessions, input as Session]);

  return (
    <>
      <Header title={old ? 'تعديل الجلسة' : timerStart === undefined ? 'تسجيل جلسة' : 'إنهاء الجلسة'} back>
        {old && (
          <button className="icon-btn" onClick={remove} aria-label="حذف الجلسة" title="حذف">
            <Icon name="delete" />
          </button>
        )}
      </Header>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <dl className="card info">
          <div>
            <dt>الكتاب</dt>
            <dd>{book.title}</dd>
          </div>
          {last !== undefined && !old && (
            <div>
              <dt>آخر صفحة مقروءة{multi && input.volume ? ` في المجلد ${ar(input.volume)}` : ''}</dt>
              <dd>{ar(last)}</dd>
            </div>
          )}
          {book.pages && (
            <div>
              <dt>عدد صفحات الكتاب</dt>
              <dd>{ar(book.pages)}</dd>
            </div>
          )}
        </dl>
        {multi && field('volume', `المجلد (من ١ إلى ${ar(book.volumes!)})`)}
        <div className="two-cols">
          {field('from', 'من صفحة')}
          {field('to', 'إلى صفحة')}
        </div>
        {field('minutes', 'مدة القراءة بالدقائق (اختياري)')}
        {timerStart === undefined && field('date', 'التاريخ', 'date')}
        {after && (
          <p className="achieved" role="status">
            <span>{old ? 'صفحات الجلسة' : 'إنجاز الجلسة'}</span>
            <strong>{countOf(input.to! - input.from! + 1, 'page')}</strong>
            {after.total && (
              <span>
                يصبح تقدمك {ar(after.read)} / {ar(after.total)} ({ar(after.percent!)}٪)
              </span>
            )}
          </p>
        )}
        {timerStart !== undefined && (
          <a className="btn outline" href={newNoteLink(book.id, input.volume || undefined, input.to || input.from || undefined)}>
            <Icon name="note" /> إضافة فائدة
          </a>
        )}
        <button className="btn" disabled={busy}>
          <Icon name="check" /> حفظ الجلسة
        </button>
      </form>
    </>
  );
}
