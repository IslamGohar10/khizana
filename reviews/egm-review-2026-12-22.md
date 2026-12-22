# Goldfish Review Report: Khizana (الخزانة الجوهرية)

**Target:** `D:\Repos\Kihzana` at commit `ee62c8e` (main). Scope: src/, public/, index.html, configs, android/app, .github/workflows, README.md.
**Date:** 2026-12-22. **Mode:** REVIEW. Nothing was built, run, or tested on a device.

## Executive summary

- 1 Blocker: restoring a backup silently drops books the user saved on purpose with the same title and author, even when restoring into an empty library (backup.ts:212).
- 7 Major: whole-ZIP base64 export on Android (likely out of memory); the camera button falls back to the gallery on Android 11+ (no `<queries>`); tabs do not sync with each other; the schema upgrade will fail on the next version; non-atomic image and book writes; the service worker can cache a non-HTML response as index.html; restore has no size limits.
- The README matches the code closely. The hand-written router, XLSX writer and ZIP reader are justified. There is no XSS or formula-injection path.
- Fix first: B1, M1, M2. Each is small (one line to about 10 lines).

## Reviewer status

| Reviewer | Lens | Status |
| --- | --- | --- |
| `egm-codebase-details` | correctness, data integrity | completed |
| `egm-implementation-readiness` | Android/Capacitor, PWA, file://, CI | completed |
| `egm-design` | architecture, security | completed |
| `egm-zoom-out` | simplicity, README vs code | completed |

**Verification legend:**
- **V**: verified by reading the code. Findings marked **V\*** were re-checked by the synthesizer against the source.
- **P**: plausible but unverified. It depends on device behaviour or sizes that were not measured.

## Prioritized findings

### B1. Restore drops intentional same-title/same-author books: Blocker (V\*)

- **Reviewer lens:** design, zoom-out, codebase-details.
- **Where:** `src/lib/backup.ts:170-183`, `:212`; `src/screens/BookForm.tsx:112`.
- **Why it happens:** BookForm lets the user save a duplicate after a `confirm`, which is common for different editions or editors of a heritage title. Restore then calls `seen.add(key)` (line 212) for every book it adds, so the second copy inside the same backup is counted as a duplicate.
- **Failure scenario:** the user makes a backup, gets a new phone (or installs the Android app, as README:47 suggests) and restores. Every second edition is lost. The summary reports them as books "already existing".
- **Fix:** delete `seen.add(key)` so dedupe compares only against books that existed before the restore. A more precise alternative is multiset counting. Optionally add editor, publisher and edition to the key. Add a test that restores two same-key books into an empty library.

### M1. Android backup/export base64-encodes the whole ZIP in one bridge call: Major (V\* code path, P crash size)

- **Reviewer lens:** all four.
- **Where:** `src/app/files.ts:29-36`.
- **Why it happens:** `readAsDataURL(blob)` creates a string 1.33 times the ZIP size, which is then copied across the Capacitor bridge as JSON. This undoes the chunked backup writing in backup.ts:42-58.
- **Failure scenario:** with a few hundred to a thousand books with covers (100-250 MB ZIP), the WebView runs out of memory or hangs, and no backup is written. Backup is the only protection for the data.
- **Fix:** write the first `blob.slice()` chunk with `Filesystem.writeFile`. Write the rest with `Filesystem.appendFile` in chunks of 1-3 MB, each a multiple of 3 bytes. Delete the cache file after sharing.

### M2. Camera button opens the gallery picker on Android 11+: Major (V\*, not run on device)

- **Reviewer lens:** implementation-readiness.
- **Where:** `android/app/src/main/AndroidManifest.xml` has no `<queries>`. Related: `src/screens/BookForm.tsx:173` and `node_modules/@capacitor/android/.../BridgeWebChromeClient.java:328,336`.
- **Why it happens:** with targetSdk 37, package visibility makes `ACTION_IMAGE_CAPTURE.resolveActivity()` return null. Capacitor then logs "Falling back to default file picker".
- **Failure scenario:** the user taps "الكاميرا" and the same picker as "المعرض" opens.
- **Fix:** add `<queries><intent><action android:name="android.media.action.IMAGE_CAPTURE"/></intent></queries>` inside `<manifest>`. Do **not** add the CAMERA permission. Capacitor skips direct capture when CAMERA is declared but not granted.

### M3. No cross-tab sync: stale state used for checks, writes and backups: Major (V)

- **Reviewer lens:** codebase-details, design.
- **Where:** `src/lib/store.ts:49-55` (state is loaded once), `:91-98`, `:106-139`; `src/lib/backup.ts:25` (the backup is built from in-memory state).
- **Failure scenarios:**
  - A backup made in an older tab leaves out books added in another tab.
  - An edit in tab B brings back a book that tab A deleted.
  - Tab B deletes a section that tab A just assigned, leaving books with a dangling `sectionId`. Restore later counts those books as invalid.
  - A duplicate name causes a raw `ConstraintError` toast.
