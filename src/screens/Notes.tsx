import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { dateStamp, saveFile } from '../app/files';
import { renderNote } from '../app/shareImage';
import { BookList, Cover, dayLabel, Empty, guarded, Header, Icon, SearchBox, Tabs } from '../app/ui';
import { ar } from '../lib/arabic';
import type { Book, Note, NoteKind } from '../lib/models';
import { NOTE_KINDS, noteKind, noteSource, queryNotes, topicsOf } from '../lib/notes';

export const Verses = ({ verses }: { verses: [string, string][] }) => (
  <div className="verses">
    {verses.map(([a, b], i) => (
      <p key={i} className={a && b ? '' : 'single'}>
        <span>{a}</span> <span>{b}</span>
      </p>
    ))}
  </div>
);

/** [inBook] يعرض المكان فقط، لأن الكتاب معروف. */
export function NoteCard({ note: n, book, inBook }: { note: Note; book?: Book; inBook?: boolean }) {
  const s = noteSource(n, book);
  const from = (inBook ? [noteKind(n.kind).label, s.place] : [s.title, n.kind === 'benefit' ? undefined : s.writer, s.place]).filter(Boolean).join('، ');
  return (
    <a className="note-card" href={`#/note/${n.id}`}>
      <span className="note-head">
        <strong>{n.title}</strong>
        {n.topic && <span className="chip topic">{n.topic}</span>}
      </span>
      {n.verses ? <Verses verses={n.verses.slice(0, 2)} /> : n.text && <p className="quote clamp">{n.text}</p>}
      {n.imageId && !n.text && !n.verses && <Cover imageId={n.imageId} thumb className="photo" alt="صورة من الكتاب" />}
      {(from || n.imageId) && <span className="muted">{[from, n.imageId && 'مع صورة'].filter(Boolean).join('، ')}</span>}
    </a>
  );
}

/** يبقى البحث عند فتح فائدة والرجوع. */
const browse: Partial<Record<NoteKind, { query: string; topic: string }>> = {};

