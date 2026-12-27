import { useEffect, useState } from 'react';
import { useLibraryState } from '../app/context';
import { applyTheme, loadTheme, type ThemeMode } from '../app/theme';
import { Header } from '../app/ui';
import { ar, countOf } from '../lib/arabic';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
  { value: 'auto', label: 'تلقائي' },
];

export function Settings() {
  const state = useLibraryState();
  const [theme, setTheme] = useState(loadTheme);
  const [persisted, setPersisted] = useState<boolean>();

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  return (
    <>
      <Header title="الإعدادات" back />
      <div className="settings">
        <h2>القوائم</h2>
        <ul className="card link-list">
          <li>
            <a href="#/sections">
              <span>التصنيفات</span>
              <span className="muted">{ar(state.sections.length)} قسم</span>
            </a>
          </li>
          <li>
            <a href="#/shelves">
              <span>الوحدات والأرفف</span>
              <span className="muted">
                {ar(state.bookcases.length)} وحدة، {ar(state.shelves.length)} رف
              </span>
            </a>
          </li>
        </ul>

        <h2>المظهر</h2>
        <div className="segmented" role="radiogroup" aria-label="المظهر">
          {THEMES.map((t) => (
            <button
              key={t.value}
              role="radio"
              aria-checked={theme === t.value}
              className={theme === t.value ? 'on' : ''}
              onClick={() => {
                setTheme(t.value);
                applyTheme(t.value);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <h2>البيانات</h2>
        <div className="card notice">
          <p>
            المكتبة محفوظة على هذا الجهاز فقط ({countOf(state.books.length, 'book')}). حذف بيانات التطبيق أو
            المتصفح يحذف المكتبة.
          </p>
          {persisted === false && <p className="muted">لم يسمح المتصفح بعد بالتخزين الدائم، وقد يحذف البيانات عند امتلاء المساحة.</p>}
        </div>
      </div>
    </>
  );
}
