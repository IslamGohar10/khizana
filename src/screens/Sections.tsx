import { useLibrary, useLibraryState } from '../app/context';
import { guarded, Header, Icon, LibraryTabs } from '../app/ui';
import { countOf } from '../lib/arabic';
import { usageCount } from '../lib/library';
import type { NamedItem } from '../lib/models';

/** إضافة وإعادة تسمية وحذف الأقسام. */
export function Sections() {
  const lib = useLibrary();
  const state = useLibraryState();

  const add = () => {
    const name = prompt('إضافة قسم');
    if (name?.trim()) guarded(() => lib.addSection(name));
  };
  const rename = (item: NamedItem) => {
    const name = prompt('إعادة تسمية القسم', item.name);
    if (name?.trim() && name.trim() !== item.name) guarded(() => lib.renameItem('sections', item.id, name));
  };
  const remove = (item: NamedItem) => {
    if (confirm(`حذف «${item.name}»؟`)) guarded(() => lib.deleteItem('sections', item.id));
  };

  return (
    <>
      <Header title="مكتبتي" />
      <LibraryTabs active="sections" />
      {state.sections.length === 0 ? (
        <div className="empty">
          <p>لا توجد أقسام بعد</p>
        </div>
      ) : (
        <ul className="item-list">
          {state.sections.map((item) => (
            <li key={item.id}>
              <div className="item-text">
                <strong>{item.name}</strong>
                <span className="muted">{countOf(usageCount(state.books, 'sections', item.id), 'book')}</span>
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
      <button className="fab" onClick={add}>
        <Icon name="add" /> إضافة قسم
      </button>
    </>
  );
}
