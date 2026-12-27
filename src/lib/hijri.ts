// التاريخ الهجري بتقويم أم القرى، والكتب المقروءة في كل شهر هجري.
import type { Book } from './models';

const format = (locale: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { calendar: 'islamic-umalqura', ...options });
const NUMBERS = format('en', { year: 'numeric', month: 'numeric', day: 'numeric' });
const LONG = format('ar-u-nu-arab', { year: 'numeric', month: 'long', day: 'numeric' });
const WEEKDAY = format('ar', { weekday: 'long' });

/** «١٨ رجب ١٤٤٨ هـ» */
export const hijriDate = (ms: number) => LONG.format(ms);
/** «الأحد، ١٨ رجب ١٤٤٨ هـ» */
export const hijriToday = (ms: number) => `${WEEKDAY.format(ms)}، ${hijriDate(ms)}`;

export const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];

/** [month] من ١ إلى ١٢. */
export function hijriMonth(ms: number): { year: number; month: number } {
  const parts = NUMBERS.formatToParts(ms);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return { year: get('year'), month: get('month') };
}

export interface FinishStats {
  /** الشهر والسنة الهجريان الحاليان. */
  now: { year: number; month: number };
  month: number;
  year: number;
  gregorianMonth: number;
  gregorianYear: number;
  /** السنوات الهجرية التي فيها كتب، الأحدث أولاً. [months] عدد الكتب من محرم إلى ذي الحجة. */
  years: { year: number; total: number; months: number[] }[];
  /** كتب مقروءة لا يُعرف متى اكتملت، فلا تُحسب في أي شهر. */
  undated: number;
}

export function finishStats(books: Pick<Book, 'status' | 'finishedAt'>[], at = Date.now()): FinishStats {
  const now = hijriMonth(at);
  const today = new Date(at);
  const stats: FinishStats = { now, month: 0, year: 0, gregorianMonth: 0, gregorianYear: 0, years: [], undated: 0 };
  const years = new Map<number, number[]>();
  for (const b of books) {
    if (b.status !== 2) continue;
    if (b.finishedAt === undefined) {
      stats.undated++;
      continue;
    }
    const h = hijriMonth(b.finishedAt);
    if (!years.has(h.year)) years.set(h.year, Array(12).fill(0));
    years.get(h.year)![h.month - 1]++;
    const g = new Date(b.finishedAt);
    if (g.getFullYear() === today.getFullYear()) {
      stats.gregorianYear++;
      if (g.getMonth() === today.getMonth()) stats.gregorianMonth++;
    }
  }
  stats.years = [...years].map(([year, months]) => ({ year, months, total: months.reduce((a, b) => a + b, 0) })).sort((a, b) => b.year - a.year);
  const current = stats.years.find((y) => y.year === now.year);
  stats.year = current?.total ?? 0;
  stats.month = current?.months[now.month - 1] ?? 0;
  return stats;
}
