/** خطأ يُعرض نصه للمستخدم كما هو. */
export class UserFacingError extends Error {}

/** القيم مخزنة فلا تتغير؛ ترتيب العرض من STATUSES. */
export type Status = 0 | 1 | 2 | 3;
export const STATUSES: { value: Status; label: string }[] = [
  { value: 0, label: 'غير مقروء' },
  { value: 3, label: 'قيد القراءة' },
  { value: 1, label: 'تم تصفحه' },
  { value: 2, label: 'مقروء' },
];
export const statusLabel = (s: Status) => STATUSES.find((x) => x.value === s)!.label;

export type ListKind = 'sections' | 'bookcases' | 'shelves';
export const LIST_INFO: Record<ListKind, { singular: string; plural: string; field: 'sectionId' | 'bookcaseId' | 'shelfId' }> = {
  sections: { singular: 'القسم', plural: 'الأقسام', field: 'sectionId' },
  bookcases: { singular: 'الوحدة', plural: 'الوحدات', field: 'bookcaseId' },
  shelves: { singular: 'الرف', plural: 'الرفوف', field: 'shelfId' },
};

export interface NamedItem {
  id: number;
  name: string;
  nameNorm: string;
}

/** رف داخل وحدة. */
export interface Shelf extends NamedItem {
  bookcaseId: number;
}

/** ما يدخله المستخدم في النموذج. */
export interface BookInput {
  id?: number;
  title: string;
  author: string;
  sectionId: number;
  editor?: string;
  publisher?: string;
  edition?: string;
  volumes?: number;
  /** مجموع صفحات كل المجلدات. */
  pages?: number;
  status: Status;
  /** متى اكتملت قراءته. للكتاب المقروء فقط، وقد لا يُعرف. */
  finishedAt?: number;
  bookcaseId?: number;
  shelfId?: number;
  description?: string;
}

export interface Book extends BookInput {
  id: number;
  /** مفتاح الصورة في مخزن images؛ الصورة المصغرة مخزنة بالمفتاح نفسه + "-t". */
  imageId?: string;
  createdAt: number;
  updatedAt: number;
  titleNorm: string;
  authorNorm: string;
  editorNorm: string;
  publisherNorm: string;
}

/** جلسة قراءة. */
export interface SessionInput {
  id?: number;
  bookId: number;
  start: number;
  /** في الكتب متعددة المجلدات فقط. */
  volume?: number;
  from: number;
  to: number;
  minutes?: number;
}
export interface Session extends SessionInput {
  id: number;
  /** معرّف ثابت في كل الأجهزة، تُعرف به الجلسة عند استعادة نسخة احتياطية. */
  uid: string;
}

/** المؤقت الجاري. */
export interface Timer {
  bookId: number;
  start: number;
}

/** كتاب من المكتبة (bookId)، أو كتاب لم يُقتنَ بعد (title). */
export interface ListEntry {
  bookId?: number;
  title?: string;
  author?: string;
}
/** قائمة قراءة، وكتبها بالترتيب الذي اختاره المستخدم. */
export interface ReadingList extends NamedItem {
  entries: ListEntry[];
}

export type NoteKind = 'benefit' | 'poetry' | 'prose';
/** فائدة أو مختارات. */
export interface NoteInput {
  id?: number;
  kind: NoteKind;
  title: string;
  text?: string;
  /** أبيات الشعر: الصدر والعجز. */
  verses?: [string, string][];
  topic?: string;
  bookId?: number;
  /** المصدر عندما لا يوجد كتاب. */
  source?: string;
  writer?: string;
  volume?: number;
  page?: number;
  comment?: string;
}
export interface Note extends NoteInput {
  id: number;
  uid: string;
  imageId?: string;
  createdAt: number;
  updatedAt: number;
  norm: string;
}

export interface BookFilter {
  sectionId?: number;
  bookcaseId?: number;
  shelfId?: number;
  status?: Status;
}

export type BookSort = 'newest' | 'title' | 'author';
export const SORTS: { value: BookSort; label: string }[] = [
  { value: 'newest', label: 'الأحدث' },
  { value: 'title', label: 'العنوان' },
  { value: 'author', label: 'المؤلف' },
];
