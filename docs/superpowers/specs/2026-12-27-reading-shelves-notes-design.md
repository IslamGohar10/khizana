# Khizana: shelves, reading, فوائد and مختارات

Status: waiting for approval. Date: 2026-12-27.

Points marked **(my call)** were not discussed with the user. Everything else was asked for or agreed.

## Goal

Turn the book catalogue into something used daily: find a book on the real shelf, record what was read, and keep and share what was learned from it. Everything stays on the device, with no server and no login.

**Not included:** barcode scanning (crossed out in the mockup), الإعارات, القادمة, الاقتباسات, الملخصات, and tracking a second reading of the same book.

**Must never happen:** losing or changing existing books during the update, or losing فوائد when a book is deleted or a backup is restored.

## Approaches considered

1. **Extend the current app in four releases (chosen).** Same database, screens and backup file, each upgraded one step at a time. Every release can be tried on the phone before the next.
2. **One large release.** Fewer data upgrades, but nothing to try until the end, and a fault is harder to trace.
3. **Separate databases for reading and فوائد.** Leaves the books data untouched, but links to books can break and backup becomes harder to keep consistent.

## Release 1: data upgrade, وحدات ورفوف, pages, status

**وحدات ورفوف**
- «المكتبات» is renamed «الوحدات». Each shelf belongs to one وحدة, so different وحدات can each have a «رف 1».
- مكتبتي > الأرفف shows a card for each وحدة with its shelves, as in the mockup, with the number of books on each. Tapping a shelf shows its books.
- Adding a وحدة asks for its name and number of shelves. The suggested name is the next number, with 7 shelves **(my call)**.
- وحدات and shelves can be added, renamed and deleted. Deleting is blocked while books are there, as today. Deleting an empty وحدة deletes its shelves after confirmation.
- Names sort by number, so رف 2 comes before رف 10. «رف ١» and «رف 1» count as the same name.
- In the book form, the shelf list shows only the chosen وحدة's shelves. Changing the وحدة clears the shelf.

**Converting existing data (my call)**
- Every existing وحدة gets a copy of all existing shelves, because today's shelves are shared by all of them. Each book stays in the same place. Unneeded shelves can be deleted.
- Books with a shelf but no وحدة go into a new one named «غير محددة», which gets the shelves those books use.
- If there are shelves but no وحدة and no books using them, one «وحدة ١» is created to hold them.
- The conversion happens in one step: it either finishes or leaves the data as it was.
- If the site is open in another tab, the app asks the user to close it instead of hanging.

**Book information**
- Optional «عدد الصفحات», covering all volumes together.
- Statuses in this order: غير مقروء, قيد القراءة, تم تصفحه, مقروء. Existing statuses keep their meaning.
- Number fields accept both 123 and ١٢٣. The app displays ١٢٣ throughout **(my call, following the mockups)**. Excel keeps real numbers.

## Release 2: قراءاتي

- Three views: الحالية, المكتملة, الجلسات.
- «ابدأ القراءة» picks a library book and starts a timer. A غير مقروء or تم تصفحه book becomes قيد القراءة. The timer keeps counting if the app is closed.
- «إنهاء» asks for من صفحة, إلى صفحة, minutes (filled from the timer, editable, optional) and the volume if the book has more than one. من صفحة starts after the last page read in that volume.
- A session can also be entered without the timer. Sessions can be edited and deleted.
- One timer runs at a time **(my call)**. Any number of books can be قيد القراءة.
- Checks: من and إلى are positive whole numbers, إلى is not before من, the volume exists, and a single-volume book's page does not exceed its page count.
- Progress is the number of different pages read ÷ total pages, so reading a page twice counts once. The card shows «١٢٥ / ٣٢٠» and the percentage. Without a page count it shows only pages read.
- When every page is read, the app offers to mark the book مقروء.

## Release 3: فوائدي

- One section with three views: الفوائد, المختارات الشعرية, المختارات النثرية. All have the same fields, one form and one search.

| Field | Rule |
|---|---|
| العنوان | Required |
| النص or صورة | At least one; both allowed |
| الموضوع | Optional, suggests subjects used before |
| الكتاب | Required for فوائد, optional for مختارات |
| المصدر، والشاعر أو الكاتب | Free text, when no book is chosen |
| المجلد، الصفحة | Optional |
| التعليق | Optional |

- Poetry is entered as verses, each with صدر and عجز, and shown in two columns. عجز may be empty.
- A photo can be cropped before saving. It is stored large enough to read the text.
- «إضافة فائدة» in a running session, and in the finish form, fills in the book, volume and page.
- A book's page lists its فوائد.
- Deleting a book deletes its sessions after a warning that gives their number. Its فوائد stay and keep the title and author.

**Sharing as an image**
- The image shows the title, the text, verses or photo, and the source: book, author, volume and page. It uses the app's colours and fonts and grows with the text.
- The comment is hidden unless a switch turns it on. A preview appears first.
- It opens the phone's share menu. On a computer it downloads.

## Release 4: home page and navigation

- Five tabs: الرئيسية, مكتبتي, قراءاتي, فوائدي, المزيد. Releases 2 and 3 add their own tab as they arrive.
- الرئيسية follows the mockup: the most recently read book with «استكمال القراءة»; counts for كتاب, قيد القراءة and مقروء; quick actions إضافة كتاب, إضافة فائدة and إحصاءاتي; then آخر الفوائد.
- مكتبتي holds الكتب, التصنيفات and الأرفف. المزيد holds الإحصاءات, الإعدادات and النسخ الاحتياطي.
- A reminder appears when the last backup, or the first book if there is none, is over 30 days old. Dismissing it hides it for 7 days **(my call)**.
- Cancelling the share menu must no longer count as a completed backup.

## Backup and Excel (updated in every release that adds data)

- Backups include وحدات with their shelves, sessions, فوائد, مختارات and photos.
- Old backup files still restore, using the conversion above. An older app refuses a newer file with the existing message.
- Restore still merges. When a book already exists, its missing sessions and فوائد are added to it. Restoring twice adds nothing twice.
- Excel gains الوحدة and عدد الصفحات columns, and a second sheet for الفوائد والمختارات.

## Testing

- Automatic tests: converting a database made by v1.0.1, restoring old and new backups, restoring twice, progress across volumes, session checks, deleting a book that has فوائد, and both digit forms.
- In the browser: each new screen, in light and dark themes.
- On a phone, by the user: camera, crop, sharing, and updating over the installed app with real books.

## Releasing

- Work happens on a branch, because pushing to `main` publishes the website immediately. Each release is merged and tagged (v1.1.0 to v1.4.0) only with the user's approval.
- The data upgrade can't be undone by installing the old version, so make a backup before updating to v1.1.0.
