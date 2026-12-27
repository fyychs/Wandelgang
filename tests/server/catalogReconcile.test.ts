/** Reconciling the stored libraries with the catalog keeps each English note with its own German one. */
import { describe, expect, it } from 'vitest';
import { createCatalogStore } from '../../packages/server/src/catalog/catalogLoader.ts';
import { getAllLibraries, saveLibraries } from '../../packages/server/src/db/cacheRepo.ts';
import { openDatabase, reconcileLibrariesWithCatalog } from '../../packages/server/src/db/database.ts';

const NOW = '2026-12-19T08:00:00.000Z';

describe('a catalog reload while a live note has no English yet', () => {
  it('gives it none of the English the catalog has for its own note', () => {
    const db = openDatabase(':memory:', { seedRoomfinderData: false });
    const central = createCatalogStore()
      .get()
      .libraries.find((library) => library.id === 'zentralbibliothek')!;
    const english = () => getAllLibraries(db).map((library) => [library.note, library.noteEn]);

    saveLibraries(db, [{ ...central, note: 'Wegen Umbau geschlossen', noteEn: null }], NOW);
    reconcileLibrariesWithCatalog(db, [central]);
    expect(english()).toEqual([['Wegen Umbau geschlossen', null]]);

    // The catalog's own note, stored without its English, still gets it
    saveLibraries(db, [{ ...central, noteEn: null }], NOW);
    reconcileLibrariesWithCatalog(db, [central]);
    expect(english()).toEqual([[central.note, central.noteEn]]);
    db.close();
  });
});
