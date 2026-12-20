import { useEffect, useState, type ChangeEvent } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { resizeImage } from '../app/images';
import { setLeaveGuard } from '../app/router';
import { Cover, guarded, Header, Icon, ItemSelect } from '../app/ui';
import { LIST_INFO, STATUSES, type ListKind, type Status } from '../lib/models';
import type { ImageChange } from '../lib/store';

const optional = (s: string) => s.trim() || undefined;

/** إضافة كتاب جديد، أو تعديل الكتاب [id]. */
export function BookForm({ id }: { id?: number }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const old = id === undefined ? undefined : state.books.find((b) => b.id === id);

  const [form, setForm] = useState(() => ({
    title: old?.title ?? '',
    author: old?.author ?? '',
    editor: old?.editor ?? '',
    publisher: old?.publisher ?? '',
    edition: old?.edition ?? '',
    volumes: old?.volumes?.toString() ?? '',
    description: old?.description ?? '',
    status: old?.status ?? (0 as Status),
    sectionId: old?.sectionId,
    bookcaseId: old?.bookcaseId,
    shelfId: old?.shelfId,
  }));
  const [image, setImage] = useState<ImageChange>({ kind: 'keep' });
  const [preview, setPreview] = useState<string>();
  const [errors, setErrors] = useState<Partial<Record<'title' | 'author' | 'sectionId' | 'volumes', string>>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const update = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (key in e ? { ...e, [key]: undefined } : e));
    setDirty(true);
  };
  const text = (key: 'title' | 'author' | 'editor' | 'publisher' | 'edition' | 'volumes' | 'description') => ({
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

  const addItem = async (kind: ListKind, field: 'sectionId' | 'bookcaseId' | 'shelfId') => {
    const name = prompt(`إضافة ${LIST_INFO[kind].singular}`);
    if (!name?.trim()) return;
    const newId = await guarded(() => lib.addItem(kind, name));
    if (newId !== undefined) update(field, newId);
  };

  const save = async () => {
    const e: typeof errors = {};
    if (!form.title.trim()) e.title = 'هذا الحقل مطلوب';
    if (!form.author.trim()) e.author = 'هذا الحقل مطلوب';
    if (form.sectionId === undefined) e.sectionId = 'اختر القسم';
    let volumes: number | undefined;
    if (form.volumes.trim()) {
      volumes = Number(form.volumes.trim());
      if (!Number.isInteger(volumes) || volumes < 1) e.volumes = 'رقم غير صحيح';
    }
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
          onAdd={() => addItem('sections', 'sectionId')}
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
        <ItemSelect
          label="رقم المكتبة"
          noneLabel="—"
          items={state.bookcases}
          value={form.bookcaseId}
          onChange={(v) => update('bookcaseId', v)}
          onAdd={() => addItem('bookcases', 'bookcaseId')}
        />
        <ItemSelect
          label="رقم الرف"
          noneLabel="—"
          items={state.shelves}
          value={form.shelfId}
          onChange={(v) => update('shelfId', v)}
          onAdd={() => addItem('shelves', 'shelfId')}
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
