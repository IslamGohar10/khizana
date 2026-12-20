import '@fontsource/cairo/arabic-400.css';
import '@fontsource/cairo/arabic-600.css';
import '@fontsource/cairo/arabic-700.css';
import '@fontsource/cairo/latin-400.css';
import '@fontsource/cairo/latin-700.css';
import '@fontsource/amiri/arabic-700.css';
import './styles.css';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LibraryContext } from './app/context';
import { applyTheme, loadTheme } from './app/theme';
import { Library } from './lib/store';

applyTheme(loadTheme());
// يطلب من المتصفح ألا يحذف البيانات تلقائياً عند امتلاء المساحة
navigator.storage?.persist?.();
// العمل دون إنترنت والتثبيت على الهاتف (لا يعمل من ملف محلي ولا في وضع التطوير)
// تطبيق أندرويد يحمل ملفاته معه فلا يحتاج إليه
const native = Capacitor.isNativePlatform();
if (import.meta.env.PROD && !native && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('service worker:', e));
}

// زر الرجوع في أندرويد يرجع صفحة، ويغلق التطبيق من الصفحة الأولى
if (native) NativeApp.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : NativeApp.exitApp()));

const root = createRoot(document.getElementById('root')!);
Library.open().then(
  (lib) =>
    root.render(
      <StrictMode>
        <LibraryContext.Provider value={lib}>
          <App />
        </LibraryContext.Provider>
      </StrictMode>,
    ),
  (e) => root.render(<p className="fatal">تعذّر فتح قاعدة البيانات في هذا المتصفح: {String(e)}</p>),
);
