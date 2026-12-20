import { useLibrary, useLibraryState } from '../app/context';
import { Cover, formatDate, guarded, Header, Icon } from '../app/ui';
import { STATUSES } from '../lib/models';

export function BookDetails({ id }: { id: number }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const book = state.books.find((b) => b.id === id);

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

  const name = (items: { id: number; name: string }[], itemId?: number) => items.find((i) => i.id === itemId)?.name;
  const rows: [string, string | number | undefined][] = [
    ['القسم', name(state.sections, book.sectionId)],
    ['المحقق', book.editor],
    ['دار النشر', book.publisher],
    ['رقم الطبعة', book.edition],
    ['عدد المجلدات', book.volumes],
    ['رقم المكتبة', name(state.bookcases, book.bookcaseId)],
    ['رقم الرف', name(state.shelves, book.shelfId)],
  ];

  const remove = async () => {
    if (!confirm(`حذف «${book.title}»؟\nلا يمكن التراجع عن الحذف.`)) return;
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

        <div className="segmented" role="radiogroup" aria-label="حالة الكتاب">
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

        <p className="muted center">أضيف في {formatDate(book.createdAt)}</p>
      </div>
    </>
  );
}
