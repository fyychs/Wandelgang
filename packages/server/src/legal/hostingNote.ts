/**
 * The operator's own words on where this installation runs, for section 4 of the privacy policy: the policy is the same
 * file for every installation and cannot know the hosting provider, the place, or the logs kept in front of the app. The
 * operator names them in configuration (S40, S22), the way the contact form's sentence is filled in (S52). The note is
 * plain text in both page languages and is escaped; without one, its places are removed and the generic text stands.
 */
import type { LegalLanguage } from './contactForm.ts';
import { escapeHtml } from './htmlEscape.ts';

export type HostingNote = Readonly<Record<LegalLanguage, string>>;

/** Long enough for a paragraph, short enough that a whole file pasted by mistake does not end up on the page. */
export const HOSTING_NOTE_MAX_LENGTH = 1500;

const HOSTING_MARKER = /<!-- wandelgang:hosting:(en|de) -->/g;

/** Fills the privacy policy's hosting places with the operator's note in each language, or removes them. */
export function injectPrivacyHostingNotes(template: string, note: HostingNote | null): string {
  return template.replace(HOSTING_MARKER, (_marker, language: LegalLanguage) => (note ? `<p>${escapeHtml(note[language])}</p>` : ''));
}
