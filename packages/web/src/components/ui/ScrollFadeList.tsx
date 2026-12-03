/**
 * Scrollable list container with automatic 16px top/bottom edge fades when content overflows (S26).
 */
import type { HTMLAttributes, ReactNode } from 'react';
import { SCROLL_FADE, useScrollFade } from '../../lib/useScrollFade.ts';

export function ScrollFadeList({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  const fade = useScrollFade<HTMLDivElement>('y');
  return (
    <div {...rest} {...fade.props} ref={fade.ref} className={`${SCROLL_FADE} ${className}`}>
      {children}
    </div>
  );
}
