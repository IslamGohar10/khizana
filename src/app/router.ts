// تنقل بسيط عبر hash (#/book/12) حتى يعمل زر الرجوع ويفتح الموقع من ملف محلي.
import { useEffect, useState } from 'react';

export type Route =
  | { name: 'books' }
  | { name: 'book'; id: number }
  | { name: 'new'; shelfId?: number }
  | { name: 'edit'; id: number }
  | { name: 'settings' }
  | { name: 'stats' }
  | { name: 'sections' }
  | { name: 'shelves' }
  | { name: 'shelf'; id: number }
  | { name: 'unit'; id: number }
  | { name: 'unit-new' };

export function parseHash(hash: string): Route {
  const [page, arg] = hash.replace(/^#\/?/, '').split('/');
  const id = Number(arg);
  switch (page) {
    case 'book':
    case 'edit':
    case 'shelf':
    case 'unit':
      if (Number.isInteger(id)) return { name: page, id };
      break;
    case 'new':
      return { name: 'new', shelfId: arg ? id : undefined };
    case 'settings':
    case 'stats':
    case 'sections':
    case 'shelves':
    case 'unit-new':
      return { name: page };
  }
  return { name: 'books' };
}

/** يسأل قبل مغادرة شاشة فيها تغييرات غير محفوظة. يعيد true للسماح بالمغادرة. */
let leaveGuard: (() => boolean) | null = null;
export const setLeaveGuard = (guard: (() => boolean) | null) => {
  leaveGuard = guard;
};

let current = location.hash;

export function useRoute(): Route {
  const [hash, setHash] = useState(current);
  useEffect(() => {
    const onChange = () => {
      if (location.hash === current) return;
      if (leaveGuard && !leaveGuard()) {
        history.pushState(null, '', current || '#/'); // ابقَ في الشاشة الحالية
        return;
      }
      current = location.hash;
      setHash(current);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseHash(hash);
}
