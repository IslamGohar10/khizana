import { useEffect, useState, type ChangeEvent } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { resizeImage } from '../app/images';
import { setLeaveGuard } from '../app/router';
import { Cover, guarded, Header, Icon, ItemSelect } from '../app/ui';
import { ar, parseCount } from '../lib/arabic';
import { shelfLabel, unitLabel } from '../lib/library';
import { STATUSES, type Status } from '../lib/models';
import { DEFAULT_SHELVES, nextName, readShelfCount } from './UnitForm';
import type { ImageChange } from '../lib/store';

const optional = (s: string) => s.trim() || undefined;

/** إضافة كتاب جديد (على الرف [shelfId] إن وُجد)، أو تعديل الكتاب [id]. */
export function BookForm({ id, shelfId }: { id?: number; shelfId?: number }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const old = id === undefined ? undefined : state.books.find((b) => b.id === id);

  const shelf = state.shelves.find((s) => s.id === shelfId);

  const [form, setForm] = useState(() => ({
    title: old?.title ?? '',
    author: old?.author ?? '',
    editor: old?.editor ?? '',
    publisher: old?.publisher ?? '',
    edition: old?.edition ?? '',
    volumes: ar(old?.volumes ?? ''),
    pages: ar(old?.pages ?? ''),
    description: old?.description ?? '',
    status: old?.status ?? (0 as Status),
    sectionId: old?.sectionId,
    bookcaseId: old?.bookcaseId ?? shelf?.bookcaseId,
    shelfId: old?.shelfId ?? shelf?.id,
  }));
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' });
  const [preview, setPreview] = useState<string>();
  const [errors, setErrors] = useState<Partial<Record<'title' | 'author' | 'sectionId' | 'volumes' | 'pages', string>>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (key in e ? { ...e, [key]: undefined } : e));
    setDirty(true);
  };
  const text = (key: 'title' | 'author' | 'editor' | 'publisher' | 'edition' | 'volumes' | 'pages' | 'description') => ({
    value: form[key],
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => update(key, e.target.value),
  });

  // تنبيه قبل المغادرة مع وجود تغييرات غير محفوظة (زر الرجوع أو إغلاق الصفحة)
  useEffect(() => {
    if (!dirty) return;
    setLeaveGuard(() => confirm('هل تريد تجاهل التغييرات؟'));
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty]);

  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  if (id !== undefined && !old) {
    return (
      <>
        <Header title="تعديل كتاب" back />
        <div className="empty">
          <p>الكتاب غير موجود</p>
        </div>
      </>
    );
  }

  const pickImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // يسمح باختيار الملف نفسه مرة أخرى
    if (!file) return;
    setBusy(true);
    const result = await guarded(() =>
      Promise.all([resizeImage(file, 1200, 1600, 0.82), resizeImage(file, 160, 220, 0.75)]),
    );
    setBusy(false);
    if (!result) return;
    const [full, thumb] = result;
    setImage({ kind: 'new', full, thumb });
    setPreview(URL.createObjectURL(full));
    setDirty(true);
  };

  const removeImage = () => {
    setImage(old?.imageId ? { kind: 'remove' } : { kind: 'keep' });
    setPreview(undefined);
    setDirty(true);
  };

  const setUnit = (bookcaseId?: number) => {
    update('bookcaseId', bookcaseId);
    update('shelfId', undefined);
  };
  const addUnit = async () => {
    const name = prompt('إضافة وحدة', nextName('وحدة', state.bookcases));
    if (!name?.trim()) return;
    const count = prompt('عدد الأرفف', DEFAULT_SHELVES);
    const n = count === null ? undefined : readShelfCount(count);
    if (n === undefined) return;
    const newId = await guarded(() => lib.addUnit(name, n));
    if (newId !== undefined) setUnit(newId);
  };
  const addItem = async (label: string, add: (name: string) => Promise<number>, select: (id: number) => void, suggested = '') => {
    const name = prompt(`إضافة ${label}`, suggested);
    if (!name?.trim()) return;
    const newId = await guarded(() => add(name));
    if (newId !== undefined) select(newId);
  };

  const save = async () => {
    const e: typeof errors = {};
    if (!form.title.trim()) e.title = 'هذا الحقل مطلوب';
    if (!form.author.trim()) e.author = 'هذا الحقل مطلوب';
    if (form.sectionId === undefined) e.sectionId = 'اختر القسم';
    const volumes = parseCount(form.volumes);
    const pages = parseCount(form.pages);
    if (Number.isNaN(volumes)) e.volumes = 'رقم غير صحيح';
    if (Number.isNaN(pages)) e.pages = 'رقم غير صحيح';
    setErrors(e);
    if (Object.keys(e).length) return;
    if (lib.isDuplicate(form.title, form.author, id) && !confirm('يوجد كتاب بنفس العنوان والمؤلف.\nهل تريد الحفظ على أي حال؟')) {
      return;
    }

    setBusy(true);
    const savedId = await guarded(() =>
      lib.saveBook(
        {
          id,
          title: form.title.trim(),
          author: form.author.trim(),
          sectionId: form.sectionId!,
          editor: optional(form.editor),
          publisher: optional(form.publisher),
          edition: optional(form.edition),
          volumes,
          pages,
          status: form.status,
          bookcaseId: form.bookcaseId,
          shelfId: form.shelfId,
          description: optional(form.description),
        },
        image,
      ),
    );
    setBusy(false);
    if (savedId === undefined) return;
    setLeaveGuard(null);
    setDirty(false);
    if (id === undefined) location.replace(`#/book/${savedId}`);
    else history.back();
  };

  const showsOldImage = image.kind === 'keep' && old?.imageId;

  return (
    <>
      <Header title={old ? 'تعديل كتاب' : 'إضافة كتاب'} back>
        <button className="icon-btn" onClick={save} disabled={busy} aria-label="حفظ" title="حفظ">
          <Icon name="check" />
        </button>
      </Header>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        noValidate
      >
        <div className="image-picker">
          {preview ? (
            <div className="cover large">
              <img src={preview} alt="" />
            </div>
          ) : (
            <Cover imageId={showsOldImage ? old!.imageId : undefined} className="large" />
          )}
          <div className="image-buttons">
            <label className="text-btn">
              <Icon name="camera" /> الكاميرا
              <input type="file" accept="image/*" capture="environment" onChange={pickImage} hidden />
            </label>
            <label className="text-btn">
              <Icon name="image" /> المعرض
              <input type="file" accept="image/*" onChange={pickImage} hidden />
            </label>
            {(preview || showsOldImage) && (
              <button type="button" className="text-btn" onClick={removeImage}>
                <Icon name="close" /> إزالة
              </button>
            )}
          </div>
        </div>

        <label className="field">
          <span>اسم الكتاب *</span>
          <input {...text('title')} aria-invalid={!!errors.title} />
          {errors.title && <small className="error">{errors.title}</small>}
        </label>
        <label className="field">
          <span>اسم المؤلف *</span>
          <input {...text('author')} aria-invalid={!!errors.author} />
          {errors.author && <small className="error">{errors.author}</small>}
        </label>
        <ItemSelect
          label="القسم"
          required
          items={state.sections}
          value={form.sectionId}
          onChange={(v) => update('sectionId', v)}
          error={errors.sectionId}
          onAdd={() => addItem('قسم', (n) => lib.addSection(n), (v) => update('sectionId', v))}
        />
        <label className="field">
          <span>المحقق</span>
          <input {...text('editor')} />
        </label>
        <label className="field">
          <span>دار النشر</span>
          <input {...text('publisher')} />
        </label>
        <div className="two-cols">
          <label className="field">
            <span>رقم الطبعة</span>
            <input {...text('edition')} />
          </label>
          <label className="field">
            <span>عدد المجلدات</span>
            <input {...text('volumes')} inputMode="numeric" aria-invalid={!!errors.volumes} />
            {errors.volumes && <small className="error">{errors.volumes}</small>}
          </label>
        </div>
        <div className="two-cols">
          <label className="field">
            <span>عدد الصفحات</span>
            <input {...text('pages')} inputMode="numeric" aria-invalid={!!errors.pages} />
            {errors.pages && <small className="error">{errors.pages}</small>}
          </label>
          <label className="field">
          <span>حالة الكتاب</span>
          <select value={form.status} onChange={(e) => update('status', Number(e.target.value) as Status)}>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          </label>
        </div>
        <ItemSelect
          label="الوحدة"
          noneLabel="—"
          items={state.bookcases.map((u) => ({ ...u, name: unitLabel(u.name) }))}
          value={form.bookcaseId}
          onChange={setUnit}
          onAdd={addUnit}
        />
        <ItemSelect
          label="الرف"
          noneLabel={form.bookcaseId === undefined ? 'اختر الوحدة أولًا' : '—'}
          items={state.shelves.filter((s) => s.bookcaseId === form.bookcaseId).map((s) => ({ ...s, name: shelfLabel(s.name) }))}
          value={form.shelfId}
          onChange={(v) => update('shelfId', v)}
          onAdd={form.bookcaseId === undefined ? undefined : () => addItem('رف', (n) => lib.addShelf(form.bookcaseId!, n), (v) => update('shelfId', v), nextName('رف', state.shelves.filter((s) => s.bookcaseId === form.bookcaseId)))}
        />
        <label className="field">
          <span>وصف</span>
          <textarea {...text('description')} rows={4} />
        </label>

        <button type="submit" className="btn wide" disabled={busy}>
          <Icon name="check" /> حفظ
        </button>
      </form>
    </>
  );
}
