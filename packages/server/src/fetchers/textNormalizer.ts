/**
 * Normalizes short texts from upstream pages (S39, at the edge): the Studierendenwerk menus carry stray line breaks,
 * runs of spaces, no-break and zero-width spaces, a space before a comma ("Gemüse , dazu", 12 dishes on 2026-12-01) or
 * none after it ("Basilikum ,Paprikasauce"). One clean form keeps titles, matching and the translation cache stable.
 */

const ODD_SPACE = /[    \t\r\n\f\v]/g;
const ZERO_WIDTH = /[​‌‍⁠﻿]/g;

/** Returns the text on one line with single spaces and conventional spacing around punctuation. */
export function normalizeUpstreamText(raw: string): string {
  return (
    raw
      .replace(ZERO_WIDTH, '')
      .replace(ODD_SPACE, ' ')
      .replace(/ {2,}/g, ' ')
      // No space before closing punctuation: "Gemüse , dazu" -> "Gemüse, dazu"
      .replace(/ +([,.;:!?)\]])/g, '$1')
      // No space after an opening bracket: "( 1 Stück)" -> "(1 Stück)"
      .replace(/([([]) +/g, '$1')
      // One space after a comma or semicolon before a letter; "0,80" keeps its decimal comma
      .replace(/([,;])(?=\p{L})/gu, '$1 ')
      // Repeated commas left by empty upstream fields
      .replace(/,(?: *,)+/g, ',')
      // Separators left at either end by empty upstream fields, all of them at once so a second pass changes nothing. The
      // lookbehind lets a run be tried only where it starts; without it a long run inside a text costs quadratic time.
      .replace(/^[\s,;]+|(?<![\s,;])[\s,;]+$/g, '')
  );
}
