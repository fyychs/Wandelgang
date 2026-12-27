/**
 * Keeps a store persisted in localStorage in step with the app's other open tabs. Each tab holds the whole store in
 * memory and writes all of it on every change, so without this a tab opened earlier (an installed app beside a browser
 * tab, or the way back from a legal page) wrote its older copy over what another tab had saved, and a saved grade or
 * a reset was undone. The browser announces another tab's write with a `storage` event; the store then reads it back.
 */

interface PersistedStore {
  persist: {
    getOptions: () => { name?: string };
    rehydrate: () => Promise<void> | void;
  };
}

export function followOtherTabs(store: PersistedStore): void {
  if (typeof window === 'undefined') return;
  const name = store.persist.getOptions().name;
  window.addEventListener('storage', (event) => {
    if (event.storageArea !== window.localStorage) return;
    // A null key means the other tab cleared the storage as a whole
    if (event.key !== null && event.key !== name) return;
    void store.persist.rehydrate();
  });
}
