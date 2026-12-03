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

## Consequences

- The operator's personal data lives only in the deployment's environment, never in the repository or the image.
- `docker compose up` with an empty `.env` stops with a message naming the missing variables; `.env.example`, `compose.yml` and `docs/HOSTING.md` list them.
- Changing the imprint means changing the environment and restarting the container; no rebuild.
- A later switch to a shared imprint page elsewhere (for example the operator's own website) would be a new setting next to these, not a change to them.
