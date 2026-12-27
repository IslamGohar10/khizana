// ترقية البيانات المحفوظة من إصدار أقدم. لا تُعدَّل خطوة نُشرت؛ أضف خطوة جديدة وارفع DB_VERSION.
import type { IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';
import { normalizeArabic } from './arabic';
import { nameKey, withNorms } from './library';
import { DEFAULT_LISTS, lastSessionStart } from './lists';
import type { ListKind, NamedItem, ReadingList } from './models';
import type { KhizanaSchema } from './store';

export const DB_VERSION = 4;

type Item = { id: number; name: string };
type Placed = { bookcaseId?: number; shelfId?: number };

/** قبل الإصدار 2 كانت الرفوف قائمة واحدة لكل الوحدات. تأخذ كل وحدة نسخة منها، ويبقى كل كتاب في مكانه. */
export function convertShelves<B extends Placed>(oldUnits: Item[], oldShelves: Item[], books: B[]) {
  const units = [...oldUnits];
  const unitIds = new Set(units.map((u) => u.id));
  const shelfIds = new Set(oldShelves.map((s) => s.id));
  const hasUnit = (b: B) => b.bookcaseId !== undefined && unitIds.has(b.bookcaseId);
  const hasShelf = (b: B) => b.shelfId !== undefined && shelfIds.has(b.shelfId);

  // كتب لها رف بلا وحدة، أو رفوف ولا توجد وحدات أصلاً
  const homeless = books.filter((b) => hasShelf(b) && !hasUnit(b));
  let extraId: number | undefined;
  let extraShelves = oldShelves;
  if (homeless.length || (!units.length && oldShelves.length)) {
    const name = homeless.length ? 'غير محددة' : 'وحدة ١';
    const same = units.find((u) => normalizeArabic(u.name) === normalizeArabic(name));
    extraId = same?.id ?? Math.max(0, ...unitIds) + 1;
    if (!same) {
      if (units.length) extraShelves = oldShelves.filter((s) => homeless.some((b) => b.shelfId === s.id));
      units.push({ id: extraId, name });
    }
  }

  const shelves: (Item & { bookcaseId: number })[] = [];
  const newId = new Map<string, number>();
  for (const u of units) {
    for (const s of u.id === extraId ? extraShelves : oldShelves) {
      shelves.push({ id: shelves.length + 1, name: s.name, bookcaseId: u.id });
      newId.set(`${u.id}/${s.id}`, shelves.length);
    }
  }
  return {
    bookcases: units,
    shelves,
    books: books.map((b) => {
      const bookcaseId = hasUnit(b) ? b.bookcaseId : hasShelf(b) ? extraId : undefined;
      return { ...b, bookcaseId, shelfId: newId.get(`${bookcaseId}/${b.shelfId}`) };
    }),
  };
}

/** يعيد حساب حقل البحث، ويميّز الأسماء التي أصبحت متطابقة مثل «رف ١» و«رف 1». الترتيب بالمعرّف ليعطي النتيجة نفسها في الترقية والاستعادة. */
export function renorm<T extends Item>(kind: ListKind, items: T[]): (T & NamedItem)[] {
  const seen = new Set<string>();
  return [...items].sort((a, b) => a.id - b.id).map((i) => {
    let name = i.name;
    for (let n = 2; seen.has(nameKey(kind, name)); n++) name = `${i.name} (${n})`;
    seen.add(nameKey(kind, name));
    return { ...i, name, nameNorm: normalizeArabic(name) };
  });
}

type Tx = IDBPTransaction<KhizanaSchema, StoreNames<KhizanaSchema>[], 'versionchange'>;

export async function upgradeDb(db: IDBPDatabase<KhizanaSchema>, oldVersion: number, _new: number | null, tx: Tx) {
  try {
    if (oldVersion < 1) {
      db.createObjectStore('books', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('images');
      for (const k of ['sections', 'bookcases'] as const) {
        db.createObjectStore(k, { keyPath: 'id', autoIncrement: true }).createIndex('nameNorm', 'nameNorm', { unique: true });
      }
    }
    if (oldVersion < 2) {
      const oldShelves = oldVersion ? await tx.objectStore('shelves').getAll() : [];
      if (oldVersion) db.deleteObjectStore('shelves');
      const shelfStore = db.createObjectStore('shelves', { keyPath: 'id', autoIncrement: true });
      shelfStore.createIndex('unitName', ['bookcaseId', 'nameNorm'], { unique: true });
      if (oldVersion) {
        const sections = renorm('sections', await tx.objectStore('sections').getAll());
        const converted = convertShelves(
          renorm('bookcases', await tx.objectStore('bookcases').getAll()),
          renorm('shelves', oldShelves),
          await tx.objectStore('books').getAll(),
        );
        // المسح أولاً حتى لا يتعارض اسم جديد مع اسم قديم لم يُحدَّث بعد
        await tx.objectStore('sections').clear();
        await tx.objectStore('bookcases').clear();
        for (const s of sections) await tx.objectStore('sections').put(s);
        for (const u of converted.bookcases) await tx.objectStore('bookcases').put({ ...u, nameNorm: normalizeArabic(u.name) });
        for (const s of converted.shelves) await shelfStore.put({ ...s, nameNorm: normalizeArabic(s.name) });
        for (const b of converted.books) await tx.objectStore('books').put(withNorms(b));
      }
    }
    if (oldVersion < 3) {
      db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('notes', { keyPath: 'id', autoIncrement: true });
      db.createObjectStore('meta');
    }
    if (oldVersion < 4) {
      const lists = db.createObjectStore('readingLists', { keyPath: 'id', autoIncrement: true });
      for (const name of DEFAULT_LISTS) await lists.add({ name, nameNorm: normalizeArabic(name), entries: [] } as unknown as ReadingList);
      const last = lastSessionStart(await tx.objectStore('sessions').getAll());
      for (const b of await tx.objectStore('books').getAll()) {
        if (b.status === 2 && last.has(b.id)) await tx.objectStore('books').put({ ...b, finishedAt: last.get(b.id) });
      }
    }
  } catch (e) {
    console.error('upgrade failed:', e);
    // idb لا ينتظر هذه الدالة: بدون الإلغاء تُحفظ ترقية ناقصة. الإلغاء يعيد البيانات كما كانت ويجعل الفتح يفشل.
    tx.done.catch(() => {});
    try {
      tx.abort();
    } catch {
      // أُلغيت بالفعل
    }
  }
}
