# الخزانة الجوهرية (Khizana)

A website for cataloguing a personal book library, in Arabic and right-to-left. It runs entirely in the browser with no server and no login. Books are stored in the browser's own database (IndexedDB) on each device.

## Using it

- **On a phone:** open the GitHub Pages link in Chrome (Android) or Safari (iPhone), then choose *Add to Home screen* ("إضافة إلى الشاشة الرئيسية"). After the first visit it works without internet.
- **On this PC:** open the same link, or run `npm run build` and open `dist/index.html`. Offline mode and installing don't work from a local file.
- **While developing:** run `npm run dev`, then open http://localhost:5173.

The library is stored in the browser on each device only, and clearing the browser's data deletes it. **Make regular backups** (Settings → إنشاء نسخة احتياطية) and keep the ZIP somewhere safe, such as Google Drive.

## Features

| Feature | Status |
|---|---|
| Book list, search, filters (section, bookcase, shelf, status), sorting (newest, title, author) | Done |
| Search ignores diacritics and treats أ/إ/آ/ا, ة/ه and ى/ي as the same letter. It covers title, author, المحقق and publisher. | Done |
| Add, edit and delete books. Required fields, duplicate warning, and a prompt before leaving with unsaved changes | Done |
| One cover image per book from the camera or gallery. It's resized to at most 1200×1600, with a small thumbnail for the list. | Done |
| Sections, bookcases and shelves: add, rename, and delete only when no book uses them. Near-duplicate names are blocked. | Done |
| Light, dark and automatic themes. Amiri and Cairo fonts are bundled, so they work offline. | Done |
| Statistics: totals (books, volumes, covers), by status, by section, by bookcase | Done |
| Excel export (.xlsx, right-to-left, frozen header, filters) | Done |
| Backup: a ZIP with `data.json` and all cover images | Done |
| Restore **merges** into the current library: books with the same title and author are skipped, and lists are matched by name. Running it again after an interruption is safe. | Done |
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
- `src/lib/store.ts`: `Library`, the IndexedDB storage (database `khizana`, version 1) plus an in-memory copy that the screens read.
- `src/lib/library.test.ts`: tests for the code above, using `fake-indexeddb`.
- `src/app/`: the hash router (`#/book/12`), React context, shared UI, image resizing and the theme.
- `src/lib/backup.ts`: backup (writes a ZIP with no compression) and restore (merge, with every field validated).
- `src/lib/excel.ts`: builds the .xlsx file directly as XML in a ZIP.
- `src/screens/`: the books list, details, form, statistics, list management and settings screens.
- `public/sw.js`: the offline cache. It answers from the cache first and updates in the background, so a new version appears the launch after it was downloaded.
- `.github/workflows/deploy.yml`: tests, builds and publishes to GitHub Pages on every push to `main`.
- `.github/workflows/android.yml`: builds the signed APK and creates a GitHub release for each `v*` tag.
- `android/`: the Capacitor Android project. Its icons are made from `public/icons/`. The web files copied into it are not stored in git; `npm run android:sync` recreates them.

Conventions: all text the user sees is Arabic. Use logical CSS properties (`inset-inline`, `padding-inline`, and so on) so the right-to-left layout holds. Show errors to the user by throwing `UserFacingError` from code that runs through `guarded()`.

### Changing the stored data later
1. Increase the version number in `Library.open` (`openDB(name, 1, …)`).
2. Add the upgrade steps in `upgrade(db, oldVersion)` for existing users.
3. Add a test.
