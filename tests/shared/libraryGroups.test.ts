/** Library groups: learning centers (study_center) apart from the central and subject libraries. */
import { describe, expect, it } from 'vitest';
import { libraryGroupOf } from '@wandelgang/shared';

describe('libraryGroupOf', () => {
  it('puts learning centers in their own group and every library in the other', () => {
    expect(libraryGroupOf('study_center')).toBe('learning_centers');
    expect(libraryGroupOf('subject')).toBe('libraries');
    expect(libraryGroupOf('central')).toBe('libraries');
  });
});
