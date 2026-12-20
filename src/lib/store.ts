// حفظ البيانات في IndexedDB داخل المتصفح، مع نسخة في الذاكرة تقرأ منها الشاشات.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { checkName, hasDuplicate, sortItems, usageCount, withNorms } from './library';
import { LIST_INFO, LIST_KINDS, UserFacingError, type Book, type BookInput, type ListKind, type NamedItem, type Status } from './models';
import { normalizeArabic } from './arabic';

interface KhizanaSchema extends DBSchema {
  books: { key: number; value: Book };
  images: { key: string; value: Blob };
  sections: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  bookcases: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  shelves: { key: number; value: NamedItem; indexes: { nameNorm: string } };
}

export interface LibraryState {
  books: Book[];
  sections: NamedItem[];
  bookcases: NamedItem[];
  shelves: NamedItem[];
}

/** صورة الغلاف عند الحفظ: إبقاء الحالية، أو حذفها، أو استبدالها (الكاملة + المصغرة). */
export type ImageChange = { kind: 'keep' } | { kind: 'remove' } | { kind: 'new'; full: Blob; thumb: Blob };

const thumbKey = (id: string) => `${id}-t`;

export class Library {
  private listeners = new Set<() => void>();

  private constructor(
    private db: IDBPDatabase<KhizanaSchema>,
    private state: LibraryState,
  ) {}

  static async open(name = 'khizana'): Promise<Library> {
    const db = await openDB<KhizanaSchema>(name, 1, {
      upgrade(db) {
        db.createObjectStore('books', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('images');
        for (const k of LIST_KINDS) {
          db.createObjectStore(k, { keyPath: 'id', autoIncrement: true }).createIndex('nameNorm', 'nameNorm', { unique: true });
        }
      },
      // تبويب آخر يحدّث القاعدة أو يحذفها: نغلق الاتصال حتى لا يتعطل (يحتاج هذا التبويب إعادة تحميل بعدها)
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase).close();
      },
    });
    const [books, sections, bookcases, shelves] = await Promise.all([
      db.getAll('books'),
      db.getAll('sections'),
      db.getAll('bookcases'),
      db.getAll('shelves'),
    ]);
    return new Library(db, { books, sections: sortItems(sections), bookcases: sortItems(bookcases), shelves: sortItems(shelves) });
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

  // ---------- الأقسام والمكتبات والرفوف ----------

  async addItem(kind: ListKind, name: string): Promise<number> {
    const n = checkName(kind, this.state[kind], name);
    const item = { name: n, nameNorm: normalizeArabic(n) } as NamedItem;
    const id = await this.db.add(kind, item);
    this.set({ [kind]: sortItems([...this.state[kind], { ...item, id }]) });
    return id;
  }

  async renameItem(kind: ListKind, id: number, name: string) {
    const n = checkName(kind, this.state[kind], name, id);
    const item: NamedItem = { id, name: n, nameNorm: normalizeArabic(n) };
    await this.db.put(kind, item);
    this.set({ [kind]: sortItems(this.state[kind].map((i) => (i.id === id ? item : i))) });
  }

  async deleteItem(kind: ListKind, id: number) {
    const uses = usageCount(this.state.books, kind, id);
    if (uses > 0) {
      throw new UserFacingError(`لا يمكن حذف ${LIST_INFO[kind].singular} لأن ${uses} كتاب يستخدمه. انقل الكتب أولاً.`);
    }
    await this.db.delete(kind, id);
    this.set({ [kind]: this.state[kind].filter((i) => i.id !== id) });
  }

  // ---------- الكتب ----------

  isDuplicate = (title: string, author: string, excludeId?: number) =>
    hasDuplicate(this.state.books, title, author, excludeId);

  /** [createdAt] يُستخدم عند الاستعادة للإبقاء على تاريخ الإضافة الأصلي. */
  async saveBook(input: BookInput, image: ImageChange = { kind: 'keep' }, createdAt?: number): Promise<number> {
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
    const draft = withNorms({ ...input, id: input.id ?? 0, imageId, createdAt: old?.createdAt ?? createdAt ?? now, updatedAt: now });
    let book: Book;
    try {
      if (old) {
        await this.db.put('books', draft);
        book = draft;
      } else {
        const { id: _, ...rest } = draft;
        book = { ...draft, id: await this.db.add('books', rest as Book) };
      }
    } catch (e) {
      if (newImageId) await this.deleteImage(newImageId); // لا نترك صورة يتيمة إذا فشل الحفظ
      throw e;
    }
    if (old?.imageId && old.imageId !== imageId) await this.deleteImage(old.imageId);

    this.set({ books: old ? this.state.books.map((b) => (b.id === book.id ? book : b)) : [...this.state.books, book] });
    return book.id;
  }

  async setStatus(id: number, status: Status) {
    const book = this.state.books.find((b) => b.id === id);
    if (!book) return;
    const updated = { ...book, status, updatedAt: Date.now() };
    await this.db.put('books', updated);
    this.set({ books: this.state.books.map((b) => (b.id === id ? updated : b)) });
  }

  async deleteBook(id: number) {
    const book = this.state.books.find((b) => b.id === id);
    await this.db.delete('books', id);
    if (book?.imageId) await this.deleteImage(book.imageId);
    this.set({ books: this.state.books.filter((b) => b.id !== id) });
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
