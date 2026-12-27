import { useState } from 'react';
import { useRoute, type Route } from './app/router';
import { Icon, Toaster } from './app/ui';
import { Backup } from './screens/Backup';
import { BookDetails } from './screens/BookDetails';
import { BookForm } from './screens/BookForm';
import { BooksScreen, type BrowseState } from './screens/BooksScreen';
import { Home, More } from './screens/Home';
import { ListAdd, Lists, ListScreen } from './screens/Lists';
import { NoteForm } from './screens/NoteForm';
import { NoteDetails, Notes, ShareNote } from './screens/Notes';
import { ChooseBook, EditSession, FinishSession, NewSession, ReadingDone, ReadingNow, Sessions, TimerScreen } from './screens/Reading';
import { Sections } from './screens/Sections';
import { Settings } from './screens/Settings';
import { Shelves, ShelfScreen } from './screens/Shelves';
import { Stats } from './screens/Stats';
import { EditUnit, NewUnit } from './screens/UnitForm';

const TABS = [
  { id: 'home', href: '#/', icon: 'home', label: 'الرئيسية' },
  { id: 'books', href: '#/books', icon: 'book', label: 'مكتبتي' },
  { id: 'reading', href: '#/reading', icon: 'read', label: 'قراءاتي' },
  { id: 'notes', href: '#/notes', icon: 'bookmark', label: 'فوائدي' },
  { id: 'more', href: '#/more', icon: 'more', label: 'المزيد' },
] as const;
type Tab = (typeof TABS)[number]['id'];
/** شاشات كل تبويب. غير المذكور يتبع «مكتبتي». */
const SCREENS: Partial<Record<Tab, Route['name'][]>> = {
  home: ['home'],
  reading: ['reading', 'reading-done', 'lists', 'list', 'list-add', 'sessions', 'choose-book', 'timer', 'finish', 'session', 'session-new'],
  notes: ['notes', 'poetry', 'prose', 'note', 'note-new', 'note-edit', 'note-share'],
  more: ['more', 'stats', 'backup', 'settings'],
};

export function App() {
  const route = useRoute();
  // البحث والتصفية يبقيان عند فتح كتاب والرجوع للقائمة
  const [browse, setBrowse] = useState<BrowseState>({ query: '', filter: {}, sort: 'newest' });

  const screen = (() => {
    switch (route.name) {
      case 'home':
        return <Home />;
      case 'more':
        return <More />;
      case 'backup':
        return <Backup />;
      case 'notes':
        return <Notes key="benefit" kind="benefit" />;
      case 'poetry':
      case 'prose':
        return <Notes key={route.name} kind={route.name} />;
      case 'note':
        return <NoteDetails key={route.id} id={route.id} />;
      case 'note-share':
        return <ShareNote key={route.id} id={route.id} />;
      case 'note-edit':
        return <NoteForm key={`edit-${route.id}`} id={route.id} />;
      case 'note-new':
        return <NoteForm key="new" start={route.start} />;
      case 'books':
        return <BooksScreen browse={browse} setBrowse={setBrowse} />;
      case 'book':
        return <BookDetails key={route.id} id={route.id} />;
      case 'new':
        return <BookForm key="new" shelfId={route.shelfId} />;
      case 'new-listed':
        return <BookForm key="new" listed={route} />;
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
      case 'lists':
        return <Lists />;
      case 'list':
        return <ListScreen key={route.id} id={route.id} />;
      case 'list-add':
        return <ListAdd key={route.id} id={route.id} />;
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
  const tab = (Object.keys(SCREENS) as Tab[]).find((t) => SCREENS[t]!.includes(route.name)) ?? 'books';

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
