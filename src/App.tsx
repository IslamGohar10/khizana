import { useState } from 'react';
import { useRoute, type Route } from './app/router';
import { Icon, Toaster } from './app/ui';
import { BookDetails } from './screens/BookDetails';
import { BookForm } from './screens/BookForm';
import { BooksScreen, type BrowseState } from './screens/BooksScreen';
import { ChooseBook, EditSession, FinishSession, NewSession, ReadingDone, ReadingNow, Sessions, TimerScreen } from './screens/Reading';
import { Sections } from './screens/Sections';
import { Settings } from './screens/Settings';
import { Shelves, ShelfScreen } from './screens/Shelves';
import { Stats } from './screens/Stats';
import { EditUnit, NewUnit } from './screens/UnitForm';

const TABS = [
  { id: 'books', href: '#/books', icon: 'book', label: 'مكتبتي' },
  { id: 'reading', href: '#/reading', icon: 'read', label: 'قراءاتي' },
  { id: 'stats', href: '#/stats', icon: 'chart', label: 'الإحصائيات' },
  { id: 'settings', href: '#/settings', icon: 'settings', label: 'الإعدادات' },
] as const;
/** تبويب كل شاشة. غير المذكور يتبع «مكتبتي». */
const TAB_OF: Partial<Record<Route['name'], (typeof TABS)[number]['id']>> = {
  reading: 'reading',
  'reading-done': 'reading',
  sessions: 'reading',
  'choose-book': 'reading',
  timer: 'reading',
  finish: 'reading',
  session: 'reading',
  'session-new': 'reading',
  stats: 'stats',
  settings: 'settings',
};

export function App() {
  const route = useRoute();
  // البحث والتصفية يبقيان عند فتح كتاب والرجوع للقائمة
  const [browse, setBrowse] = useState<BrowseState>({ query: '', filter: {}, sort: 'newest' });

  const screen = (() => {
    switch (route.name) {
      case 'books':
        return <BooksScreen browse={browse} setBrowse={setBrowse} />;
      case 'book':
        return <BookDetails key={route.id} id={route.id} />;
      case 'new':
        return <BookForm key="new" shelfId={route.shelfId} />;
      case 'edit':
        return <BookForm key={`edit-${route.id}`} id={route.id} />;
      case 'stats':
        return <Stats />;
      case 'settings':
        return <Settings />;
      case 'sections':
        return <Sections />;
      case 'shelves':
        return <Shelves />;
      case 'shelf':
        return <ShelfScreen key={route.id} id={route.id} />;
      case 'unit':
        return <EditUnit key={route.id} id={route.id} />;
      case 'unit-new':
        return <NewUnit />;
      case 'reading':
        return <ReadingNow />;
      case 'reading-done':
        return <ReadingDone />;
      case 'sessions':
        return <Sessions />;
      case 'choose-book':
        return <ChooseBook manual={route.manual} />;
      case 'timer':
        return <TimerScreen />;
      case 'finish':
        return <FinishSession />;
      case 'session':
        return <EditSession key={route.id} id={route.id} />;
      case 'session-new':
        return <NewSession key={route.id} bookId={route.id} />;
    }
  })();
  const tab = TAB_OF[route.name] ?? 'books';

  return (
    <>
      <main className="screen">{screen}</main>
      <nav className="tabbar" aria-label="التنقل">
        {TABS.map((t) => (
          <a key={t.id} href={t.href} className={tab === t.id ? 'active' : ''} aria-current={tab === t.id ? 'page' : undefined}>
            <Icon name={t.icon} />
            {t.label}
          </a>
        ))}
      </nav>
      <Toaster />
    </>
  );
}
