// الفوائد والمختارات: التحقق والبحث والعرض.
import { ar, normalizeArabic, searchTokens } from './arabic';
import type { Book, Note, NoteInput, NoteKind } from './models';

export const NOTE_KINDS: { value: NoteKind; label: string; plural: string; short: string; route: string }[] = [
  { value: 'benefit', label: 'فائدة', plural: 'الفوائد', short: 'فائدة', route: '#/notes' },
  { value: 'poetry', label: 'مختارات شعرية', plural: 'مختارات شعرية', short: 'شعر', route: '#/poetry' },
  { value: 'prose', label: 'مختارات نثرية', plural: 'مختارات نثرية', short: 'نثر', route: '#/prose' },
];
export const noteKind = (k: NoteKind) => NOTE_KINDS.find((x) => x.value === k)!;

export type NoteErrors = Partial<Record<'title' | 'body' | 'book' | 'volume' | 'page', string>>;
const badCount = (n?: number) => n !== undefined && !(Number.isInteger(n) && n > 0);

export function noteErrors(n: NoteInput, hasImage: boolean): NoteErrors {
  const e: NoteErrors = {};
  if (!n.title.trim()) e.title = 'هذا الحقل مطلوب';
  if (!hasImage && !(n.kind === 'poetry' ? n.verses?.length : n.text?.trim())) {
    e.body = n.kind === 'poetry' ? 'أدخل بيتًا أو أضف صورة' : 'أدخل النص أو أضف صورة';
  }
  // المصدر يكفي لفائدة حُذف كتابها
  if (n.kind === 'benefit' && n.bookId === undefined && !n.source) e.book = 'اختر الكتاب';
  if (badCount(n.volume)) e.volume = 'رقم غير صحيح';
  if (badCount(n.page)) e.page = 'رقم غير صحيح';
  return e;
}

/** كل نص يُبحث فيه عدا الكتاب، لأن اسمه قد يتغير. */
export const noteNorm = (n: NoteInput) =>
  normalizeArabic([n.title, n.text, ...(n.verses ?? []).flat(), n.topic, n.comment, n.source, n.writer].filter(Boolean).join('\n'));

export function queryNotes(notes: Note[], books: Book[], kind: NoteKind, query: string, topic?: string): Note[] {
  const tokens = searchTokens(query);
  const bookNorms = new Map(books.map((b) => [b.id, `${b.titleNorm}\n${b.authorNorm}`]));
  return notes
    .filter((n) => {
      if (n.kind !== kind || (topic !== undefined && n.topic !== topic)) return false;
      const book = bookNorms.get(n.bookId ?? -1) ?? '';
      return tokens.every((t) => n.norm.includes(t) || book.includes(t));
    })
    .sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
}

/** المواضيع المستخدمة، والأكثر استخداماً أولاً. */
export function topicsOf(notes: Note[]): string[] {
  const counts = new Map<string, number>();
  for (const n of notes) if (n.topic) counts.set(n.topic, (counts.get(n.topic) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t);
}

export interface NoteSource {
  title?: string;
  /** الشاعر أو الكاتب، وإلا فمؤلف الكتاب. */
  writer?: string;
  /** «المجلد ٣، صفحة ١٢٥» */
  place?: string;
}
export function noteSource(n: NoteInput, book?: Book): NoteSource {
  const place = [n.volume && `المجلد ${ar(n.volume)}`, n.page && `صفحة ${ar(n.page)}`].filter(Boolean).join('، ');
  return { title: book?.title ?? n.source, writer: n.writer ?? book?.author, place: place || undefined };
}
