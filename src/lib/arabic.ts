// قواعد البحث العربي: كل نص يُخزَّن أو يُبحث عنه يمر من هنا.

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

export const toLatinDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
/** للعرض: 125 ← ١٢٥. */
export const ar = (v: string | number) => String(v).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);

/** عدد موجب مكتوب بأي من الأرقام. الحقل الفارغ undefined، وغير الصحيح NaN. */
export function parseCount(text: string): number | undefined {
  const t = toLatinDigits(text.trim());
  if (!t) return undefined;
  return /^\d{1,6}$/.test(t) && Number(t) > 0 ? Number(t) : NaN;
}

/** يحذف التشكيل والتطويل، ويوحّد أ/إ/آ/ا و ة/ه و ى/ي والأرقام. */
export function normalizeArabic(input: string): string {
  return toLatinDigits(input)
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** كلمات البحث بعد التوحيد. */
export function searchTokens(query: string): string[] {
  return normalizeArabic(query).split(' ').filter(Boolean);
}
