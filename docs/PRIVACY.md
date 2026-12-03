# Privacy

The published, user-facing privacy policy is `packages/web/public/privacy.html`, served at `/privacy.html` and linked from **Settings → Data and about → Legal**. It is written in English and German on the same page.

## Data-flow summary (technical)

- **Device only:** theme, language, favorites, Mensa filters, faculty, personal schedule, grades/ECTS, offline API cache, welcome-card and storage-notice dismissals. Stored in `localStorage`; cleared via **Settings → Data and about → Reset**.
- **Server cache only:** public Mensa menus, UB opening hours, campus cinema, ZHS sports, LMU Newsroom, Roomfinder index, sync status, and the public-text translation cache. No accounts, profiles, cookies, or personal database.
- **Technical request data:** the app server keeps no access log; the hosting provider or reverse proxy may keep technical logs (IP, time, path, user agent), controlled by the operator.
- **Third parties contacted by the browser:** basemap.de / BKG map tiles (campus map), LMU/UniFilm images, and the websites behind official links. **Third party contacted by the server (optional):** the configured OpenAI-compatible translation endpoint (default GWDG SAIA), which receives only public German campus text.
- **Cookies/analytics:** Wandelgang sets no cookies and has no analytics. Local storage holds only what the person uses (strictly necessary under section 25(2) TDDDG, so no consent banner). The basemap.de tile server sets its own technical security cookie (`TS01…`, an F5 load balancer cookie) when the map is opened; the policy names it.

## Keeping it accurate

Update both language sections in `privacy.html` when data flows change (for example a different map tile provider, analytics, or translation endpoint), bump its version/date, and note material changes in `docs/CHANGELOG.md`. The policy names no operator itself: its controller section points to `/imprint.html`, which the server renders from the operator's `IMPRINT_*` settings (ADR 0007) and which production cannot run without. Keep this summary in step with the page.
