# 0007 — Operator imprint from configuration

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

A public Wandelgang installation in Germany must name its provider: section 5 DDG asks for a name, an address where legal mail can be served, and a fast electronic contact; section 18(2) MStV names who is responsible for the content. The GDPR privacy policy must also say who the controller is. The repository is generic (S22): it must not carry an operator's name or address, and each installation has a different operator. Until now the privacy policy only said "the person or organisation who provided this installation", and there was no imprint at all.

## Decision

- The operator sets the imprint through five environment variables, read once at startup into the validated configuration (S40): `IMPRINT_NAME`, `IMPRINT_CARE_OF` (optional "c/o" line, for an address service), `IMPRINT_STREET`, `IMPRINT_CITY`, `IMPRINT_EMAIL`.
- **Production refuses to start without a complete imprint**, so an installation can never go public without one. A partial imprint is refused in every environment; development and tests may run without one.
- The server renders `/imprint.html` once at startup (`packages/server/src/legal/imprintPage.ts`): English and German on one page, every value HTML-escaped, `noindex` so the operator's address is reachable from the app but not pushed into search engines. It shares `legal.css` and the theme bootstrap with `privacy.html`.
- Settings → Data and about → Legal links the imprint; the privacy policy's controller section and footer point to it.
- The service worker leaves the legal pages to the network, so opening one in the installed app never replaces the cached app shell.
- Amended 2026-12-17: an optional contact form, run outside the app, as a second channel beside the email. Four more variables name its address and the privacy section that covers it per page language: `IMPRINT_CONTACT_URL_EN`, `IMPRINT_CONTACT_URL_DE`, `IMPRINT_CONTACT_PRIVACY_URL_EN`, `IMPRINT_CONTACT_PRIVACY_URL_DE` (https only; a missing language uses the other's). The imprint links the form under the email; the privacy policy's section 1 says where the form runs and links that section (`packages/server/src/legal/contactForm.ts`, filled in at the markers `<!-- wandelgang:contact-form:en|de -->` of `privacy.html`). A form without its privacy section, or the reverse, refuses to start (S52).
- Amended 2026-12-23: the operator's note on hosting. The privacy policy cannot know where an installation runs or which logs the machines in front of it keep, and the generic file must not name one operator's provider (S22). Two more variables hold that note as plain text per page language, `PRIVACY_HOSTING_EN` and `PRIVACY_HOSTING_DE` (both or neither, at most 1500 characters each); the server escapes it and puts it at the end of section 4 (`packages/server/src/legal/hostingNote.ts`, markers `<!-- wandelgang:hosting:en|de -->`). Without a note the markers are removed and the generic text stands alone.

## Consequences

- The operator's personal data lives only in the deployment's environment, never in the repository or the image.
- `docker compose up` with an empty `.env` stops with a message naming the missing variables; `.env.example`, `compose.yml` and `docs/HOSTING.md` list them.
- Changing the imprint means changing the environment and restarting the container; no rebuild.
- A later switch to a shared imprint page elsewhere (for example the operator's own website) would be a new setting next to these, not a change to them.
