import { useMemo } from 'react';
import { useLibraryState } from '../app/context';
import { BookList, Header, Icon, LibraryTabs } from '../app/ui';
import { ar, countOf } from '../lib/arabic';
import { queryBooks, shelfLabel, unitLabel } from '../lib/library';

/** خريطة الوحدات ورفوفها. */
export function Shelves() {
  const { bookcases, shelves, books } = useLibraryState();
  const counts = useMemo(() => {
    const m = new Map<number | undefined, number>();
    for (const b of books) m.set(b.shelfId, (m.get(b.shelfId) ?? 0) + 1);
    return m;
  }, [books]);

  return (
    <>
      <Header title="مكتبتي" />
      <LibraryTabs active="shelves" />
      {bookcases.length === 0 ? (
        <div className="empty">
          <Icon name="shelf" />
          <p>أضف أول وحدة لترتيب كتبك على الأرفف.</p>
        </div>
      ) : (
        <div className="units">
          {bookcases.map((u) => (
            <section key={u.id} className="unit">
              <header>
                <h2>{unitLabel(u.name)}</h2>
                <a className="icon-btn" href={`#/unit/${u.id}`} aria-label={`تعديل ${unitLabel(u.name)}`} title="تعديل">
                  <Icon name="edit" />
                </a>
              </header>
              {shelves
                .filter((s) => s.bookcaseId === u.id)
                .map((s) => (
                  <a key={s.id} className="shelf" href={`#/shelf/${s.id}`} aria-label={`${shelfLabel(s.name)}، ${ar(counts.get(s.id) ?? 0)} كتاب`}>
                    <span>{shelfLabel(s.name)}</span>
                    <span>{ar(counts.get(s.id) ?? 0)}</span>
                  </a>
                ))}
            </section>
          ))}
        </div>
      )}
      <a className="fab" href="#/unit-new">
        <Icon name="add" /> إضافة وحدة
      </a>
    </>
  );
}

/** كتب رف واحد. */
export function ShelfScreen({ id }: { id: number }) {
  const state = useLibraryState();
  const shelf = state.shelves.find((s) => s.id === id);
  const unit = state.bookcases.find((u) => u.id === shelf?.bookcaseId);
  const books = useMemo(() => queryBooks(state.books, '', { shelfId: id }, 'title'), [state.books, id]);
  if (!shelf || !unit) {
    return (
      <>
        <Header title="" back />
        <div className="empty">
          <p>الرف غير موجود</p>
        </div>
      </>
    );
  }
  return (
    <>
      <Header title={`${unitLabel(unit.name)}، ${shelfLabel(shelf.name)}`} back />
      <p className="count">{books.length ? `${countOf(books.length, 'book')} على هذا الرف` : 'لا توجد كتب على هذا الرف'}</p>
      <BookList books={books} />
      <a className="fab" href={`#/new/${id}`}>
        <Icon name="add" /> إضافة كتاب هنا
      </a>
    </>
  );
}
