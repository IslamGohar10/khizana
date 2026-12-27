import { useState, type ChangeEvent } from 'react';
import { useLibrary, useLibraryState } from '../app/context';
import { dateStamp, loadLastBackup, saveFile, saveLastBackup } from '../app/files';
import { formatDate, guarded, Header, Icon } from '../app/ui';
import { ar } from '../lib/arabic';
import { createBackup, restoreBackup } from '../lib/backup';
import { buildXlsx } from '../lib/excel';

export function Backup() {
  const lib = useLibrary();
  const state = useLibraryState();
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
      if (!(await saveFile(await createBackup(lib), `khizana-backup-${dateStamp()}.zip`))) return; // أُغلقت قائمة المشاركة دون حفظ
      const now = Date.now();
      saveLastBackup(now);
      setLastBackup(now);
    });

  const restore = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm('سيُضاف ما في النسخة الاحتياطية إلى مكتبتك الحالية.\nما هو موجود لديك لن يتغير، والمكرر لن يُضاف.\n\nمتابعة؟')) return;
    run('جارٍ الاستعادة…', async () => {
      const s = await restoreBackup(lib, file);
      setResult(
        [
          `الكتب المضافة: ${ar(s.added)}.`,
          s.duplicates && `كتب موجودة مسبقًا: ${ar(s.duplicates)}.`,
          s.sessions && `جلسات القراءة المضافة: ${ar(s.sessions)}.`,
          s.notes && `الفوائد والمختارات المضافة: ${ar(s.notes)}.`,
          s.listed && `كتب أُضيفت إلى قوائم القراءة: ${ar(s.listed)}.`,
          s.listsCreated && `أقسام ووحدات وأرفف مضافة: ${ar(s.listsCreated)}.`,
          s.invalid && `عناصر تُخطّيت لنقص بياناتها: ${ar(s.invalid)}.`,
        ]
          .filter(Boolean)
          .join(' '),
      );
    });
  };

  return (
    <>
      <Header title="النسخ الاحتياطي" back />
      <div className="settings">
        <p className="card reminder">مكتبتك محفوظة على هذا الجهاز فقط. احفظ النسخة خارجه، مثل Google Drive.</p>
        <div className="card actions">
          <button className="action" onClick={backup} disabled={!!busy}>
            <Icon name="download" />
            <span>
              <strong>إنشاء نسخة احتياطية</strong>
              <small className="muted">
                الكتب والجلسات والفوائد وقوائم القراءة والصور في ملف ZIP.{' '}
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
            <input type="file" accept=".zip,application/zip" onChange={restore} disabled={!!busy} className="file-input" />
          </label>
          <button className="action" onClick={exportExcel} disabled={!!busy || (!state.books.length && !state.notes.length)}>
            <Icon name="chart" />
            <span>
              <strong>تصدير إلى Excel</strong>
              <small className="muted">ورقة للكتب وورقة للفوائد والمختارات.</small>
            </span>
          </button>
        </div>
        {busy && <p className="muted" role="status">{busy}</p>}
        {result && (
          <p className="card notice" role="status">
            {result}
          </p>
        )}
      </div>
    </>
  );
}
