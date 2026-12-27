import { useMemo, useState } from 'react';
import { useLibrary, useLibraryState, useSessionsByBook } from '../app/context';
import { BookSearch, Cover, Empty, guarded, Header, Icon, ProgressLine, StatusChip } from '../app/ui';
import { ar, countOf } from '../lib/arabic';
import { hijriDate } from '../lib/hijri';
import { entryKey } from '../lib/lists';
import type { Book, ListEntry, ReadingList } from '../lib/models';
import { ReadingTabs } from './Reading';

/** قوائم القراءة وعدد ما قُرئ من كل منها. */
export function Lists() {
  const lib = useLibrary();
  const { readingLists, books } = useLibraryState();
  const read = useMemo(() => new Set(books.filter((b) => b.status === 2).map((b) => b.id)), [books]);
  const summary = ({ entries }: ReadingList) => {
    if (!entries.length) return 'لا كتب فيها بعد';
    const done = entries.filter((e) => e.bookId !== undefined && read.has(e.bookId)).length;
    return `${countOf(entries.length, 'book')}، المقروء ${ar(done)}`;
  };
  const add = async () => {
    const name = prompt('اسم القائمة');
    if (!name?.trim()) return;
    const id = await guarded(() => lib.addReadingList(name));
    if (id !== undefined) location.hash = `#/list/${id}`;
  };
  return (
    <>
      <Header title="قراءاتي" />
      <ReadingTabs active="lists" />
      {readingLists.length ? (
        <ul className="stack plain fab-space">
          {readingLists.map((l) => (
            <li key={l.id}>
              <a className="session" href={`#/list/${l.id}`}>
                <span>
                  <strong>{l.name}</strong>
                  <span className="muted">{summary(l)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <Empty icon="read">أضف قائمة بالكتب التي تنوي قراءتها.</Empty>
      )}
      <button className="fab" onClick={add}>
        <Icon name="add" /> إضافة قائمة
      </button>
    </>
  );
}

const MissingList = () => (
  <>
    <Header title="" back />
    <Empty>القائمة غير موجودة</Empty>
  </>
);

export function ListScreen({ id }: { id: number }) {
  const lib = useLibrary();
  const { readingLists, books } = useLibraryState();
  const sessions = useSessionsByBook();
  const [editing, setEditing] = useState(false);
  const list = readingLists.find((l) => l.id === id);
  if (!list) return <MissingList />;
  const { entries } = list;

  const change = (fn: (now: ListEntry[]) => ListEntry[]) => guarded(() => lib.updateReadingList(id, { entries: fn }));
  const move = (e: ListEntry, by: number) =>
    change((now) => {
      const i = now.findIndex((x) => entryKey(x) === entryKey(e));
      if (i < 0 || !now[i + by]) return now;
      const next = [...now];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const rename = () => {
    const name = prompt('إعادة تسمية القائمة', list.name);
    if (name?.trim() && name.trim() !== list.name) guarded(() => lib.updateReadingList(id, { name }));
  };
  const remove = async () => {
    if (!confirm(`حذف قائمة «${list.name}»؟\nتبقى الكتب في مكتبتك.`)) return;
    if (await guarded(async () => (await lib.deleteReadingList(id), true))) history.back();
  };

  const state = (b: Book) => {
    if (b.status === 3) return <ProgressLine book={b} sessions={sessions.get(b.id)} />;
    if (b.status !== 2) return <div className="book-meta"><StatusChip status={b.status} /></div>;
    return (
      <span className="done-mark">
        <Icon name="check" /> مقروء{b.finishedAt === undefined ? '' : ` في ${hijriDate(b.finishedAt)}`}
      </span>
    );
  };

  return (
    <>
      <Header title={list.name} back>
        <button className="icon-btn" onClick={rename} aria-label="إعادة تسمية القائمة" title="إعادة تسمية">
          <Icon name="edit" />
        </button>
        <button className="icon-btn" onClick={remove} aria-label="حذف القائمة" title="حذف">
          <Icon name="delete" />
        </button>
      </Header>
      {entries.length ? (
        <>
          <div className="note-head list-head">
            <span className="muted">{countOf(entries.length, 'book')}</span>
            <button className="text-btn" onClick={() => setEditing(!editing)} aria-pressed={editing}>
              {editing ? 'تم' : 'ترتيب وحذف'}
            </button>
          </div>
          <ul className="book-list">
            {entries.map((e, i) => {
              const book = books.find((b) => b.id === e.bookId);
              const title = book?.title ?? e.title ?? '';
              const text = (
                <>
                  <Cover imageId={book?.imageId} thumb className="small" />
                  <div className="book-text">
                    <strong>{title}</strong>
                    <span>{book?.author ?? e.author}</span>
                    {!editing && (book ? state(book) : <div className="book-meta"><span className="chip status-1">ليس في مكتبتي</span></div>)}
                  </div>
                </>
              );
              if (!editing && book) {
                return (
                  <li key={`b${book.id}`}>
                    <a className="book-row" href={`#/book/${book.id}`}>
                      {text}
                    </a>
                  </li>
                );
              }
              return (
                <li key={book ? `b${book.id}` : `w${e.title}\u0000${e.author ?? ''}`}>
                  <div className={editing ? 'book-row' : 'book-row wrap'}>
                    {text}
                    {editing ? (
                      <span className="row-actions">
                        <button className="icon-btn" disabled={i === 0} onClick={() => move(e, -1)} aria-label={`تقديم ${title}`} title="تقديم">
                          <Icon name="up" />
                        </button>
                        <button className="icon-btn" disabled={i === entries.length - 1} onClick={() => move(e, 1)} aria-label={`تأخير ${title}`} title="تأخير">
                          <Icon name="down" />
                        </button>
                        <button className="icon-btn" onClick={() => change((now) => now.filter((x) => entryKey(x) !== entryKey(e)))} aria-label={`إزالة ${title} من القائمة`} title="إزالة من القائمة">
                          <Icon name="close" />
                        </button>
                      </span>
                    ) : (
                      <a className="text-btn" href={`#/new-listed/${id}/${i}`}>
                        <Icon name="add" /> أضفه إلى مكتبتي
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <Empty icon="read">أضف الكتب التي تنوي قراءتها في «{list.name}».</Empty>
      )}
      <a className="fab" href={`#/list-add/${id}`}>
        <Icon name="add" /> إضافة كتب
      </a>
    </>
  );
}

/** اختيار كتب القائمة من المكتبة: الضغط يضيف الكتاب، والضغط ثانية يزيله. */
export function ListAdd({ id }: { id: number }) {
  const lib = useLibrary();
  const list = useLibraryState().readingLists.find((l) => l.id === id);
  if (!list) return <MissingList />;
  const has = (b: Book) => list.entries.some((e) => e.bookId === b.id);
  const toggle = (b: Book) =>
    guarded(() =>
      lib.updateReadingList(id, {
        entries: (now) => (now.some((e) => e.bookId === b.id) ? now.filter((e) => e.bookId !== b.id) : [...now, { bookId: b.id }]),
      }),
    );
  const addOther = async () => {
    const title = prompt('اسم الكتاب')?.trim();
    if (!title) return;
    const author = prompt('اسم المؤلف (اختياري)');
    if (author === null) return;
    const added = lib.resolveEntries([{ title, author: author.trim() || undefined }]);
    if (await guarded(async () => (await lib.updateReadingList(id, { entries: (now) => [...now, ...added] }), true))) history.back();
  };
  return (
    <>
      <Header title={`إضافة إلى «${list.name}»`} back />
      <div className="toolbar">
        <button className="btn outline wide" onClick={addOther}>
          <Icon name="add" /> كتاب ليس في مكتبتي
        </button>
      </div>
      <BookSearch
        onPick={toggle}
        extra={(b) =>
          has(b) ? (
            <span className="done-mark">
              <Icon name="check" /> في القائمة
            </span>
          ) : undefined
        }
      />
    </>
  );
}
