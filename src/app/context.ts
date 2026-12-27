import { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { groupByBook } from '../lib/reading';
import type { Library } from '../lib/store';

export const LibraryContext = createContext<Library | null>(null);

export function useLibrary(): Library {
  const lib = useContext(LibraryContext);
  if (!lib) throw new Error('LibraryContext missing');
  return lib;
}

/** يعيد الرسم عند كل تغيير في البيانات. */
export function useLibraryState() {
  const lib = useLibrary();
  return useSyncExternalStore(lib.subscribe, lib.getState);
}

/** جلسات كل كتاب، الأحدث أولاً. */
export function useSessionsByBook() {
  const { sessions } = useLibraryState();
  return useMemo(() => groupByBook(sessions), [sessions]);
}
