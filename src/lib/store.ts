// حفظ البيانات في IndexedDB داخل المتصفح، مع نسخة في الذاكرة تقرأ منها الشاشات.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { checkName, hasDuplicate, sortItems, usageCount, withNorms } from './library';
import {
  LIST_INFO,
  UserFacingError,
  type Book,
  type BookInput,
  type ListEntry,
  type ListKind,
  type NamedItem,
  type Note,
  type NoteInput,
  type ReadingList,
  type Session,
  type SessionInput,
  type Shelf,
  type Status,
  type Timer,
} from './models';
import { ar, normalizeArabic } from './arabic';
import { linkBook, mapEntries, uniqueEntries } from './lists';
import { noteErrors, noteNorm } from './notes';
import { sessionErrors } from './reading';
import { DB_VERSION, upgradeDb } from './upgrade';

export interface KhizanaSchema extends DBSchema {
  books: { key: number; value: Book };
  images: { key: string; value: Blob };
  sections: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  bookcases: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  shelves: { key: number; value: Shelf; indexes: { unitName: [number, string] } };
  sessions: { key: number; value: Session };
  notes: { key: number; value: Note };
  readingLists: { key: number; value: ReadingList };
  /** timer: الجلسة الجارية. goal: عدد الكتب المستهدف في السنة الهجرية. */
  meta: { key: 'timer' | 'goal'; value: Timer | number };
}

export interface LibraryState {
  books: Book[];
  sections: NamedItem[];
  bookcases: NamedItem[];
  shelves: Shelf[];
  sessions: Session[];
  notes: Note[];
  readingLists: ReadingList[];
  timer?: Timer;
  goal?: number;
}

/** الصورة عند الحفظ: إبقاء الحالية، أو حذفها، أو استبدالها (الكاملة + المصغرة). */
export type ImageChange = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; full: Blob; thumb: Blob };

const thumbKey = (id: string) => `${id}-t`;

export class Library {
  private listeners = new Set<() => void>();

  private constructor(
    private db: IDBPDatabase<KhizanaSchema>,
    private state: LibraryState,
  ) {}

