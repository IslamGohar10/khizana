import { useState } from 'react';
import { useRoute } from './app/router';
import { Icon, Toaster } from './app/ui';
import { BookDetails } from './screens/BookDetails';
import { BookForm } from './screens/BookForm';
import { BooksScreen, type BrowseState } from './screens/BooksScreen';
import { Sections } from './screens/Sections';
import { Settings } from './screens/Settings';
import { Shelves, ShelfScreen } from './screens/Shelves';
import { Stats } from './screens/Stats';
import { EditUnit, NewUnit } from './screens/UnitForm';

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
    }
  })();
  const tab = route.name === 'settings' || route.name === 'stats' ? route.name : 'books';

  return (
    <>
      <main className="screen">{screen}</main>
      <nav className="tabbar" aria-label="التنقل">
        <a href="#/" className={tab === 'books' ? 'active' : ''} aria-current={tab === 'books' ? 'page' : undefined}>
          <Icon name="book" />
          مكتبتي
        </a>
        <a href="#/stats" className={tab === 'stats' ? 'active' : ''} aria-current={tab === 'stats' ? 'page' : undefined}>
          <Icon name="chart" />
          الإحصائيات
        </a>
        <a href="#/settings" className={tab === 'settings' ? 'active' : ''} aria-current={tab === 'settings' ? 'page' : undefined}>
          <Icon name="settings" />
          الإعدادات
        </a>
      </nav>
      <Toaster />
    </>
  );
}
