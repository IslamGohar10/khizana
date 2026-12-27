import { useMemo } from 'react';
import { useLibraryState } from '../app/context';
import { Header } from '../app/ui';
import { ar, countOf } from '../lib/arabic';
import { finishStats, HIJRI_MONTHS } from '../lib/hijri';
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

  const f = useMemo(() => finishStats(state.books), [state.books]);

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

          <h2>الكتب التي أتممتها</h2>
          <dl className="card info">
            <div>
              <dt>هذا الشهر الميلادي</dt>
              <dd>{ar(f.gregorianMonth)}</dd>
            </div>
            <div>
              <dt>هذه السنة الميلادية</dt>
              <dd>{ar(f.gregorianYear)}</dd>
            </div>
          </dl>
          {f.years.map((y) => (
            <div key={y.year} className="card">
              <h3>
                {ar(y.year)} هـ: {countOf(y.total, 'book')}
              </h3>
              <dl className="info flush">
                {y.months.map(
                  (n, i) =>
                    n > 0 && (
                      <div key={i}>
                        <dt>{HIJRI_MONTHS[i]}</dt>
                        <dd>{ar(n)}</dd>
                      </div>
                    ),
                )}
              </dl>
            </div>
          ))}
          {f.undated > 0 && (
            <a className="card reminder" href="#/reading-done">
              <span>كتب مقروءة بلا تاريخ إتمام، فلا تُحسب هنا: {ar(f.undated)}. افتح الكتاب ثم «تعديل» لإضافة التاريخ.</span>
            </a>
          )}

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
