import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** يحفظ الملف على الجهاز. على الحاسوب يُنزَّل دائماً. في التطبيق المثبّت على الهاتف تُستخدم قائمة المشاركة (التنزيل لا يعمل فيه على iPhone).
 *  [share] يفتح قائمة المشاركة في متصفح الهاتف أيضاً. يعيد false إن أغلق المستخدم القائمة دون إرسال. */
export async function saveFile(blob: Blob, name: string, share = false): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return shareNative(blob, name);
  const file = new File([blob], name, { type: blob.type });
  const installed = matchMedia('(display-mode: standalone)').matches;
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && (installed || share) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return false; // المستخدم أغلق القائمة
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** تطبيق أندرويد: لا يعمل فيه التنزيل، فيُكتب الملف في ذاكرة التطبيق المؤقتة ثم يُفتح للمشاركة أو الحفظ.
 *  يُكتب على قطع لأن تحويل نسخة احتياطية كبيرة إلى نص واحد يستنفد ذاكرة الهاتف. */
async function shareNative(blob: Blob, name: string): Promise<boolean> {
  const CHUNK = 3 * 1024 * 1024; // من مضاعفات 3 حتى لا تظهر "=" داخل نص base64
  let uri = '';
  for (let start = 0; start === 0 || start < blob.size; start += CHUNK) {
    const data = await toBase64(blob.slice(start, start + CHUNK));
    if (start === 0) uri = (await Filesystem.writeFile({ path: name, data, directory: Directory.Cache })).uri;
    else await Filesystem.appendFile({ path: name, data, directory: Directory.Cache });
  }
  try {
    await Share.share({ title: name, files: [uri] });
    return true;
  } catch (e) {
    if (!/cancel/i.test(String((e as Error).message))) throw e; // المستخدم أغلق القائمة
    return false;
  }
}

function toBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve((r.result as string).split(',', 2)[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

export const dateStamp = () => new Date().toISOString().slice(0, 10);

const loadTime = (key: string) => {
  try {
    return Number(localStorage.getItem(key)) || undefined;
  } catch {
    return undefined;
  }
};
const saveTime = (key: string) => (ms: number) => {
  try {
    localStorage.setItem(key, String(ms));
  } catch {
    // غير مهم
  }
};
export const loadLastBackup = () => loadTime('khizana-last-backup');
export const saveLastBackup = saveTime('khizana-last-backup');
export const loadBackupReminderDismissed = () => loadTime('khizana-reminder-dismissed');
export const dismissBackupReminder = saveTime('khizana-reminder-dismissed');
