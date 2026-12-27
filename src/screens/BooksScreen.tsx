import { useDeferredValue, useMemo, useState } from 'react';
import { useLibraryState } from '../app/context';
import { BookList, Header, Icon, ItemSelect, LibraryTabs } from '../app/ui';
import { ar } from '../lib/arabic';
import { activeFilterCount, queryBooks, shelfLabel, unitLabel } from '../lib/library';
import { SORTS, STATUSES, type BookFilter, type BookSort, type Status } from '../lib/models';

export interface BrowseState {
  query: string;
  filter: BookFilter;
  sort: BookSort;
}

export function BooksScreen({ browse, setBrowse }: { browse: BrowseState; setBrowse: (b: BrowseState) => void }) {
  const state = useLibraryState();
  const { query, filter, sort } = browse;
  const deferredQuery = useDeferredValue(query);
  const books = useMemo(() => queryBooks(state.books, deferredQuery, filter, sort), [state.books, deferredQuery, filter, sort]);
  const active = activeFilterCount(filter);
  const [showFilter, setShowFilter] = useState(active > 0);
  const setFilter = (patch: BookFilter) => setBrowse({ ...browse, filter: { ...filter, ...patch } });
  const clearAll = () => setBrowse({ ...browse, query: '', filter: {} });

  return (
    <>
      <Header title="مكتبتي">
        <button
          className={`icon-btn ${showFilter ? 'on' : ''}`}
          onClick={() => setShowFilter(!showFilter)}
          aria-label="تصفية"
          aria-expanded={showFilter}
          title="تصفية"
        >
          <Icon name="filter" />
          {active > 0 && <span className="badge">{ar(active)}</span>}
        </button>
      </Header>

      <LibraryTabs active="books" />
      <div className="toolbar">
        <label className="search">
          <Icon name="search" />
          <input
            type="search"
            value={query}
            onChange={(e) => setBrowse({ ...browse, query: e.target.value })}
            placeholder="ابحث بالعنوان أو المؤلف أو المحقق أو الناشر"
            aria-label="بحث"
          />
        </label>
        <select
          className="sort"
          value={sort}
          onChange={(e) => setBrowse({ ...browse, sort: e.target.value as BookSort })}
          aria-label="الترتيب"
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {showFilter && (
        <section className="filter-panel" aria-label="التصفية">
          <ItemSelect label="القسم" noneLabel="الكل" items={state.sections} value={filter.sectionId} onChange={(sectionId) => setFilter({ sectionId })} />
          <ItemSelect label="الوحدة" noneLabel="الكل" items={state.bookcases.map((u) => ({ ...u, name: unitLabel(u.name) }))} value={filter.bookcaseId} onChange={(bookcaseId) => setFilter({ bookcaseId, shelfId: undefined })} />
          {filter.bookcaseId !== undefined && (
            <ItemSelect label="الرف" noneLabel="الكل" items={state.shelves.filter((s) => s.bookcaseId === filter.bookcaseId).map((s) => ({ ...s, name: shelfLabel(s.name) }))} value={filter.shelfId} onChange={(shelfId) => setFilter({ shelfId })} />
          )}
          <label className="field">
            <span>حالة الكتاب</span>
            <select
              value={filter.status ?? ''}
              onChange={(e) => setFilter({ status: e.target.value === '' ? undefined : (Number(e.target.value) as Status) })}
            >
              <option value="">الكل</option>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          {active > 0 && (
            <button className="text-btn" onClick={() => setBrowse({ ...browse, filter: {} })}>
              مسح التصفية
            </button>
          )}
        </section>
      )}

      {state.books.length === 0 ? (
        <div className="empty">
          <Icon name="book" />
          <p>لا توجد كتب بعد.</p>
          <a className="btn" href="#/new">
            أضف أول كتاب
          </a>
        </div>
      ) : books.length === 0 ? (
        <div className="empty">
          <Icon name="search" />
          <p>لا توجد نتائج</p>
          <button className="text-btn" onClick={clearAll}>
            مسح البحث والتصفية
          </button>
        </div>
      ) : (
        <>
          <p className="count">
            {ar(books.length)} من {ar(state.books.length)} كتاب
          </p>
          <BookList books={books} />
        </>
      )}

      <a className="fab" href="#/new">
        <Icon name="add" /> إضافة كتاب
      </a>
    </>
  );
}
