import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeArabic, searchTokens } from './arabic';
import { queryBooks } from './library';
import { UserFacingError, type BookInput } from './models';
import { Library } from './store';

describe('normalizeArabic', () => {
  it('يحذف التشكيل والتطويل', () => expect(normalizeArabic('الْفِقْـهُ')).toBe('الفقه'));
  it('يوحد الهمزات', () => expect(normalizeArabic('إحياء أبو آدم')).toBe('احياء ابو ادم'));
  it('ة/ه و ى/ي', () => expect(normalizeArabic('مكتبة مصطفى')).toBe('مكتبه مصطفي'));
  it('المسافات', () => expect(searchTokens('  صحيح   البخاري ')).toEqual(['صحيح', 'البخاري']));
});

describe('Library', () => {
  let lib: Library;
  let dbCount = 0;
  afterEach(() => lib.close());

  async function setup() {
    lib = await Library.open(`test-${++dbCount}`);
    const fiqh = await lib.addItem('sections', 'الفقه');
    const hadith = await lib.addItem('sections', 'الحديث');
    const add = (title: string, author: string, extra: Partial<BookInput> = {}) =>
      lib.saveBook({ title, author, sectionId: fiqh, status: 0, ...extra });
    const search = (q: string, filter = {}, sort: 'title' | 'newest' | 'author' = 'title') =>
      queryBooks(lib.getState().books, q, filter, sort).map((b) => b.title);
    return { fiqh, hadith, add, search };
  }

  it('البحث يتجاهل التشكيل والهمزات ويبحث في الناشر والمحقق', async () => {
    const { add, search } = await setup();
    await add('إحياء علوم الدين', 'أبو حامد الغزالي', { publisher: 'دار المنهاج' });
    await add('المغني', 'ابن قدامة', { editor: 'التركي' });
    expect(search('احياء الغزالى')).toEqual(['إحياء علوم الدين']);
    expect(search('قدامه')).toEqual(['المغني']);
    expect(search('المنهاج')).toEqual(['إحياء علوم الدين']);
    expect(search('التركي')).toEqual(['المغني']);
    expect(search('')).toHaveLength(2);
  });

  it('التصفية والترتيب', async () => {
    const { add, search, hadith } = await setup();
    await add('ب', 'x', { status: 2 });
    await add('أ', 'y', { sectionId: hadith });
    expect(search('', { status: 2 })).toEqual(['ب']);
    expect(search('', { sectionId: hadith })).toEqual(['أ']);
    expect(search('')).toEqual(['أ', 'ب']);
    expect(search('', {}, 'newest')).toEqual(['أ', 'ب']);
  });

  it('كشف التكرار', async () => {
    const { add } = await setup();
    const id = await add('إحياء علوم الدين', 'الغزالي');
    expect(lib.isDuplicate('احياء علوم الدين', 'الغزالى')).toBe(true);
    expect(lib.isDuplicate('احياء علوم الدين', 'الغزالي', id)).toBe(false);
    expect(lib.isDuplicate('المغني', 'الغزالي')).toBe(false);
  });

  it('الأسماء المتقاربة ممنوعة، وحذف العنصر المستخدم ممنوع', async () => {
    const { add, fiqh, hadith } = await setup();
    await expect(lib.addItem('sections', 'الفقة')).rejects.toBeInstanceOf(UserFacingError);
    await expect(lib.addItem('sections', '  ')).rejects.toBeInstanceOf(UserFacingError);
    await lib.renameItem('sections', fiqh, 'الفِقه'); // نفس العنصر مسموح
    await add('المغني', 'ابن قدامة');
    await expect(lib.deleteItem('sections', fiqh)).rejects.toBeInstanceOf(UserFacingError);
    await lib.deleteItem('sections', hadith);
    expect(lib.getState().sections.map((s) => s.name)).toEqual(['الفِقه']);
  });

  it('البيانات تبقى بعد إعادة الفتح، والصور القديمة تُحذف عند الاستبدال', async () => {
    const { add } = await setup();
    const img = () => ({ kind: 'new' as const, full: new Blob(['full']), thumb: new Blob(['t']) });
    const id = await add('المغني', 'ابن قدامة');
    const input = { ...lib.getState().books[0] };

    await lib.saveBook(input, img());
    const first = lib.getState().books[0].imageId!;
    expect(await lib.imageKeys()).toEqual([first, `${first}-t`].sort());

    await lib.saveBook(input, img());
    const second = lib.getState().books[0].imageId!;
    expect(second).not.toBe(first);
    expect(await lib.imageKeys()).toEqual([second, `${second}-t`].sort());

    await lib.saveBook(input, { kind: 'remove' });
    expect(await lib.imageKeys()).toEqual([]);

    lib.close();
    lib = await Library.open(`test-${dbCount}`);
    expect(lib.getState().books.map((b) => [b.id, b.title])).toEqual([[id, 'المغني']]);
    expect(lib.getState().sections).toHaveLength(2);
  });
});
