// تنقل بسيط عبر hash (#/book/12) حتى يعمل زر الرجوع ويفتح الموقع من ملف محلي.
import { useEffect, useRef, useState } from 'react';
import { parseCount } from '../lib/arabic';
import { NOTE_KINDS } from '../lib/notes';
import type { NewNote } from '../screens/NoteForm';

export type Route =
  | { name: 'home' }
  | { name: 'more' }
  | { name: 'backup' }
  | { name: 'notes' }
  | { name: 'poetry' }
  | { name: 'prose' }
  | { name: 'note'; id: number }
  | { name: 'note-edit'; id: number }
  | { name: 'note-share'; id: number }
  | { name: 'note-new'; start: NewNote }
  | { name: 'books' }
  | { name: 'book'; id: number }
  | { name: 'new'; shelfId?: number }
  | { name: 'new-listed'; id: number; index: number }
  | { name: 'edit'; id: number }
  | { name: 'settings' }
  | { name: 'stats' }
  | { name: 'sections' }
  | { name: 'shelves' }
  | { name: 'shelf'; id: number }
  | { name: 'unit'; id: number }
  | { name: 'unit-new' }
  | { name: 'reading' }
  | { name: 'reading-done' }
  | { name: 'lists' }
  | { name: 'list'; id: number }
  | { name: 'list-add'; id: number }
  | { name: 'sessions' }
  | { name: 'choose-book'; manual: boolean }
  | { name: 'timer' }
  | { name: 'finish' }
  | { name: 'session'; id: number }
  | { name: 'session-new'; id: number };

export function parseHash(hash: string): Route {
  const [page, arg, ...rest] = hash.replace(/^#\/?/, '').split('/');
  const id = Number(arg);
  switch (page) {
    case 'book':
    case 'edit':
    case 'shelf':
    case 'unit':
    case 'session':
    case 'session-new':
    case 'note':
    case 'note-edit':
    case 'note-share':
    case 'list':
    case 'list-add':
      if (Number.isInteger(id)) return { name: page, id };
      break;
    case 'new':
      return { name: 'new', shelfId: arg ? id : undefined };
    case 'settings':
    case 'stats':
    case 'sections':
    case 'shelves':
    case 'unit-new':
    case 'reading':
    case 'reading-done':
    case 'lists':
    case 'sessions':
    case 'timer':
    case 'finish':
    case 'books':
    case 'more':
    case 'backup':
    case 'notes':
    case 'poetry':
    case 'prose':
      return { name: page };
  }
  if (page === 'note-new') {
    const [bookId, volume, page] = rest.map((v) => parseCount(v) || undefined);
    return { name: 'note-new', start: { kind: NOTE_KINDS.find((k) => k.value === arg)?.value ?? 'benefit', bookId, volume, page } };
  }
  if (page === 'new-listed') return { name: 'new-listed', id, index: Number(rest[0]) };
  if (page === 'choose-book') return { name: 'choose-book', manual: arg === 'manual' };
  return { name: 'home' };
}

/** يسأل قبل مغادرة شاشة فيها تغييرات غير محفوظة. يعيد true للسماح بالمغادرة. */
let leaveGuard: (() => boolean) | null = null;
const setLeaveGuard = (guard: (() => boolean) | null) => {
  leaveGuard = guard;
};

/** يسأل قبل ضياع تغييرات غير محفوظة (زر الرجوع أو إغلاق الصفحة).
 *  [closeOpen] يغلق نافذة مفتوحة داخل الشاشة بدل المغادرة، ويعيد true إن أغلق شيئاً.
 *  تُستدعى الدالة المُعادة بعد الحفظ وقبل الانتقال، حتى لا يُسأل المستخدم عمّا حُفظ. */
export function useUnsaved(dirty: boolean, closeOpen?: () => boolean): () => void {
  const saved = useRef(false);
  useEffect(() => {
    setLeaveGuard(() => saved.current || (!closeOpen?.() && (!dirty || confirm('هل تريد تجاهل التغييرات؟'))));
    return () => setLeaveGuard(null);
  });
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);
  return () => {
    saved.current = true;
  };
}

let current = location.hash;
// ترتيب كل صفحة في السجل، لنعرف هل كان الانتقال رجوعاً أم إلى صفحة جديدة
const indexOf = (state: unknown): number | undefined => (state as { index?: number } | null)?.index;
let index = indexOf(history.state) ?? 0;
history.replaceState({ index }, '');

export function useRoute(): Route {
  const [hash, setHash] = useState(current);
  useEffect(() => {
    const onChange = () => {
      if (location.hash === current) return;
      if (leaveGuard && !leaveGuard()) {
        // ابقَ في الشاشة الحالية، دون ترك الصفحة المرفوضة خلفها في السجل
        if ((indexOf(history.state) ?? Infinity) < index) history.pushState({ index }, '', current || '#/');
        else history.back();
        return;
      }
      current = location.hash;
      const known = indexOf(history.state);
      index = known ?? index + 1;
      if (known === undefined) history.replaceState({ index }, '');
      setHash(current);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseHash(hash);
}
