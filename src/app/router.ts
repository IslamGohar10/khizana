// تنقل بسيط عبر hash (#/book/12) حتى يعمل زر الرجوع ويفتح الموقع من ملف محلي.
import { useEffect, useState } from 'react';
import { LIST_KINDS, type ListKind } from '../lib/models';

export type Route =
  | { name: 'books' }
  | { name: 'book'; id: number }
  | { name: 'new' }
  | { name: 'edit'; id: number }
  | { name: 'settings' }
  | { name: 'stats' }
  | { name: 'list'; kind: ListKind };

export function parseHash(hash: string): Route {
  const [page, arg] = hash.replace(/^#\/?/, '').split('/');
  const id = Number(arg);
  switch (page) {
    case 'book':
      if (Number.isInteger(id)) return { name: 'book', id };
      break;
    case 'edit':
      if (Number.isInteger(id)) return { name: 'edit', id };
      break;
    case 'new':
      return { name: 'new' };
    case 'settings':
      return { name: 'settings' };
    case 'stats':
      return { name: 'stats' };
    case 'list':
      if ((LIST_KINDS as string[]).includes(arg)) return { name: 'list', kind: arg as ListKind };
      break;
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
