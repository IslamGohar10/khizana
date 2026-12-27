import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { Cropper, type Crop } from '../app/Cropper';
import { resizeImage } from '../app/images';
import { useUnsaved } from '../app/router';
import { BookSearch, Cover, Empty, guarded, Header, Icon } from '../app/ui';
import { ar, parseCount } from '../lib/arabic';
import type { NoteInput, NoteKind } from '../lib/models';
import { NOTE_KINDS, noteErrors, noteKind, topicsOf, type NoteErrors } from '../lib/notes';
import type { ImageChange } from '../lib/store';

const optional = (s: string) => s.trim() || undefined;

export interface NewNote {
  kind: NoteKind;
  bookId?: number;
  volume?: number;
  page?: number;
}

/** إضافة فائدة أو مختارات ([start] يملأ الكتاب والصفحة)، أو تعديل [id]. */
export function NoteForm({ id, start }: { id?: number; start?: NewNote }) {
  const lib = useLibrary();
  const { notes, books } = useLibraryState();
  const [old] = useState(() => notes.find((n) => n.id === id));
  const init: Partial<NoteInput> = old ?? start ?? {};
  const [form, setForm] = useState({
    kind: init.kind ?? ('benefit' as NoteKind),
    bookId: init.bookId,
    title: init.title ?? '',
    text: init.text ?? '',
    verses: init.verses ?? ([['', '']] as [string, string][]),
    topic: init.topic ?? '',
    source: init.source ?? '',
    writer: init.writer ?? '',
    volume: ar(init.volume ?? ''),
    page: ar(init.page ?? ''),
    comment: init.comment ?? '',
  });
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' });
  const [preview, setPreview] = useState<string>();
  const [errors, setErrors] = useState<NoteErrors>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState<File>();
  const [picking, setPicking] = useState(false);
  const picker = useRef<HTMLDialogElement>(null);
  const topics = useMemo(() => topicsOf(notes), [notes]);
  const book = books.find((b) => b.id === form.bookId);
  const { kind } = form;

  const allowLeave = useUnsaved(dirty, () => {
    if (!cropping && !picking) return false;
    setCropping(undefined);
    setPicking(false);
    return true;
  });
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);
  useEffect(() => {
    if (picking) picker.current?.showModal();
  }, [picking]);

  if (id !== undefined && !old) {
    return (
      <>
        <Header title="تعديل" back />
        <Empty>الفائدة غير موجودة</Empty>
      </>
    );
  }

  const update = (patch: Partial<typeof form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setErrors({});
    setDirty(true);
  };
  const text = (key: 'title' | 'text' | 'topic' | 'source' | 'writer' | 'volume' | 'page' | 'comment') => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update({ [key]: e.target.value }),
  });
  const setVerse = (i: number, side: 0 | 1, value: string) =>
    update({ verses: form.verses.map((v, j) => (j === i ? (side ? [v[0], value] : [value, v[1]]) : v)) });

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setCropping(file);
  };
  const useCropped = async (crop: Crop) => {
    const file = cropping!;
    setCropping(undefined);
    setBusy(true);
    // الكبيرة تكفي لقراءة النص، والمصغرة للقوائم
    const result = await guarded(() => Promise.all([resizeImage(file, 1800, 2400, 0.85, crop), resizeImage(file, 700, 700, 0.75, crop)]));
    setBusy(false);
    if (!result) return;
    setImage({ kind: 'new', full: result[0], thumb: result[1] });
    setPreview(URL.createObjectURL(result[0]));
    setErrors({});
    setDirty(true);
  };
  const removeImage = () => {
    setImage(old?.imageId ? { kind: 'remove' } : { kind: 'keep' });
    setPreview(undefined);
    setDirty(true);
  };
  const oldImage = image.kind === 'keep' ? old?.imageId : undefined;

  const save = async () => {
    const verses = form.verses.map(([a, b]): [string, string] => [a.trim(), b.trim()]).filter(([a, b]) => a || b);
    const input: NoteInput = {
      id,
      kind,
      title: form.title.trim(),
      text: kind === 'poetry' ? undefined : optional(form.text),
      verses: kind === 'poetry' && verses.length ? verses : undefined,
      topic: optional(form.topic),
      bookId: book?.id,
      source: book ? undefined : optional(form.source),
      writer: kind === 'benefit' && book ? undefined : optional(form.writer), // الحقل مخفي، والمؤلف من الكتاب
      volume: parseCount(form.volume),
      page: parseCount(form.page),
      comment: optional(form.comment),
    };
    const e = noteErrors(input, image.kind === 'new' || !!oldImage);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    const saved = await guarded(() => lib.saveNote(input, image));
    setBusy(false);
    if (saved === undefined) return;
    allowLeave();
    if (old) history.back();
    else location.replace(`#/note/${saved}`);
  };

  const error = (key: keyof NoteErrors) => errors[key] && <small className="error">{errors[key]}</small>;
  // فائدة حُذف كتابها: يبقى مصدرها قابلاً للتعديل
  const freeSource = !book && (kind !== 'benefit' || !!old?.source);

  return (
    <>
      <Header title={`${old ? 'تعديل' : 'إضافة'} ${noteKind(kind).short}`} back>
        <button className="icon-btn" onClick={save} disabled={busy} aria-label="حفظ" title="حفظ">
          <Icon name="check" />
        </button>
      </Header>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!old && (
          <div className="segmented" role="radiogroup" aria-label="النوع">
            {NOTE_KINDS.map((k) => (
              <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} className={kind === k.value ? 'on' : ''} onClick={() => update({ kind: k.value })}>
                {k.short}
              </button>
            ))}
          </div>
        )}

        <div className="field">
          <span>الكتاب{kind === 'benefit' && !freeSource ? ' *' : ' (اختياري)'}</span>
          <div className="field-row">
            <button type="button" className="pick" onClick={() => setPicking(true)} aria-invalid={!!errors.book}>
              {book ? book.title : 'اختر كتابًا…'}
            </button>
            {book && (kind !== 'benefit' || old?.source) && (
              <button type="button" className="icon-btn outlined" onClick={() => update({ bookId: undefined })} aria-label="إزالة الكتاب" title="إزالة الكتاب">
                <Icon name="close" />
              </button>
            )}
          </div>
          {error('book')}
        </div>
        {freeSource && (
          <label className="field">
            <span>المصدر</span>
            <input {...text('source')} />
          </label>
        )}
        {(kind !== 'benefit' || freeSource) && (
          <label className="field">
            <span>{kind === 'poetry' ? 'الشاعر' : 'الكاتب'}</span>
            <input {...text('writer')} placeholder={book?.author} />
          </label>
        )}
        <div className="two-cols">
          <label className="field">
            <span>المجلد</span>
            <input {...text('volume')} inputMode="numeric" aria-invalid={!!errors.volume} />
            {error('volume')}
          </label>
          <label className="field">
            <span>الصفحة</span>
            <input {...text('page')} inputMode="numeric" aria-invalid={!!errors.page} />
            {error('page')}
          </label>
        </div>
        <label className="field">
          <span>العنوان *</span>
          <input {...text('title')} aria-invalid={!!errors.title} />
          {error('title')}
        </label>
        <label className="field">
          <span>الموضوع</span>
          <input {...text('topic')} list="topics" autoComplete="off" />
          <datalist id="topics">
            {topics.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>

        {kind === 'poetry' ? (
          <>
            {form.verses.map((v, i) => (
              <fieldset key={i} className="card verse">
                <legend>البيت {ar(i + 1)}</legend>
                <label className="field">
                  <span>الصدر</span>
                  <input className="amiri" value={v[0]} onChange={(e) => setVerse(i, 0, e.target.value)} />
                </label>
                <label className="field">
                  <span>العجز</span>
                  <input className="amiri" value={v[1]} onChange={(e) => setVerse(i, 1, e.target.value)} />
                </label>
                {form.verses.length > 1 && (
                  <button type="button" className="text-btn" onClick={() => update({ verses: form.verses.filter((_, j) => j !== i) })}>
                    <Icon name="close" /> حذف البيت
                  </button>
                )}
              </fieldset>
            ))}
            <button type="button" className="btn outline" onClick={() => update({ verses: [...form.verses, ['', '']] })}>
              <Icon name="add" /> إضافة بيت
            </button>
          </>
        ) : (
          <label className="field">
            <span>النص</span>
            <textarea {...text('text')} className="amiri" rows={5} aria-invalid={!!errors.body} />
          </label>
        )}

        <div className="field">
          <span>صورة من الكتاب</span>
          {preview ? <img className="share-preview" src={preview} alt="الصورة المختارة" /> : oldImage && <Cover imageId={oldImage} className="photo full" alt="الصورة الحالية" />}
          <div className="image-buttons">
            <label className="text-btn">
              <Icon name="camera" /> الكاميرا
              <input type="file" accept="image/*" capture="environment" onChange={pickFile} className="file-input" />
            </label>
            <label className="text-btn">
              <Icon name="image" /> المعرض
              <input type="file" accept="image/*" onChange={pickFile} className="file-input" />
            </label>
            {(preview || oldImage) && (
              <button type="button" className="text-btn" onClick={removeImage}>
                <Icon name="close" /> إزالة
              </button>
            )}
          </div>
          {error('body')}
        </div>
        <label className="field">
          <span>التعليق</span>
          <textarea {...text('comment')} rows={3} />
        </label>
        <button className="btn" disabled={busy}>
          <Icon name="check" /> حفظ
        </button>
      </form>

      {cropping && <Cropper file={cropping} onDone={useCropped} onCancel={() => setCropping(undefined)} />}
      {picking && (
        <dialog
          ref={picker}
          className="picker"
          aria-label="اختيار كتاب"
          onCancel={(e) => {
            e.preventDefault();
            setPicking(false);
          }}
        >
          <header className="appbar">
            <h1>اختر الكتاب</h1>
            <button type="button" className="icon-btn" onClick={() => setPicking(false)} aria-label="إغلاق">
              <Icon name="close" />
            </button>
          </header>
          <BookSearch
            onPick={(b) => {
              update({ bookId: b.id });
              setPicking(false);
            }}
          />
        </dialog>
      )}
    </>
  );
}
