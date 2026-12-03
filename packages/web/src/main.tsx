/**
 * Browser entry point: applies stored theme attributes, activates stored Lingui locale,
 * registers the offline service worker in production, asks the browser to keep this
 * device's data persistent (S16), and mounts React 19.
 */
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { activateStoredLanguage, LanguageRoot } from './i18n/index.ts';
import { registerServiceWorker } from './lib/serviceWorker.ts';
import { requestPersistentStorage } from './lib/storagePersistence.ts';
import { applyThemeAttributes } from './lib/theme.ts';
import { usePreferencesStore } from './store/preferencesStore.ts';

async function bootstrap(): Promise<void> {
  const { theme, pureBlack } = usePreferencesStore.getState();
  applyThemeAttributes(theme, pureBlack);
  await activateStoredLanguage();
  registerServiceWorker();
  void requestPersistentStorage();

  const mountNode = document.getElementById('root');
  if (!mountNode) return;

  createRoot(mountNode).render(
    <StrictMode>
      <LanguageRoot>
        <App />
      </LanguageRoot>
    </StrictMode>
  );
}

void bootstrap();
