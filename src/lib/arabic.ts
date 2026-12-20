// قواعد البحث العربي: كل نص يُخزَّن أو يُبحث عنه يمر من هنا.

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

/** يحذف التشكيل والتطويل، ويوحّد أ/إ/آ/ا و ة/ه و ى/ي. */
export function normalizeArabic(input: string): string {
  return input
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
