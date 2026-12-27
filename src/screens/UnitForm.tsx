import { useState } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { guarded, Header, Icon, toast } from '../app/ui';
import { ar, countOf, normalizeArabic, parseCount } from '../lib/arabic';
import { shelfLabel, unitLabel, usageCount } from '../lib/library';
import type { NamedItem, Shelf } from '../lib/models';

const MAX_SHELVES = 50;
export const DEFAULT_SHELVES = ar(7);

/** عدد الأرفف من ٠ إلى MAX_SHELVES، أو undefined مع تنبيه المستخدم. */
export function readShelfCount(text: string): number | undefined {
  const n = /^[0٠]*$/.test(text.trim()) ? 0 : parseCount(text)!;
  if (n <= MAX_SHELVES) return n;
  toast(`عدد الأرفف من ٠ إلى ${ar(MAX_SHELVES)}`);
}

/** «وحدة ٣» إن كانت أول اسم غير مستخدم. */
export function nextName(prefix: string, items: NamedItem[]) {
  const used = new Set(items.flatMap((i) => [i.nameNorm, `${prefix} ${i.nameNorm}`]));
  let n = items.length + 1;
  while (used.has(normalizeArabic(`${prefix} ${n}`))) n++;
  return `${prefix} ${ar(n)}`;
}

export function NewUnit() {
  const lib = useLibrary();
  const state = useLibraryState();
  const [name, setName] = useState(() => nextName('وحدة', state.bookcases));
  const [count, setCount] = useState(DEFAULT_SHELVES);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const n = readShelfCount(count);
    if (n === undefined) return;
    setBusy(true);
    const id = await guarded(() => lib.addUnit(name, n));
    setBusy(false);
    if (id !== undefined) history.back();
  };

  return (
    <>
      <Header title="إضافة وحدة" back />
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          <span>اسم الوحدة</span>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>عدد الأرفف</span>
          <input value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" />
        </label>
        <p className="muted">يمكنك إضافة الأرفف وحذفها وتغيير أسمائها لاحقًا.</p>
        <button className="btn wide" disabled={busy}>
          <Icon name="check" /> حفظ
        </button>
      </form>
    </>
  );
}

export function EditUnit({ id }: { id: number }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const unit = state.bookcases.find((u) => u.id === id);
  if (!unit) {
    return (
      <>
        <Header title="" back />
        <div className="empty">
          <p>الوحدة غير موجودة</p>
        </div>
      </>
    );
  }
  const shelves = state.shelves.filter((s) => s.bookcaseId === id);

  const renameUnit = () => {
    const name = prompt('اسم الوحدة', unit.name);
    if (name?.trim() && name.trim() !== unit.name) guarded(() => lib.renameItem('bookcases', id, name));
  };
  const removeUnit = async () => {
    if (!confirm(`حذف «${unitLabel(unit.name)}» وأرففها (${ar(shelves.length)})؟`)) return;
    const deleted = await guarded(async () => {
      await lib.deleteItem('bookcases', id);
      return true;
    });
    if (deleted) history.back();
  };
  const addShelf = () => {
    const name = prompt('اسم الرف', nextName('رف', shelves));
    if (name?.trim()) guarded(() => lib.addShelf(id, name));
  };
  const renameShelf = (s: Shelf) => {
    const name = prompt('اسم الرف', s.name);
    if (name?.trim() && name.trim() !== s.name) guarded(() => lib.renameItem('shelves', s.id, name));
  };
  const removeShelf = (s: Shelf) => {
    if (confirm(`حذف «${shelfLabel(s.name)}»؟`)) guarded(() => lib.deleteItem('shelves', s.id));
  };

  return (
    <>
      <Header title={unitLabel(unit.name)} back>
        <button className="icon-btn" onClick={renameUnit} aria-label="إعادة تسمية الوحدة" title="إعادة تسمية">
          <Icon name="edit" />
        </button>
        <button className="icon-btn" onClick={removeUnit} aria-label="حذف الوحدة" title="حذف">
          <Icon name="delete" />
        </button>
      </Header>
      <ul className="item-list">
        {shelves.map((s) => {
          const uses = usageCount(state.books, 'shelves', s.id);
          return (
            <li key={s.id}>
              <div className="item-text">
                <strong>{shelfLabel(s.name)}</strong>
                <span className="muted">{uses ? countOf(uses, 'book') : 'فارغ'}</span>
              </div>
              <button className="icon-btn" onClick={() => renameShelf(s)} aria-label={`إعادة تسمية ${shelfLabel(s.name)}`} title="إعادة تسمية">
                <Icon name="edit" />
              </button>
              <button className="icon-btn" onClick={() => removeShelf(s)} disabled={uses > 0} aria-label={`حذف ${shelfLabel(s.name)}`} title="حذف">
                <Icon name="delete" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="form">
        <button className="btn outline" onClick={addShelf}>
          <Icon name="add" /> إضافة رف
        </button>
        <p className="muted">لا يمكن حذف رف أو وحدة فيها كتب. انقل الكتب أولًا.</p>
      </div>
    </>
  );
}
