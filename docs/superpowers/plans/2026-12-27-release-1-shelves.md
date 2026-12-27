# Release 1 (v1.1.0): shelves, pages, status

**Spec:** `docs/superpowers/specs/2026-12-27-reading-shelves-notes-design.md`. Carried out in the main session, on branch `shelves-reading-notes`.

**Decisions**
- `src/lib/upgrade.ts` holds the conversion. The database upgrade (1 → 2) and the restore of version 1 backups both use it, so they can't disagree.
- `Shelf = NamedItem & { bookcaseId }`. The `bookcases` store keeps its name; only its label becomes الوحدة.
- `normalizeArabic` also turns ١٢٣ into 123, so the upgrade recalculates every stored search field. Names that become equal get " (2)".
- A failed upgrade aborts the transaction, which leaves the old data as it was.
- Status `3` is قيد القراءة. Values 0 to 2 keep their meaning.
- Backup format version 2. Version 1 is still accepted.

**Tasks**
1. Upgrade: a version 1 database opens with every book in place; books without a وحدة; shelves without a وحدة; colliding names; a failure rolls back.
2. Store: add a وحدة with shelves, same shelf name in two وحدات, blocked deletes, a shelf outside its وحدة is dropped.
3. Backup, restore of both versions, Excel columns.
4. Screens: shelves, one shelf, وحدة form, book form, details, filters, statistics.
5. Colours and digits.
6. Browser check with a real version 1 database, light and dark.
