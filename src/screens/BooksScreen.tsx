import { useDeferredValue, useMemo, useState } from 'react';
import { useLibraryState } from '../app/context';
import { Cover, Header, Icon, ItemSelect, StatusChip } from '../app/ui';
import { activeFilterCount, queryBooks } from '../lib/library';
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
  const sectionNames = useMemo(() => new Map(state.sections.map((s) => [s.id, s.name])), [state.sections]);
  const active = activeFilterCount(filter);
  const [showFilter, setShowFilter] = useState(active > 0);
  const setFilter = (patch: BookFilter) => setBrowse({ ...browse, filter: { ...filter, ...patch } });
  const clearAll = () => setBrowse({ ...browse, query: '', filter: {} });

  return (
    <>
      <Header title="الخزانة الجوهرية">
        <button
          className={`icon-btn ${showFilter ? 'on' : ''}`}
          onClick={() => setShowFilter(!showFilter)}
          aria-label="تصفية"
          aria-expanded={showFilter}
          title="تصفية"
        >
          <Icon name="filter" />
          {active > 0 && <span className="badge">{active}</span>}
        </button>
      </Header>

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
          <ItemSelect label="المكتبة" noneLabel="الكل" items={state.bookcases} value={filter.bookcaseId} onChange={(bookcaseId) => setFilter({ bookcaseId })} />
          <ItemSelect label="الرف" noneLabel="الكل" items={state.shelves} value={filter.shelfId} onChange={(shelfId) => setFilter({ shelfId })} />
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
            {books.length} من {state.books.length} كتاب
          </p>
          <ul className="book-list">
            {books.map((b) => (
              <li key={b.id}>
                <a href={`#/book/${b.id}`} className="book-row">
                  <Cover imageId={b.imageId} thumb className="small" />
                  <div className="book-text">
                    <strong>{b.title}</strong>
                    <span>
                      {b.author} · {sectionNames.get(b.sectionId)}
                    </span>
                  </div>
                  <StatusChip status={b.status} />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}

      <a className="fab" href="#/new">
        <Icon name="add" /> إضافة كتاب
      </a>
    </>
  );
}
