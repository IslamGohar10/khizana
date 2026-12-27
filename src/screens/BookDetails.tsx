import { useLibrary, useLibraryState, useSessionsByBook } from '../app/context';
import { Cover, dayLabel, formatDate, guarded, Header, Icon, ProgressLine } from '../app/ui';
import { ar, countOf } from '../lib/arabic';
import { hijriDate } from '../lib/hijri';
import { bookPlace } from '../lib/library';
import { STATUSES } from '../lib/models';
import { BookNotes } from './Notes';
import { SessionRow, startReading } from './Reading';

export function BookDetails({ id }: { id: number }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const book = state.books.find((b) => b.id === id);
  const sessions = useSessionsByBook().get(id) ?? [];

  if (!book) {
    return (
      <>
        <Header title="" back />
        <div className="empty">
          <p>الكتاب غير موجود</p>
        </div>
      </>
    );
  }

  const rows: [string, string | undefined][] = [
    ['القسم', state.sections.find((s) => s.id === book.sectionId)?.name],
    ['المحقق', book.editor],
    ['دار النشر', book.publisher],
    ['رقم الطبعة', book.edition && ar(book.edition)],
    ['عدد المجلدات', book.volumes ? ar(book.volumes) : undefined],
    ['عدد الصفحات', book.pages ? ar(book.pages) : undefined],
    ['المكان', bookPlace(state, book)],
    ['أتممت قراءته', book.status !== 2 ? undefined : book.finishedAt === undefined ? 'غير محدد' : `${hijriDate(book.finishedAt)} (${formatDate(book.finishedAt)})`],
    ['في قوائم القراءة', state.readingLists.filter((l) => l.entries.some((e) => e.bookId === id)).map((l) => l.name).join('، ')],
  ];

  const remove = async () => {
    const lost = sessions.length ? `\nستُحذف معه جلسات القراءة (${countOf(sessions.length, 'session')}).` : '';
    const kept = state.notes.some((n) => n.bookId === id) ? '\nتبقى فوائده ومعها اسم الكتاب والمؤلف.' : '';
    const listed = state.readingLists.some((l) => l.entries.some((e) => e.bookId === id)) ? '\nيبقى اسمه في قوائم القراءة.' : '';
    if (!confirm(`حذف «${book.title}»؟${lost}${kept}${listed}\nلا يمكن التراجع عن الحذف.`)) return;
    const deleted = await guarded(async () => {
      await lib.deleteBook(book.id);
      return true;
    });
    if (deleted) history.back();
  };

  return (
    <>
      <Header title={book.title} back>
        <a className="icon-btn" href={`#/edit/${book.id}`} aria-label="تعديل" title="تعديل">
          <Icon name="edit" />
        </a>
        <button className="icon-btn" onClick={remove} aria-label="حذف" title="حذف">
          <Icon name="delete" />
        </button>
      </Header>

      <div className="details">
        <Cover imageId={book.imageId} className="large" />
        <h2 className="book-title">{book.title}</h2>
        <p className="book-author">{book.author}</p>

        {sessions.length > 0 && <ProgressLine book={book} sessions={sessions} large />}
        <button className="btn" onClick={async () => (await startReading(lib, id)) && (location.hash = '#/timer')}>
          <Icon name="play" /> {state.timer?.bookId === id ? 'الجلسة الجارية' : 'ابدأ القراءة'}
        </button>

        <div className="segmented statuses" role="radiogroup" aria-label="حالة الكتاب">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              role="radio"
              aria-checked={book.status === s.value}
              className={book.status === s.value ? 'on' : ''}
              onClick={() => guarded(() => lib.setStatus(book.id, s.value))}
            >
              {book.status === s.value && <Icon name="check" />}
              {s.label}
            </button>
          ))}
        </div>

        <dl className="card info">
          {rows
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
        </dl>

        {book.description && (
          <div className="card">
            <h3>وصف</h3>
            <p className="description">{book.description}</p>
          </div>
        )}

        <BookNotes book={book} />
        {sessions.length > 0 && (
          <section className="day">
            <h2>آخر الجلسات</h2>
            {sessions.slice(0, 3).map((s) => (
              <SessionRow key={s.id} session={s} title={dayLabel(s.start)} />
            ))}
          </section>
        )}

        <p className="muted center">أضيف في {formatDate(book.createdAt)}</p>
      </div>
    </>
  );
}