  /** blocked: تبويب آخر يمنع الترقية. outdated: تبويب آخر رقّى القاعدة فأُغلق اتصال هذا التبويب. */
  static async open(name = 'khizana', on: { blocked?: () => void; outdated?: () => void } = {}): Promise<Library> {
    const db = await openDB<KhizanaSchema>(name, DB_VERSION, {
      upgrade: upgradeDb,
      blocked: on.blocked,
      // تبويب آخر يحدّث القاعدة أو يحذفها: نغلق الاتصال حتى لا يتعطل
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
        on.outdated?.();
      },
    });
    const [books, sections, bookcases, shelves, sessions, notes, readingLists, savedTimer, goal] = await Promise.all([
      db.getAll('books'),
      db.getAll('sections'),
      db.getAll('bookcases'),
      db.getAll('shelves'),
      db.getAll('sessions'),
      db.getAll('notes'),
      db.getAll('readingLists'),
      db.get('meta', 'timer'),
      db.get('meta', 'goal'),
    ]);
    const timer = savedTimer as Timer | undefined;
    return new Library(db, { books, sections: sortItems(sections), bookcases: sortItems(bookcases), shelves: sortItems(shelves), sessions, notes, readingLists, goal: goal as number | undefined, timer: books.some((b) => b.id === timer?.bookId) ? timer : undefined });
  }

  close() {
    this.db.close();
  }

  // للربط مع useSyncExternalStore
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  private set(patch: Partial<LibraryState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  // ---------- الأقسام والوحدات والرفوف ----------

  async addSection(name: string): Promise<number> {
    const n = checkName('sections', this.state.sections, name);
    const item = { name: n, nameNorm: normalizeArabic(n) } as NamedItem;
    const id = await this.db.add('sections', item);
    this.set({ sections: sortItems([...this.state.sections, { ...item, id }]) });
    return id;
  }

  /** يضيف وحدة ومعها [shelfCount] رفوف مرقمة. */
  async addUnit(name: string, shelfCount = 0): Promise<number> {
    const n = checkName('bookcases', this.state.bookcases, name);
    const item = { name: n, nameNorm: normalizeArabic(n) } as NamedItem;
    const tx = this.db.transaction(['bookcases', 'shelves'], 'readwrite');
    const id = await tx.objectStore('bookcases').add(item);
    const shelves: Shelf[] = [];
    for (let i = 1; i <= shelfCount; i++) {
      const shelf = { name: `رف ${ar(i)}`, nameNorm: `رف ${i}`, bookcaseId: id } as Shelf;
      shelves.push({ ...shelf, id: await tx.objectStore('shelves').add(shelf) });
    }
    await tx.done;
    this.set({ bookcases: sortItems([...this.state.bookcases, { ...item, id }]), shelves: sortItems([...this.state.shelves, ...shelves]) });
    return id;
  }

  async addShelf(bookcaseId: number, name: string): Promise<number> {
    const n = checkName('shelves', this.shelvesOf(bookcaseId), name);
    const item = { name: n, nameNorm: normalizeArabic(n), bookcaseId } as Shelf;
    const id = await this.db.add('shelves', item);
    this.set({ shelves: sortItems([...this.state.shelves, { ...item, id }]) });
    return id;
  }

  private shelvesOf = (bookcaseId: number) => this.state.shelves.filter((s) => s.bookcaseId === bookcaseId);

  async renameItem(kind: ListKind, id: number, name: string) {
    const items: NamedItem[] = this.state[kind];
    const old = items.find((i) => i.id === id);
    if (!old) return;
    const siblings = kind === 'shelves' ? this.shelvesOf((old as Shelf).bookcaseId) : items; // اسم الرف فريد داخل وحدته فقط
    const n = checkName(kind, siblings, name, id);
    const item = { ...old, name: n, nameNorm: normalizeArabic(n) };
    await this.db.put(kind, item as Shelf);
    this.set({ [kind]: sortItems(items.map((i) => (i.id === id ? item : i))) });
  }

  async deleteItem(kind: ListKind, id: number) {
    const uses = usageCount(this.state.books, kind, id);
    if (uses > 0) {
      throw new UserFacingError(`لا يمكن حذف ${LIST_INFO[kind].singular} لأن فيه كتباً (${ar(uses)}). انقل الكتب أولاً.`);
    }
    if (kind === 'bookcases') {
      const tx = this.db.transaction(['bookcases', 'shelves'], 'readwrite');
      for (const s of this.shelvesOf(id)) await tx.objectStore('shelves').delete(s.id);
      await tx.objectStore('bookcases').delete(id);
      await tx.done;
      this.set({ bookcases: this.state.bookcases.filter((i) => i.id !== id), shelves: this.state.shelves.filter((s) => s.bookcaseId !== id) });
      return;
    }
    await this.db.delete(kind, id);
    this.set({ [kind]: (this.state[kind] as NamedItem[]).filter((i) => i.id !== id) });
  }

  // ---------- الكتب ----------

  isDuplicate = (title: string, author: string, excludeId?: number) =>
    hasDuplicate(this.state.books, title, author, excludeId);

  /** [createdAt] يُستخدم عند الاستعادة للإبقاء على تاريخ الإضافة الأصلي. [wish] العنصر الذي أُضيف الكتاب من أجله في قائمة قراءة. */
  async saveBook(input: BookInput, image: ImageChange = { kind: 'keep' }, createdAt?: number, wish?: ListEntry): Promise<number> {
    const old = input.id === undefined ? undefined : this.state.books.find((b) => b.id === input.id);
    if (input.id !== undefined && !old) throw new UserFacingError('الكتاب غير موجود');

    let imageId = old?.imageId;
    let newImageId: string | undefined;
    if (image.kind === 'new') {
      newImageId = crypto.randomUUID();
      await this.db.put('images', image.full, newImageId);
      await this.db.put('images', image.thumb, thumbKey(newImageId));
      imageId = newImageId;
    } else if (image.kind === 'remove') {
      imageId = undefined;
    }

    const now = Date.now();
    const shelf = this.state.shelves.find((s) => s.id === input.shelfId);
    const shelfId = shelf && shelf.bookcaseId === input.bookcaseId ? shelf.id : undefined; // الرف يتبع الوحدة المختارة
    const draft = withNorms({ ...input, finishedAt: input.status === 2 ? input.finishedAt : undefined, shelfId, id: input.id ?? 0, imageId, createdAt: old?.createdAt ?? createdAt ?? now, updatedAt: now });
    let book: Book;
    let lists = this.state.readingLists;
    try {
      if (old) {
        await this.db.put('books', draft);
        book = draft;
      } else {
        const { id: _, ...rest } = draft;
        const tx = this.db.transaction(['books', 'readingLists'], 'readwrite');
        book = { ...draft, id: await tx.objectStore('books').add(rest as Book) };
        const linked = linkBook(lists, book, wish);
        for (const l of linked.changed) await tx.objectStore('readingLists').put(l);
        await tx.done;
        lists = linked.all;
      }
    } catch (e) {
      if (newImageId) await this.deleteImage(newImageId); // لا نترك صورة يتيمة إذا فشل الحفظ
      throw e;
    }
    if (old?.imageId && old.imageId !== imageId) await this.deleteImage(old.imageId);

    this.set({ books: old ? this.state.books.map((b) => (b.id === book.id ? book : b)) : [...this.state.books, book], readingLists: lists });
    return book.id;
  }

  /** [finishedAt] متى اكتملت قراءته إن أصبح «مقروءاً». */
  async setStatus(id: number, status: Status, finishedAt = Date.now()) {
    const book = this.state.books.find((b) => b.id === id);
    if (!book || book.status === status) return; // الضغط مرة ثانية على «مقروء» لا يغيّر تاريخ الإتمام
    const updated = { ...book, status, finishedAt: status === 2 ? finishedAt : undefined, updatedAt: Date.now() };
    await this.db.put('books', updated);
    this.set({ books: this.state.books.map((b) => (b.id === id ? updated : b)) });
  }

  /** يحذف الكتاب وجلساته. تبقى فوائده ومكانه في قوائم القراءة، ويُحفظ فيها اسم الكتاب والمؤلف. */
  async deleteBook(id: number) {
    const book = this.state.books.find((b) => b.id === id);
    if (!book) return;
    const { sessions, timer } = this.state;
    const notes = this.state.notes.map((n) => {
      if (n.bookId !== id) return n;
      const kept: Note = { ...n, bookId: undefined, source: book.title, writer: n.writer ?? book.author };
      return { ...kept, norm: noteNorm(kept) };
    });
    const lists = mapEntries(this.state.readingLists, (e) => (e.bookId === id ? { title: book.title, author: book.author } : e));
    const tx = this.db.transaction(['books', 'images', 'sessions', 'notes', 'readingLists', 'meta'], 'readwrite');
    const work: Promise<unknown>[] = [tx.objectStore('books').delete(id)];
    if (book.imageId) for (const k of [book.imageId, thumbKey(book.imageId)]) work.push(tx.objectStore('images').delete(k));
    for (const s of sessions) if (s.bookId === id) work.push(tx.objectStore('sessions').delete(s.id));
    notes.forEach((n, i) => n !== this.state.notes[i] && work.push(tx.objectStore('notes').put(n)));
    for (const l of lists.changed) work.push(tx.objectStore('readingLists').put(l));
    if (timer?.bookId === id) work.push(tx.objectStore('meta').delete('timer'));
    await Promise.all([...work, tx.done]);
    this.set({
      books: this.state.books.filter((b) => b.id !== id),
      sessions: sessions.filter((s) => s.bookId !== id),
      notes,
      readingLists: lists.all,
      timer: timer?.bookId === id ? undefined : timer,
    });
  }

  // ---------- القراءة ----------

  /** بدء القراءة يجعل الكتاب «قيد القراءة»، إلا إن كان مقروءاً. */
  private startedReading(bookId: number): Book {
    const book = this.state.books.find((b) => b.id === bookId);
    if (!book) throw new UserFacingError('الكتاب غير موجود');
    return book.status === 0 || book.status === 1 ? { ...book, status: 3, updatedAt: Date.now() } : book;
  }
  private replaceBook = (book: Book) => this.state.books.map((b) => (b.id === book.id ? book : b));

  async startTimer(bookId: number, now = Date.now()) {
    if (this.state.timer) throw new UserFacingError('أنهِ الجلسة الجارية أولًا');
    const book = this.startedReading(bookId);
    const timer = { bookId, start: now };
    const tx = this.db.transaction(['books', 'meta'], 'readwrite');
    await Promise.all([tx.objectStore('books').put(book), tx.objectStore('meta').put(timer, 'timer'), tx.done]);
    this.set({ timer, books: this.replaceBook(book) });
  }

  async cancelTimer() {
    await this.db.delete('meta', 'timer');
    this.set({ timer: undefined });
  }

  /** [endTimer] يُنهي الجلسة الجارية مع الحفظ، فلا تضيع إن فشل. */
  async saveSession(input: SessionInput, endTimer = false): Promise<number> {
    const old = input.id === undefined ? undefined : this.state.sessions.find((s) => s.id === input.id);
    if (input.id !== undefined && !old) throw new UserFacingError('الجلسة غير موجودة');
    const book = old ? this.state.books.find((b) => b.id === input.bookId)! : this.startedReading(input.bookId);
    const error = Object.values(sessionErrors(book, input))[0];
    if (error) throw new UserFacingError(error);

    const { id: _, ...rest } = input;
    const draft = { ...rest, uid: old?.uid ?? crypto.randomUUID() } as Session;
    const tx = this.db.transaction(['books', 'sessions', 'meta'], 'readwrite');
    const [id] = await Promise.all([
      old ? tx.objectStore('sessions').put({ ...draft, id: old.id }) : tx.objectStore('sessions').add(draft),
      tx.objectStore('books').put(book),
      endTimer ? tx.objectStore('meta').delete('timer') : undefined,
      tx.done,
    ]);
    const saved = { ...draft, id };
    this.set({
      books: this.replaceBook(book),
      sessions: old ? this.state.sessions.map((s) => (s.id === id ? saved : s)) : [...this.state.sessions, saved],
      timer: endTimer ? undefined : this.state.timer,
    });
    return id;
  }

  async deleteSession(id: number) {
    await this.db.delete('sessions', id);
    this.set({ sessions: this.state.sessions.filter((s) => s.id !== id) });
  }

  /** للاستعادة: جلسات تم التحقق منها، دون تغيير حالة الكتب. */
  async importSessions(list: Omit<Session, 'id'>[]) {
    const tx = this.db.transaction('sessions', 'readwrite');
    const ids = await Promise.all(list.map((s) => tx.store.add(s as Session)));
    await tx.done;
    this.set({ sessions: [...this.state.sessions, ...list.map((s, i) => ({ ...s, id: ids[i] }))] });
  }

  // ---------- قوائم القراءة ----------

  private checkListName(name: string, exceptId?: number): string {
    const n = name.trim();
    if (!n) throw new UserFacingError('الاسم مطلوب');
    const same = this.state.readingLists.find((l) => l.id !== exceptId && l.nameNorm === normalizeArabic(n));
    if (same) throw new UserFacingError(`لديك قائمة باسم «${same.name}»`);
    return n;
  }

  async addReadingList(name: string, entries: ListEntry[] = []): Promise<number> {
    const n = this.checkListName(name);
    const list = { name: n, nameNorm: normalizeArabic(n), entries: uniqueEntries(entries) } as ReadingList;
    const id = await this.db.add('readingLists', list);
    this.set({ readingLists: [...this.state.readingLists, { ...list, id }] });
    return id;
  }

  private listUpdates: Promise<unknown> = Promise.resolve();
  /** تغيير الاسم أو الكتب أو ترتيبها. التغييرات تُنفَّذ واحداً بعد الآخر، فلا يُلغي ضغطٌ سريع ما قبله. */
  updateReadingList(id: number, change: { name?: string; entries?: (now: ListEntry[]) => ListEntry[] }): Promise<void> {
    const run = this.listUpdates.then(() => this.applyListUpdate(id, change));
    this.listUpdates = run.catch(() => {});
    return run;
  }
  private async applyListUpdate(id: number, change: { name?: string; entries?: (now: ListEntry[]) => ListEntry[] }) {
    const old = this.state.readingLists.find((l) => l.id === id);
    if (!old) throw new UserFacingError('القائمة غير موجودة');
    const name = change.name === undefined ? old.name : this.checkListName(change.name, id);
    const list = { ...old, name, nameNorm: normalizeArabic(name), entries: uniqueEntries(change.entries?.(old.entries) ?? old.entries) };
    await this.db.put('readingLists', list);
    this.set({ readingLists: this.state.readingLists.map((l) => (l.id === id ? list : l)) });
  }

  /** كتاب مكتوب بالاسم وهو موجود في المكتبة يُربط بها. بلا مؤلف يكفي العنوان. */
  resolveEntries = (entries: ListEntry[]): ListEntry[] =>
    entries.map((e) => {
      if (e.bookId !== undefined) return e;
      const [title, author] = [normalizeArabic(e.title!), normalizeArabic(e.author ?? '')];
      const book = this.state.books.find((b) => b.titleNorm === title && (!author || b.authorNorm === author));
      return book ? { bookId: book.id } : e;
    });

  async deleteReadingList(id: number) {
    await this.db.delete('readingLists', id);
    this.set({ readingLists: this.state.readingLists.filter((l) => l.id !== id) });
  }

  async setGoal(goal?: number) {
    if (goal === undefined) await this.db.delete('meta', 'goal');
    else await this.db.put('meta', goal, 'goal');
    this.set({ goal });
  }

  // ---------- الفوائد والمختارات ----------

  /** [restored] يُستخدم عند الاستعادة للإبقاء على المعرّف والتاريخ الأصليين. */
  async saveNote(input: NoteInput, image: ImageChange = { kind: 'keep' }, restored?: { uid: string; createdAt: number }): Promise<number> {
    const old = input.id === undefined ? undefined : this.state.notes.find((n) => n.id === input.id);
    if (input.id !== undefined && !old) throw new UserFacingError('الفائدة غير موجودة');
    const newImageId = image.kind === 'new' ? crypto.randomUUID() : undefined;
    const imageId = image.kind === 'keep' ? old?.imageId : newImageId;
    const error = Object.values(noteErrors(input, !!imageId))[0];
    if (error) throw new UserFacingError(error);

    const now = Date.now();
    const { id: _, ...rest } = input;
    const draft = {
      ...rest,
      source: input.bookId === undefined ? input.source : undefined,
      imageId,
      uid: old?.uid ?? restored?.uid ?? crypto.randomUUID(),
      createdAt: old?.createdAt ?? restored?.createdAt ?? now,
      updatedAt: now,
    } as Note;
    draft.norm = noteNorm(draft);

    const tx = this.db.transaction(['notes', 'images'], 'readwrite');
    const images = tx.objectStore('images');
    const work: Promise<unknown>[] = [];
    if (image.kind === 'new') work.push(images.put(image.full, newImageId), images.put(image.thumb, thumbKey(newImageId!)));
    if (old?.imageId && old.imageId !== imageId) work.push(images.delete(old.imageId), images.delete(thumbKey(old.imageId)));
    const [id] = await Promise.all([
      old ? tx.objectStore('notes').put({ ...draft, id: old.id }) : tx.objectStore('notes').add(draft),
      ...work,
      tx.done,
    ]);
    const saved = { ...draft, id };
    this.set({ notes: old ? this.state.notes.map((n) => (n.id === id ? saved : n)) : [...this.state.notes, saved] });
    return id;
  }

  async deleteNote(id: number) {
    const note = this.state.notes.find((n) => n.id === id);
    const tx = this.db.transaction(['notes', 'images'], 'readwrite');
    const work: Promise<unknown>[] = [tx.objectStore('notes').delete(id)];
    if (note?.imageId) for (const k of [note.imageId, thumbKey(note.imageId)]) work.push(tx.objectStore('images').delete(k));
    await Promise.all([...work, tx.done]);
    this.set({ notes: this.state.notes.filter((n) => n.id !== id) });
  }

  // ---------- الصور ----------

  getImage(imageId: string, thumb = false): Promise<Blob | undefined> {
    return this.db.get('images', thumb ? thumbKey(imageId) : imageId);
  }

  async imageKeys(): Promise<string[]> {
    return this.db.getAllKeys('images');
  }

  private async deleteImage(imageId: string) {
    await this.db.delete('images', imageId);
    await this.db.delete('images', thumbKey(imageId));
  }
}
