/**
 * The operator's contact form: a second way to reach them beside the imprint's email (section 5 DDG), run outside this
 * app. Its addresses come from configuration (S22, ADR 0007). The imprint links the form, and the privacy policy says
 * where it runs and links the privacy section that covers it, so the form never appears without its privacy text (S52).
 */
import { escapeHtml } from './htmlEscape.ts';

export type LegalLanguage = 'en' | 'de';

export interface ContactForm {
  /** The form's address for each page language. */
  url: Readonly<Record<LegalLanguage, string>>;
  /** The privacy policy section that covers the form, for each page language. */
  privacyUrl: Readonly<Record<LegalLanguage, string>>;
}

/** An address as people read and type it: host and path, without the scheme and without a trailing slash. */
export function displayAddress(url: string): string {
  const parsed = new URL(url);
  return `${parsed.host}${parsed.pathname}`.replace(/\/$/, '');
}

function link(url: string, text: string): string {
  return `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
}

/** The imprint's line under the email address, in the page's language. */
export function renderContactFormLine(form: ContactForm, language: LegalLanguage): string {
  const label = language === 'en' ? 'Contact form' : 'Kontaktformular';
  return `${label}: ${link(form.url[language], displayAddress(form.url[language]))}`;
}

/** The privacy policy's sentence on the form, in the page's language. */
export function renderPrivacyContactNote(form: ContactForm, language: LegalLanguage): string {
  const formHost = new URL(form.url[language]).host;
  const privacyHost = new URL(form.privacyUrl[language]).host;
  if (language === 'en') {
    return (
      `The imprint also links a contact form. It runs on ${escapeHtml(formHost)}, not in this app, and the ` +
      `${link(form.privacyUrl.en, `privacy policy of ${privacyHost}`)} applies to it.`
    );
  }
  return (
    `Das Impressum verlinkt außerdem ein Kontaktformular. Es läuft auf ${escapeHtml(formHost)}, nicht in dieser App, und dafür ` +
    `gilt die ${link(form.privacyUrl.de, `Datenschutzerklärung von ${privacyHost}`)}.`
  );
}

const PRIVACY_MARKER = /<!-- wandelgang:contact-form:(en|de) -->/g;

/**
 * Fills the privacy policy's contact form markers with the sentence in each language, or removes them when the
 * installation has no contact form.
 */
export function injectPrivacyContactNotes(template: string, form: ContactForm | null): string {
  return template.replace(PRIVACY_MARKER, (_marker, language: LegalLanguage) => (form ? renderPrivacyContactNote(form, language) : ''));
}