export function Notes({ kind }: { kind: NoteKind }) {
  const { notes, books } = useLibraryState();
  const [{ query, topic }, setState] = useState(browse[kind] ?? { query: '', topic: '' });
  const update = (patch: { query?: string; topic?: string }) => setState((browse[kind] = { query, topic, ...patch }));
  const deferred = useDeferredValue(query);
  const found = useMemo(() => queryNotes(notes, books, kind, deferred, topic || undefined), [notes, books, kind, deferred, topic]);
  const mine = useMemo(() => notes.filter((n) => n.kind === kind), [notes, kind]);
  const topics = useMemo(() => topicsOf(mine), [mine]);
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);
  const { short, plural } = noteKind(kind);
  return (
    <>
      <Header title="فوائدي" />
      <Tabs label="أنواع الفوائد" active={kind} items={NOTE_KINDS.map((k) => [k.value, k.route, k.plural])} />
      {mine.length > 0 && (
        <div className="toolbar">
          <SearchBox value={query} onChange={(q) => update({ query: q })} placeholder={`ابحث في ${plural === 'الفوائد' ? 'الفوائد' : `ال${plural.replace(' ', ' ال')}`}`} />
          {(topics.length > 0 || topic) && (
            <select className="sort" value={topic} onChange={(e) => update({ topic: e.target.value })} aria-label="الموضوع">
              <option value="">كل المواضيع</option>
              {[...new Set(topic ? [topic, ...topics] : topics)].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {found.length ? (
        <div className="stack fab-space">
          {found.map((n) => (
            <NoteCard key={n.id} note={n} book={byId.get(n.bookId ?? -1)} />
          ))}
        </div>
      ) : mine.length ? (
        <Empty icon="search">لا توجد نتائج</Empty>
      ) : (
        <Empty icon="bookmark">{kind === 'benefit' ? 'احفظ أول فائدة من كتاب، نصًا أو صورة.' : `احفظ أول ${short} يعجبك، من كتاب أو من غيره.`}</Empty>
      )}
      <a className="fab" href={`#/note-new/${kind}`}>
        <Icon name="add" /> إضافة {short}
      </a>
    </>
  );
}

function useNote(id: number) {
  const { notes, books } = useLibraryState();
  const note = notes.find((n) => n.id === id);
  return { note, book: books.find((b) => b.id === note?.bookId) };
}
const Missing = () => (
  <>
    <Header title="" back />
    <Empty>الفائدة غير موجودة</Empty>
  </>
);

export function NoteDetails({ id }: { id: number }) {
  const lib = useLibrary();
  const { note, book } = useNote(id);
  if (!note) return <Missing />;
  const s = noteSource(note, book);
  const remove = async () => {
    if (!confirm(`حذف «${note.title}»؟\nلا يمكن التراجع عن الحذف.`)) return;
    if (await guarded(async () => (await lib.deleteNote(id), true))) history.back();
  };
  return (
    <>
      <Header title={noteKind(note.kind).label} back>
        <a className="icon-btn" href={`#/note-share/${id}`} aria-label="مشاركة كصورة" title="مشاركة كصورة">
          <Icon name="share" />
        </a>
        <a className="icon-btn" href={`#/note-edit/${id}`} aria-label="تعديل" title="تعديل">
          <Icon name="edit" />
        </a>
        <button className="icon-btn" onClick={remove} aria-label="حذف" title="حذف">
          <Icon name="delete" />
        </button>
      </Header>
      <div className="details">
        <div className="note-head">
          <h2>{note.title}</h2>
          {note.topic && <span className="chip topic">{note.topic}</span>}
        </div>
        {note.kind !== 'benefit' && note.writer && <p className="book-author start">{note.writer}</p>}
        {(note.verses || note.text) && <div className="card reading-text">{note.verses ? <Verses verses={note.verses} /> : <p className="quote">{note.text}</p>}</div>}
        {note.imageId && <Cover imageId={note.imageId} className="photo full" alt={`صورة: ${note.title}`} />}
        {book ? (
          <BookList books={[book]} extra={() => <span>{s.place ?? 'المصدر'}</span>} />
        ) : (
          (s.title || s.place) && (
            <dl className="card info">
              <div>
                <dt>المصدر</dt>
                <dd>{[s.title, note.kind === 'benefit' ? s.writer : undefined, s.place].filter(Boolean).join('، ')}</dd>
              </div>
            </dl>
          )
        )}
        {note.comment && (
          <div className="card">
            <h3>تعليقي</h3>
            <p className="description">{note.comment}</p>
          </div>
        )}
        <p className="muted center">أضيفت: {dayLabel(note.createdAt)}</p>
        <a className="btn" href={`#/note-share/${id}`}>
          <Icon name="share" /> مشاركة كصورة
        </a>
      </div>
    </>
  );
}

export function ShareNote({ id }: { id: number }) {
  const lib = useLibrary();
  const { note, book } = useNote(id);
  const [withComment, setWithComment] = useState(false);
  const [image, setImage] = useState<{ blob: Blob; url: string; withComment: boolean }>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!note) return;
    let live = true;
    let url: string | undefined;
    guarded(async () => {
      const photo = note.imageId ? await lib.getImage(note.imageId) : undefined;
      const blob = await renderNote(note, noteSource(note, book), photo, withComment ? note.comment : undefined);
      if (live) setImage({ blob, url: (url = URL.createObjectURL(blob)), withComment });
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [lib, note, book, withComment]);

  if (!note) return <Missing />;
  const share = async () => {
    setBusy(true);
    await guarded(() => saveFile(image!.blob, `khizana-${dateStamp()}-${id}.${image!.blob.type === 'image/png' ? 'png' : 'jpg'}`, true));
    setBusy(false);
  };
  return (
    <>
      <Header title="مشاركة كصورة" back />
      <div className="details">
        <p className="muted">هكذا ستظهر الصورة:</p>
        {image ? <img className="share-preview" src={image.url} alt={`صورة المشاركة: ${note.title}`} /> : <p className="muted center">جارٍ إنشاء الصورة…</p>}
        {note.comment && (
          <label className="card switch">
            <span>إظهار تعليقي على الصورة</span>
            <input type="checkbox" role="switch" checked={withComment} onChange={(e) => setWithComment(e.target.checked)} />
          </label>
        )}
        <button className="btn" onClick={share} disabled={image?.withComment !== withComment || busy}>
          <Icon name="share" /> مشاركة
        </button>
      </div>
    </>
  );
}

/** فوائد كتاب ومختاراته في صفحته. */
export function BookNotes({ book }: { book: Book }) {
  const { notes } = useLibraryState();
  const mine = useMemo(() => notes.filter((n) => n.bookId === book.id).sort((a, b) => b.createdAt - a.createdAt), [notes, book.id]);
  return (
    <section className="day">
      <div className="note-head">
        <h2>فوائد الكتاب{mine.length > 0 && ` (${ar(mine.length)})`}</h2>
        <a className="text-btn" href={`#/note-new/benefit/${book.id}`}>
          <Icon name="add" /> إضافة فائدة
        </a>
      </div>
      {mine.map((n) => (
        <NoteCard key={n.id} note={n} book={book} inBook />
      ))}
    </section>
  );
}
