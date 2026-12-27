# الخزانة الجوهرية (Khizana)

A website for cataloguing a personal book library, in Arabic and right-to-left. It runs entirely in the browser with no server and no login. Books are stored in the browser's own database (IndexedDB) on each device.

## Using it

- **On a phone:** open the GitHub Pages link in Chrome (Android) or Safari (iPhone), then choose *Add to Home screen* ("إضافة إلى الشاشة الرئيسية"). After the first visit it works without internet.
- **On this PC:** open the same link, or run `npm run build` and open `dist/index.html`. Offline mode and installing don't work from a local file.
- **While developing:** run `npm run dev`, then open http://localhost:5173.

The library opens in one window at a time; a second window waits until the first is closed. The library is stored in the browser on each device only, and clearing the browser's data deletes it. **Make regular backups** (المزيد → النسخ الاحتياطي والتصدير) and keep the ZIP somewhere safe, such as Google Drive.

## Features

| Feature | Status |
|---|---|
| Book list, search, filters (section, unit, shelf, status), sorting (newest, title, author) | Done |
| Search ignores diacritics and treats أ/إ/آ/ا, ة/ه and ى/ي as the same letter, and ١٢٣ as 123. It covers title, author, المحقق and publisher. | Done |
| Add, edit and delete books. Required fields, duplicate warning, and a prompt before leaving with unsaved changes | Done |
| One cover image per book from the camera or gallery. It's resized to at most 1200×1600, with a small thumbnail for the list. | Done |
| Sections: add, rename, and delete only when no book uses them. Near-duplicate names are blocked. | Done |
| Units (وحدات), each with its own shelves (أرفف): a map with book counts, the books on each shelf, add, rename, and delete when empty | Done |
| Page count, and four statuses: غير مقروء, قيد القراءة, تم تصفحه, مقروء | Done |
| Home page: today's Hijri date (Umm al-Qura), swipe through the books being read, books finished this Hijri month and year, a yearly goal, counts, quick actions, latest notes, and a reminder when the last backup is more than 30 days old | Done |
| Reading sessions: a timer that survives closing the app, sessions entered by hand, progress per book (per volume for multi-volume books), history and 7-day totals | Done |
| Finish date per book, set when it becomes مقروء and editable in the book form. Statistics count finished books by Hijri month and year, and for the current Gregorian month and year. Read books without a date aren't counted. | Done |
| Reading lists (قوائم القراءة): six subject lists to start with; add, rename, delete, reorder. A list can hold books you don't own yet, and adding one to the library links it in every list. | Done |
| Notes (الفوائد) and poetry and prose selections (المختارات): text or a cropped photo, topic, volume and page, comment, search and topic filter. Deleting a book keeps its notes with the book's title and author. | Done |
| Share a note as an image, with an option to include your comment | Done, not yet tried on a phone |
| Light, dark and automatic themes. Amiri and Cairo fonts are bundled, so they work offline. | Done |
| Statistics: totals (books, volumes, covers), by status, by section, by unit | Done |
| Excel export (.xlsx, right-to-left, frozen header, filters): one sheet for books, one for notes and selections | Done |
| Backup: a ZIP with `data.json`, sessions, notes, reading lists and the goal included, and all images | Done |
| Restore **merges** into the current library: books with the same title and author are skipped, lists are matched by name, and sessions and notes already present are skipped. Running it again after an interruption is safe. | Done |
| Install on a phone and work offline (PWA: `public/manifest.webmanifest`, `public/sw.js`) | Done, needs HTTPS hosting |
| Android app (Capacitor): a signed APK is built by GitHub Actions for each version tag | Done, not yet built or tried on a phone |

## Commands

The npm scripts call the tools through `node`, because this PC's group policy blocks `.cmd` and `.exe` tool launchers.

```
npm install
npm run dev       # development server, http://localhost:5173
npm test          # tests (Vitest)
npm run check     # type check (TypeScript 5)
npm run build     # type check, then build dist/index.html
npm run android:sync   # copy dist/ into the Android project (after npm run build)
```

## Android app

