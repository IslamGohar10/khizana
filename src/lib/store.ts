// حفظ البيانات في IndexedDB داخل المتصفح، مع نسخة في الذاكرة تقرأ منها الشاشات.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { checkName, hasDuplicate, sortItems, usageCount, withNorms } from './library';
import { LIST_INFO, UserFacingError, type Book, type BookInput, type ListKind, type NamedItem, type Shelf, type Status } from './models';
import { ar, normalizeArabic } from './arabic';
import { DB_VERSION, upgradeDb } from './upgrade';

export interface KhizanaSchema extends DBSchema {
  books: { key: number; value: Book };
  images: { key: string; value: Blob };
  sections: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  bookcases: { key: number; value: NamedItem; indexes: { nameNorm: string } };
  shelves: { key: number; value: Shelf; indexes: { unitName: [number, string] } };
}

export interface LibraryState {
  books: Book[];
  sections: NamedItem[];
  bookcases: NamedItem[];
  shelves: Shelf[];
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
    const shelf = this.state.shelves.find((s) => s.id === input.shelfId);
    const shelfId = shelf && shelf.bookcaseId === input.bookcaseId ? shelf.id : undefined; // الرف يتبع الوحدة المختارة
    const draft = withNorms({ ...input, shelfId, id: input.id ?? 0, imageId, createdAt: old?.createdAt ?? createdAt ?? now, updatedAt: now });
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