- **Fix:** after each write, `postMessage` on `BroadcastChannel('khizana')` and reload state on receipt. Alternatively, make the app single-instance with `navigator.locks`. At a minimum, `createBackup` should read from the database.
- **Note:** this applies to the web/PWA build only. The Android app runs in a single WebView.

### M4. Schema upgrade is not version-aware; `blocking` leaves a dead connection: Major, latent (V\*)

- **Reviewer lens:** all four.
- **Where:** `src/lib/store.ts:37-43`, `:45-47`; README:95-96.
- **Failure scenario:**
  - The next version bump re-runs `createObjectStore`, which throws `ConstraintError`. Every existing user then sees the fatal "تعذّر فتح قاعدة البيانات" screen (main.tsx:40).
  - Old tabs that `blocking` closed keep running. Every write then fails with a raw English `InvalidStateError`.
- **Fix:**
  - Use `upgrade(db, oldVersion) { if (oldVersion < 1) { ... } }` now.
  - In `blocking` and `terminated`, close the connection and `location.reload()`, or show "please reload".
  - Consider storing a normalization version so the `*Norm` fields can be recomputed if `normalizeArabic` changes. `nameNorm` is a unique index.

### M5. Image and book writes are not atomic: orphans and memory out of sync with the database: Major (V\*)

- **Reviewer lens:** codebase-details, design.
- **Where:** `src/lib/store.ts:112-138` (and `deleteBook`).
- **Why it happens:** the full image, thumbnail, book and old-image delete each run in a separate transaction. The thumbnail put (line 115) is outside the try/rollback.
- **Failure scenarios:**
  - `QuotaExceeded` on the thumbnail leaves an orphaned full image.
  - If `deleteImage(old.imageId)` (line 136) throws, the book is saved but `this.set` never runs. The UI shows stale data and an "unexpected error" toast.
  - A tab closed mid-save leaves orphans. Nothing sweeps them up (`imageKeys()` is used only in tests).
- **Fix:** use one `db.transaction(['books','images'],'readwrite')` per save and delete, then call `set` after `tx.done`. This also removes the manual rollback branch.

### M6. Service worker can store a non-HTML response as index.html: Major (V\*, uncommon trigger)

- **Reviewer lens:** design, codebase-details.
- **Where:** `public/sw.js:33`, `:38-41`.
- **Why it happens:** every navigation is cached under `./index.html`, whatever URL was fetched. In addition, `cache.put` is not awaited, so `waitUntil(fresh)` can finish before the write.
- **Failure scenario:** the user opens `./manifest.webmanifest` or an icon URL in a tab. The JSON or PNG replaces the cached app shell, so the next launch, including offline, shows that file instead of the app.
- **Fix:** for navigations, fetch `./index.html` rather than `request`, or only `put` when `content-type` is `text/html`. Use `await cache.put(...)` inside `.then`.

### M7. Restore has no size limits or per-entry error handling: Major (V)

- **Reviewer lens:** design, codebase-details.
- **Where:** `src/lib/backup.ts:104-112`, `:186-191`.
- **Problems:**
  - `inflateSync` has no output cap, so a small compressed `data.json` can crash the tab.
  - Image blobs from the backup are stored with no type or size check and skip `resizeImage`.
  - One corrupt image entry throws and aborts the rest of the restore with a raw error.
  - Missing full or thumbnail images are dropped silently.
  - (P) There is no ZIP64 support, which matters only above 65,535 entries or 4 GB.
- **Fix:**
  - Check the uncompressed size in the central directory (offset +24) against a cap.
  - Wrap each image read in try/catch and fall back to `{kind:'keep'}`.
  - Count skipped covers in `ImportSummary`.
- **Not an issue:** path traversal. Entry names are only used as map keys.

### Nits