The Android app (`com.jawhariya.khizana`) is the same website wrapped with Capacitor (`capacitor.config.ts`, the `android/` folder). This PC can't build it because group policy blocks Gradle (`gradlew.bat`). GitHub builds it instead: pushing a tag such as `v1.0.0` runs `.github/workflows/android.yml`, which builds a signed APK and attaches it to a new release on the repository's Releases page. Open that page on the phone, download the APK and install it. Android asks once to allow installing from that app.

The app keeps its own library, separate from the browser's. To move books across, make a backup in one and restore it in the other.

### One-time setup: the signing key

Android only installs an update if it's signed with the same key as the installed app. **If the key is lost, the app can't be updated, only uninstalled and installed again.** Keep the `.jks` file and its passwords somewhere safe outside the repository. `.gitignore` already excludes `*.jks`.

1. Create the key. It asks for a password and your name; the JDK in `C:\Program Files\Android\openjdk` has `keytool`:
   ```
   & "C:\Program Files\Android\openjdk\jdk-21.0.13.1\bin\keytool.exe" -genkeypair -v -keystore "$HOME\khizana.jks" -alias khizana -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Save it as four repository secrets (Settings → Secrets and variables → Actions), or with the GitHub CLI:
   ```
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\khizana.jks")) | gh secret set KHIZANA_KEYSTORE_BASE64
   gh secret set KHIZANA_KEYSTORE_PASSWORD
   gh secret set KHIZANA_KEY_ALIAS --body khizana
   gh secret set KHIZANA_KEY_PASSWORD
   ```
   `keytool` uses the store password for the key too unless you gave a different one, so both secrets usually hold the same password.

### Releasing a version

```
git tag v1.0.0
git push origin v1.0.0
```

The tag gives the version name (`1.0.0`). The version code is the workflow's run number, so it always goes up.

In the app, backups and Excel files open Android's share menu, where you can save them to Files or Google Drive. The phone's back button goes back one screen, and closes the app from the first screen.

## Code map

- `src/lib/arabic.ts`: `normalizeArabic()`. Every search and every stored search field goes through it.
- `src/lib/library.ts`: pure functions for search, filtering, sorting, the duplicate check and name checks.
- `src/lib/reading.ts`: pure functions for sessions: progress, the next page, validation.
- `src/lib/hijri.ts`: Hijri dates and the counts of finished books.
- `src/lib/lists.ts`: reading list entries: linking to library books, removing duplicates.
- `src/lib/notes.ts`: note types, validation and search.
- `src/lib/store.ts`: `Library`, the IndexedDB storage (database `khizana`; the version is `DB_VERSION` in `upgrade.ts`) plus an in-memory copy that the screens read.
- `src/lib/upgrade.ts`: converts data saved by older versions. The database upgrade and the restore of old backups both use it.
- `src/lib/*.test.ts`: tests, using `fake-indexeddb`.
- `src/app/`: the hash router (`#/book/12`), React context, shared UI, image resizing and cropping, the image drawn for sharing, and the theme.
- `src/lib/backup.ts`: backup (writes a ZIP with no compression) and restore (merge, with every field validated).
- `src/lib/excel.ts`: builds the .xlsx file directly as XML in a ZIP.
- `src/screens/`: one file per screen or group of screens: home, books, reading, notes, shelves, sections, statistics, backup and settings.
- `public/sw.js`: the offline cache. It answers from the cache first and updates in the background, so a new version appears the launch after it was downloaded.
- `.github/workflows/deploy.yml`: tests, builds and publishes to GitHub Pages on every push to `main`.
- `.github/workflows/android.yml`: builds the signed APK and creates a GitHub release for each `v*` tag.
- `android/`: the Capacitor Android project. Its icons are made from `public/icons/`. The web files copied into it are not stored in git; `npm run android:sync` recreates them.

Conventions: all text the user sees is Arabic. Use logical CSS properties (`inset-inline`, `padding-inline`, and so on) so the right-to-left layout holds. Show errors to the user by throwing `UserFacingError` from code that runs through `guarded()`.

### Changing the stored data later
1. Increase `DB_VERSION` in `src/lib/upgrade.ts`.
2. Add an `if (oldVersion < N)` step in `upgradeDb`. Never change a step that has been published.
3. If backups change too, increase `version` in `src/lib/backup.ts` and keep accepting the older versions.
4. Add a test that starts from the old data.
