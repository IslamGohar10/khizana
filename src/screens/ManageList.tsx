import { useLibrary, useLibraryState } from '../app/context';
import { guarded, Header, Icon } from '../app/ui';
import { usageCount } from '../lib/library';
import { LIST_INFO, type ListKind, type NamedItem } from '../lib/models';

/** إضافة وإعادة تسمية وحذف الأقسام أو المكتبات أو الرفوف. */
export function ManageList({ kind }: { kind: ListKind }) {
  const lib = useLibrary();
  const state = useLibraryState();
  const info = LIST_INFO[kind];
  const items = state[kind];

  const add = () => {
    const name = prompt(`إضافة ${info.singular}`);
    if (name?.trim()) guarded(() => lib.addItem(kind, name));
  };
  const rename = (item: NamedItem) => {
    const name = prompt(`إعادة تسمية ${info.singular}`, item.name);
    if (name?.trim() && name.trim() !== item.name) guarded(() => lib.renameItem(kind, item.id, name));
  };
  const remove = (item: NamedItem) => {
    if (confirm(`حذف «${item.name}»؟`)) guarded(() => lib.deleteItem(kind, item.id));
  };

  return (
    <>
      <Header title={info.plural} back>
        <button className="icon-btn" onClick={add} aria-label={`إضافة ${info.singular}`} title={`إضافة ${info.singular}`}>
          <Icon name="add" />
        </button>
      </Header>
      {items.length === 0 ? (
        <div className="empty">
          <p>لا توجد عناصر في {info.plural} بعد</p>
          <button className="btn" onClick={add}>
            إضافة {info.singular}
          </button>
        </div>
      ) : (
        <ul className="item-list">
          {items.map((item) => (
            <li key={item.id}>
              <div className="item-text">
                <strong>{item.name}</strong>
                <span className="muted">{usageCount(state.books, kind, item.id)} كتاب</span>
              </div>
              <button className="icon-btn" onClick={() => rename(item)} aria-label={`إعادة تسمية ${item.name}`} title="إعادة تسمية">
                <Icon name="edit" />
              </button>
              <button className="icon-btn" onClick={() => remove(item)} aria-label={`حذف ${item.name}`} title="حذف">
                <Icon name="delete" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
