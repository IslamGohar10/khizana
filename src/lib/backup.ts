// النسخ الاحتياطي: ملف ZIP فيه data.json وصور الأغلفة في images/.
// الملفات مخزنة بلا ضغط (الصور JPEG مضغوطة أصلاً)، فتُقرأ كل صورة مباشرة من الملف عند الاستعادة دون تحميل النسخة كلها في الذاكرة.
import { inflateSync, strFromU8, strToU8, Zip, ZipPassThrough } from 'fflate';
import { normalizeArabic } from './arabic';
import { LIST_KINDS, UserFacingError, type Book, type ListKind, type NamedItem, type Status } from './models';
import type { ImageChange, Library } from './store';

export const BACKUP_FORMAT = 'khizana-backup';
const DATA_FILE = 'data.json';
const imagePath = (key: string) => `images/${key}.jpg`;

export interface BackupData {
  format: typeof BACKUP_FORMAT;
  version: 1;
  exportedAt: number;
  sections: NamedItem[];
  bookcases: NamedItem[];
  shelves: NamedItem[];
  books: Book[];
}

// ---------- الإنشاء ----------

export async function createBackup(lib: Library): Promise<Blob> {
  const state = lib.getState();
  const data: BackupData = {
    format: BACKUP_FORMAT,
    version: 1,
    exportedAt: Date.now(),
    sections: state.sections,
    bookcases: state.bookcases,
    shelves: state.shelves,
    books: state.books,
  };

  const parts: Blob[] = [];
  let finish!: () => void;
  let fail!: (e: unknown) => void;
  const finished = new Promise<void>((res, rej) => ((finish = res), (fail = rej)));
  const zip = new Zip((err, chunk, final) => {
    if (err) return fail(err);
    parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>])); // قطع صغيرة: المتصفح لا يحتاج كل النسخة في الذاكرة دفعة واحدة
    if (final) finish();
  });
  const add = (name: string, bytes: Uint8Array) => {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  };

  add(DATA_FILE, strToU8(JSON.stringify(data)));
  for (const b of state.books) {
    if (!b.imageId) continue;
    for (const thumb of [false, true]) {
      const blob = await lib.getImage(b.imageId, thumb);
      if (blob) add(imagePath(thumb ? `${b.imageId}-t` : b.imageId), new Uint8Array(await blob.arrayBuffer()));
    }
  }
  zip.end();
  await finished;
  return new Blob(parts, { type: 'application/zip' });
}

// ---------- قراءة ملف ZIP ----------

type EntryReader = () => Promise<Blob>;

/** يقرأ فهرس ملف ZIP ويعيد قارئاً لكل ملف فيه. */
export async function readZip(file: Blob): Promise<Map<string, EntryReader>> {
  const bytes = async (start: number, end: number) => new DataView(await file.slice(start, end).arrayBuffer());
  const invalid = () => new UserFacingError('الملف ليس نسخة احتياطية صالحة');

  // نهاية الفهرس (EOCD) في آخر 64KB من الملف
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = await bytes(tailStart, file.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw invalid();
  const count = tail.getUint16(eocd + 10, true);
  const cdSize = tail.getUint32(eocd + 12, true);
  const cdOffset = tail.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > file.size) throw invalid();

  const cd = await bytes(cdOffset, cdOffset + cdSize);
  const decoder = new TextDecoder();
  const entries = new Map<string, EntryReader>();
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw invalid();
    const method = cd.getUint16(p + 10, true);
    const compSize = cd.getUint32(p + 20, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    const localOffset = cd.getUint32(p + 42, true);
    const name = decoder.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;

    entries.set(name, async () => {
      const local = await bytes(localOffset, localOffset + 30);
      if (local.getUint32(0, true) !== 0x04034b50) throw invalid();
      const start = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true);
      const data = file.slice(start, start + compSize);
      if (method === 0) return data;
      if (method === 8) return new Blob([inflateSync(new Uint8Array(await data.arrayBuffer())) as Uint8Array<ArrayBuffer>]);
      throw invalid();
    });
  }
  return entries;
}

// ---------- التحقق من البيانات (الملف من خارج التطبيق) ----------

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);

