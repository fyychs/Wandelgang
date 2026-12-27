/**
 * Renders the operator's imprint (Impressum, section 5 DDG and section 18(2) MStV) as a standalone bilingual page at
 * /imprint.html. The operator's name and address come from configuration (S22: no personal data in the repository,
 * ADR 0007); the page shares AMSY's legal page form (S47: /amsy.css, then /legal.css) and the theme bootstrap with privacy.html, so it
 * follows the app's green, Light, Dark and Pure black.
 */
import { renderContactFormLine, type ContactForm, type LegalLanguage } from './contactForm.ts';
import { escapeHtml } from './htmlEscape.ts';

/** The operator details an imprint must show: a name, an address where legal mail can be served, and an email. */
export interface ImprintDetails {
  name: string;
  /** Optional "c/o" line, for example an address service that accepts and forwards legal mail. */
  careOf: string | null;
  street: string;
  /** Postal code and city, for example "80539 München". */
  city: string;
  email: string;
  /** Optional contact form beside the email, run outside this app (S52: the privacy policy covers it). */
  contactForm: ContactForm | null;
}

function addressLines(details: ImprintDetails): string {
  const lines = [details.name, details.careOf, details.street, details.city].filter((line): line is string => Boolean(line));
  return lines.map(escapeHtml).join('<br />\n            ');
}

function operatorBlock(details: ImprintDetails, language: LegalLanguage): string {
  const email = escapeHtml(details.email);
  const emailLine = `${language === 'en' ? 'Email' : 'E-Mail'}: <a href="mailto:${email}">${email}</a>`;
  const contactLine = details.contactForm ? `<br />\n            ${renderContactFormLine(details.contactForm, language)}` : '';
  return `<p>
            ${addressLines(details)}
          </p>
          <p>
            ${emailLine}${contactLine}
          </p>`;
}

function englishArticle(details: ImprintDetails | null): string {
  if (!details) {
    return `<article id="en" lang="en">
        <h1>Imprint</h1>
        <p>This installation has no imprint configured. Its operator sets one with the <code>IMPRINT_*</code> settings.</p>
      </article>`;
  }
  return `<article id="en" lang="en">
        <h1>Imprint</h1>
        <p class="legal-meta">Version 1.1 · Effective 17 December 2026</p>
        <h2>1. Provider (section 5 DDG)</h2>
          ${operatorBlock(details, 'en')}
        <h2>2. Responsible for the content (section 18(2) MStV)</h2>
        <p>${escapeHtml(details.name)}, address as above.</p>
        <h2>3. About Wandelgang</h2>
        <p>
          Wandelgang is an independent student project. It is not an official LMU service and is not affiliated with or endorsed by LMU
          Munich. Menus, opening hours, programmes and news come from their publishers and link back to them.
        </p>
      </article>`;
}

function germanArticle(details: ImprintDetails | null): string {
  if (!details) {
    return `<article id="de" lang="de">
        <h1>Impressum</h1>
        <p>Für diese Installation ist kein Impressum eingerichtet. Der Betreiber legt es über die Einstellungen <code>IMPRINT_*</code> fest.</p>
      </article>`;
  }
  return `<article id="de" lang="de">
        <h1>Impressum</h1>
        <p class="legal-meta">Version 1.1 · Gültig ab 17. Dezember 2026</p>
        <h2>1. Anbieter (§ 5 DDG)</h2>
          ${operatorBlock(details, 'de')}
        <h2>2. Verantwortlich für den Inhalt (§ 18 Abs. 2 MStV)</h2>
        <p>${escapeHtml(details.name)}, Anschrift wie oben.</p>
        <h2>3. Über Wandelgang</h2>
        <p>
          Wandelgang ist ein unabhängiges studentisches Projekt. Es ist kein offizieller Dienst der LMU und weder mit der LMU München
          verbunden noch von ihr empfohlen. Speisepläne, Öffnungszeiten, Programme und Nachrichten stammen von ihren Herausgebern und
          verlinken auf sie.
        </p>
      </article>`;
}

/**
 * Builds the full imprint document; without details it says that the operator has not configured one yet. The server
 * replaces the marked title with the page's link preview (S50, renderLegalHeadMeta in seo/meta.ts).
 */
export function renderImprintPage(details: ImprintDetails | null): string {
  return `<!doctype html>
<html lang="en" data-app="lmu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="no-referrer" />
    <meta name="robots" content="noindex" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <!-- wandelgang:meta:start -->
    <title>Imprint · Wandelgang</title>
    <!-- wandelgang:meta:end -->
    <script src="/theme-init.js"></script>
    <link rel="stylesheet" href="/amsy.css" />
    <link rel="stylesheet" href="/legal.css" />
  </head>
  <body>
    <main class="legal">
      <header class="legal-header">
        <img src="/icon.svg" alt="" width="40" height="40" />
        <a href="/">Wandelgang</a>
      </header>

      <nav class="legal-languages" aria-label="Language">
        <a href="#en" lang="en">English</a>
        <a href="#de" lang="de">Deutsch</a>
      </nav>

      ${englishArticle(details)}

      ${germanArticle(details)}

      <footer class="legal-footer"><a href="/privacy.html">Privacy policy · Datenschutzerklärung</a> · <a href="/">Back to the app · Zur App</a></footer>
    </main>
  </body>
</html>
`;
}