| # | Where | Finding | V/P |
| --- | --- | --- | --- |
| N1 | `src/screens/BookForm.tsx:77`, `src/app/images.ts:7-15` | Each photo is decoded twice in parallel by `createImageBitmap`, about 380 MB peak for a 48 MP photo. Decode once and draw to two canvases; set `canvas.width=0` after use. Could be Major on low-memory phones. | V code / P memory |
| N2 | `src/app/images.ts:15` | A transparent PNG encoded as JPEG gets a black background. Fill white before `drawImage`. Pass `imageOrientation:'from-image'` explicitly. | V / P |
| N3 | `src/screens/Settings.tsx:122` | `accept=".zip,application/zip"` can grey out backups that providers label `application/x-zip-compressed` or `octet-stream`. Loosen it; the content is validated anyway. | P |
| N4 | `src/app/files.ts:7,38` | On Android the only save path is the share sheet, which may have no "save to Files" target. Also write a copy to `Directory.Documents`, or guide the user. | P |
| N5 | `src/screens/Settings.tsx:39-42`, `src/app/files.ts:15,40` | The last-backup date is recorded when the user cancels the share. Have `saveFile` return a boolean. | V |
| N6 | `src/screens/Settings.tsx:142`, `src/main.tsx:19`, `Settings.tsx:67,145` | The Android app tells users "this browser" and warns about browser data and `persist()`. The real risks are uninstall and Clear storage. Branch on `Capacitor.isNativePlatform()`. | V / P |
| N7 | `capacitor.config.ts` | `server.androidScheme` is implicit. If the default ever changes, the origin changes and all IndexedDB data is orphaned. Pin `'https'` with a comment. | V |
| N8 | `android/app/src/main/AndroidManifest.xml:5` | `allowBackup` will not cover libraries over 25 MB (the Auto Backup cap). Do not promise it. `INTERNET` permission is not needed. | P |
| N9 | `src/main.tsx:28`, `src/App.tsx:40-50` | The Android back button steps through every tab visited before exiting. Use `location.replace` for tab switches. | V |
| N10 | `src/app/images.ts:7-9` | HEIC gallery photos fail in the WebView with "تعذّر قراءة الصورة". | P |
| N11 | `src/app/files.ts:36`; Capacitor camera temp files | Cache copies of backups and `JPEG_*.jpg` captures are never deleted. | V |
| N12 | `src/lib/store.ts:138` via the `backup.ts:195` loop | Restore does O(n^2) array copies and one React render per book. Add a batched `saveBooks` (one transaction, one `set`). | V |
| N13 | `src/lib/backup.ts:194`, `:205-206` | `createdAt` is not range-checked (Invalid Date reaches Excel as NaN). Unmatched bookcase and shelf IDs are dropped silently. | V |
| N14 | `src/app/ui.tsx:68,116` | Raw English errors (`${e}`) reach the user; `Cover`'s `getImage` has no `.catch`. Map `QuotaExceededError` and `InvalidStateError` to Arabic messages. | V |
| N15 | `src/lib/arabic.ts:3-15` | Zero-width and bidi marks (U+200B-200F, U+061C) are not stripped; Arabic-Indic and Latin digits are not unified. Write the diacritics class as `\u` escapes. | P |
| N16 | `src/lib/excel.ts:23` | Cells over 32,767 characters (long descriptions) make Excel repair the file. Truncate. | P |
| N17 | `.github/workflows/android.yml:8-9,37-51` | `contents: write` covers `npm ci` and the tests; `VERSION_CODE=$GITHUB_RUN_NUMBER` resets if the workflow is recreated; `gh release create` fails on re-run; the keystore `rm` is skipped on failure (use `trap`); actions are not SHA-pinned; only one secret is pre-checked. | V |
| N18 | `vite.config.ts:5-8` | The single-file plugin is forced on all three targets; fonts are base64-inlined into the Pages and APK builds. The comment about uploading "one file" to Pages is wrong (deploy.yml uploads all of dist/). Consider a separate `build:file` mode. | V |
| N19 | `index.html:8-10` (file:// build) | The manifest and icons are not inlined, which causes a console error under file://. In Firefox, IndexedDB under file:// is per-file. | P |
| N20 | README:55, :82-83 | Machine-specific JDK path for keytool. The code map omits `backup.test.ts` and `src/app/files.ts`. | V |
| N21 | `excel.ts:26-29` / `ui.tsx:177-180`; `library.ts:76`; `store.ts:163` | Duplicate `formatDate`; unreachable `'بلا قسم'` branch; test-only `imageKeys()`. | V |
| N22 | index.html | No CSP. Low value with single-file inlining. Optional: `object-src 'none'; base-uri 'none'`. | V |

## Checked and fine

- No `dangerouslySetInnerHTML`, `innerHTML` or `eval`. Covers render only through `blob:` `<img>`.
- The XLSX writer uses `inlineStr` cells, so there is no formula injection. Escaping, RTL, frozen header and autofilter are correct.
- The service worker is skipped under file://, in dev and in native. `base: './'` works on the Pages subpath.
- The signing secrets match README, android.yml and build.gradle. The keystore is written to `RUNNER_TEMP`. deploy.yml is least-privilege.
- R8 is safe: Capacitor ships consumer keep rules. The FileProvider paths cover the cache and external-files directories. No CAMERA permission is needed.
- The README descriptions of features, backup format, merge behaviour and offline strategy match the code, apart from B1, M4 (README:95-96) and N20.

## Not covered

- Nothing was run (tests, build, device or emulator).
- BooksScreen, BookDetails, ManageList, Stats and styles.css were read only lightly.
- fflate's ZIP64 behaviour and the exact memory threshold for M1 and N1 are inferred.