function parseItems(v: unknown): { id: number; name: string }[] {
  if (!Array.isArray(v)) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  return v.flatMap((i) => {
    const id = int(i?.id);
    const name = str(i?.name);
    return id !== undefined && name ? [{ id, name }] : [];
  });
}

export interface ImportSummary {
  added: number;
  duplicates: number;
  invalid: number;
  listsCreated: number;
}

/** يدمج النسخة الاحتياطية في المكتبة الحالية. الكتب المكررة (نفس العنوان والمؤلف) تُتخطى.
 *  إعادة الاستعادة بعد انقطاعها آمنة: ما أُضيف سابقاً يُعدّ مكرراً. */
export async function restoreBackup(lib: Library, file: Blob): Promise<ImportSummary> {
  const zip = await readZip(file);
  const readData = zip.get(DATA_FILE);
  if (!readData) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(strFromU8(new Uint8Array(await (await readData()).arrayBuffer())));
  } catch {
    throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');
  }
  if (raw?.format !== BACKUP_FORMAT) throw new UserFacingError('الملف ليس نسخة احتياطية من الخزانة الجوهرية');
  if (raw.version !== 1) throw new UserFacingError('هذه النسخة الاحتياطية من إصدار أحدث من التطبيق');
  if (!Array.isArray(raw.books)) throw new UserFacingError('الملف ليس نسخة احتياطية صالحة');

  const summary: ImportSummary = { added: 0, duplicates: 0, invalid: 0, listsCreated: 0 };

  // القوائم: تُطابق بالاسم بعد التوحيد، وما لا يوجد يُضاف
  const idMap = {} as Record<ListKind, Map<number, number>>;
  for (const kind of LIST_KINDS) {
    idMap[kind] = new Map();
    for (const item of parseItems(raw[kind])) {
      const existing = lib.getState()[kind].find((i) => i.nameNorm === normalizeArabic(item.name));
      if (existing) idMap[kind].set(item.id, existing.id);
      else {
        idMap[kind].set(item.id, await lib.addItem(kind, item.name));
        summary.listsCreated++;
      }
    }
  }

  // عدد الموجود من كل عنوان+مؤلف: تُتخطّى من النسخة نسخٌ بعدده فقط، فتبقى الطبعات المتعددة المحفوظة عمداً
  // وتكون إعادة الاستعادة بعد انقطاعها آمنة
  const existing = new Map<string, number>();
  for (const b of lib.getState().books) {
    const k = `${b.titleNorm}\u0000${b.authorNorm}`;
    existing.set(k, (existing.get(k) ?? 0) + 1);
  }
  for (const b of raw.books as Record<string, unknown>[]) {
    const title = str(b?.title);
    const author = str(b?.author);
    const sectionId = idMap.sections.get(int(b?.sectionId) ?? NaN);
    if (!title || !author || sectionId === undefined) {
      summary.invalid++;
      continue;
    }
    const key = `${normalizeArabic(title)}\u0000${normalizeArabic(author)}`;
    const left = existing.get(key) ?? 0;
    if (left > 0) {
      existing.set(key, left - 1);
      summary.duplicates++;
      continue;
    }

    let image: ImageChange = { kind: 'keep' };
    const imageId = str(b.imageId);
    if (imageId) {
      const full = zip.get(imagePath(imageId));
      const thumb = zip.get(imagePath(`${imageId}-t`));
      if (full && thumb) image = { kind: 'new', full: await full(), thumb: await thumb() };
    }
    const volumes = int(b.volumes);
    const status = int(b.status);
    const createdAt = int(b.createdAt);
    await lib.saveBook(
      {
        title,
        author,
        sectionId,
        editor: str(b.editor),
        publisher: str(b.publisher),
        edition: str(b.edition),
        volumes: volumes !== undefined && volumes > 0 ? volumes : undefined,
        status: status === 1 || status === 2 ? (status as Status) : 0,
        bookcaseId: idMap.bookcases.get(int(b.bookcaseId) ?? NaN),
        shelfId: idMap.shelves.get(int(b.shelfId) ?? NaN),
        description: str(b.description),
      },
      image,
      createdAt,
    );
    summary.added++;
  }
  return summary;
}
