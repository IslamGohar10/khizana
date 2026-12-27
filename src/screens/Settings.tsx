import { useEffect, useState, type ChangeEvent } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { dateStamp, loadLastBackup, saveFile, saveLastBackup } from '../app/files';
import { applyTheme, loadTheme, type ThemeMode } from '../app/theme';
import { formatDate, guarded, Header, Icon } from '../app/ui';
import { ar } from '../lib/arabic';
import { createBackup, restoreBackup } from '../lib/backup';
import { buildXlsx } from '../lib/excel';

const THEMES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
  { value: 'auto', label: 'تلقائي' },
];

export function Settings() {
  const lib = useLibrary();
  const state = useLibraryState();
  const [theme, setTheme] = useState(loadTheme);
  const [busy, setBusy] = useState<string>();
  const [result, setResult] = useState<string>();
  const [lastBackup, setLastBackup] = useState(loadLastBackup);

  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setResult(undefined);
    await guarded(action);
    setBusy(undefined);
  };

  const exportExcel = () =>
    run('جارٍ إنشاء ملف Excel…', async () => {
      const xlsx = buildXlsx(lib.getState()) as Uint8Array<ArrayBuffer>;
      await saveFile(new Blob([xlsx], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `khizana-books-${dateStamp()}.xlsx`);
    });

  const backup = () =>
    run('جارٍ إنشاء النسخة الاحتياطية…', async () => {
      await saveFile(await createBackup(lib), `khizana-backup-${dateStamp()}.zip`);
      const now = Date.now();
      saveLastBackup(now);
      setLastBackup(now);
    });

  const restore = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm('ستُضاف الكتب من النسخة الاحتياطية إلى مكتبتك الحالية.\nالكتب الموجودة لديك لن تتغير، والمكررة (نفس العنوان والمؤلف) لن تُضاف.\n\nمتابعة؟')) return;
    run('جارٍ الاستعادة…', async () => {
      const s = await restoreBackup(lib, file);
      setResult(
        [
          `أُضيف ${ar(s.added)} كتاب.`,
          s.duplicates && `تُخطّي ${ar(s.duplicates)} كتاب موجود مسبقاً.`,
          s.invalid && `تُخطّي ${ar(s.invalid)} كتاب بيانات ناقصة.`,
          s.listsCreated && `أُضيف ${ar(s.listsCreated)} عنصر إلى القوائم.`,
        ]
          .filter(Boolean)
          .join(' '),
      );
    });
  };
  const [persisted, setPersisted] = useState<boolean>();

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  return (
    <>
      <Header title="الإعدادات" />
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

        <h2>النسخ الاحتياطي والتصدير</h2>
        <div className="card actions">
          <button className="action" onClick={backup} disabled={!!busy}>
            <Icon name="download" />
            <span>
              <strong>إنشاء نسخة احتياطية</strong>
              <small className="muted">
                ملف ZIP فيه كل الكتب والصور.{' '}
                {lastBackup ? `آخر نسخة: ${formatDate(lastBackup)}` : 'لم تُنشأ نسخة بعد.'}
              </small>
            </span>
          </button>
          <label className={`action ${busy ? 'disabled' : ''}`}>
            <Icon name="upload" />
            <span>
              <strong>استعادة نسخة احتياطية</strong>
              <small className="muted">تُدمج مع مكتبتك الحالية دون حذف شيء.</small>
            </span>
            <input type="file" accept=".zip,application/zip" onChange={restore} disabled={!!busy} hidden />
          </label>
          <button className="action" onClick={exportExcel} disabled={!!busy || state.books.length === 0}>
            <Icon name="chart" />
            <span>
              <strong>تصدير إلى Excel</strong>
              <small className="muted">جدول بكل الكتب للطباعة أو المشاركة.</small>
            </span>
          </button>
        </div>
        {busy && <p className="muted" role="status">{busy}</p>}
        {result && (
          <p className="card notice" role="status">
            {result}
          </p>
        )}

        <h2>البيانات</h2>
        <div className="card notice">
          <p>
            المكتبة محفوظة على هذا الجهاز فقط ({ar(state.books.length)} كتاب). حذف بيانات التطبيق أو
            المتصفح يحذف المكتبة.
          </p>
          {persisted === false && <p className="muted">لم يسمح المتصفح بعد بالتخزين الدائم، وقد يحذف البيانات عند امتلاء المساحة.</p>}
        </div>
      </div>
    </>
  );
}
