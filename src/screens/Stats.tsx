import { useMemo } from 'react';
import { useLibraryState } from '../app/context';
import { Header } from '../app/ui';
import { ar } from '../lib/arabic';
import { computeStats, unitLabel } from '../lib/library';
import { STATUSES } from '../lib/models';

function Bars({ rows, total }: { rows: { name: string; count: number; className?: string }[]; total: number }) {
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.name}>
          <div className="bar-label">
            <span>{r.name}</span>
            <span className="muted">
              {ar(r.count)} ({ar(total ? Math.round((r.count / total) * 100) : 0)}٪)
            </span>
          </div>
          <div className="bar-track">
            <div className={`bar-fill ${r.className ?? ''}`} style={{ width: `${total ? (r.count / total) * 100 : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Stats() {
  const state = useLibraryState();
  const s = useMemo(() => computeStats(state.books, state.sections, state.bookcases), [state.books, state.sections, state.bookcases]);

  return (
    <>
      <Header title="الإحصاءات" back />
      {s.books === 0 ? (
        <div className="empty">
          <p>لا توجد كتب بعد</p>
        </div>
      ) : (
        <div className="settings">
          <div className="tiles">
            <div className="tile">
              <strong>{ar(s.books)}</strong>
              <span>كتاب</span>
            </div>
            <div className="tile">
              <strong>{ar(s.volumes)}</strong>
              <span>مجلد</span>
            </div>
            <div className="tile">
              <strong>{ar(s.withCover)}</strong>
              <span>بصورة غلاف</span>
            </div>
          </div>

          <h2>حالة القراءة</h2>
          <div className="card">
            <Bars
              total={s.books}
              rows={STATUSES.map((st) => ({ name: st.label, count: s.byStatus[st.value], className: `status-fill-${st.value}` }))}
            />
          </div>

          <h2>حسب القسم</h2>
          <div className="card">
            <Bars total={s.books} rows={s.bySection} />
          </div>

          <h2>حسب الوحدة</h2>
          <div className="card">
            <Bars total={s.books} rows={s.byBookcase.map((r) => ({ ...r, name: unitLabel(r.name) }))} />
          </div>
        </div>
      )}
    </>
  );
}
