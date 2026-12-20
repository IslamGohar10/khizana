import { useState } from 'react';
import { useRoute } from './app/router';
import { Icon, Toaster } from './app/ui';
import { BookDetails } from './screens/BookDetails';
import { BookForm } from './screens/BookForm';
import { BooksScreen, type BrowseState } from './screens/BooksScreen';
import { ManageList } from './screens/ManageList';
import { Settings } from './screens/Settings';
import { Stats } from './screens/Stats';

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
        return <BookForm key="new" />;
      case 'edit':
        return <BookForm key={`edit-${route.id}`} id={route.id} />;
      case 'stats':
        return <Stats />;
      case 'settings':
        return <Settings />;
      case 'list':
        return <ManageList key={route.kind} kind={route.kind} />;
    }
  })();
  const tab = route.name === 'settings' || route.name === 'list' ? 'settings' : route.name === 'stats' ? 'stats' : 'books';

  return (
    <>
      <main className="screen">{screen}</main>
      <nav className="tabbar" aria-label="التنقل">
        <a href="#/" className={tab === 'books' ? 'active' : ''} aria-current={tab === 'books' ? 'page' : undefined}>
          <Icon name="book" />
          الكتب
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
