/**
 * Scrollable list container with automatic 16px top/bottom edge fades when content overflows (S26).
 */
import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { SCROLL_FADE, useScrollFade } from '../../lib/useScrollFade.ts';

export function ScrollFadeList({
  className = '',
  children,
  ref,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { children: ReactNode; ref?: Ref<HTMLDivElement> }) {
  const fade = useScrollFade<HTMLDivElement>('y');
  // The fade watches the element, and a caller may need it too (the app's select places its list by it)
  const setRef = (el: HTMLDivElement | null) => {
    fade.ref.current = el;
    if (typeof ref === 'function') ref(el);
    else if (ref) ref.current = el;
  };
  return (
    <div {...rest} {...fade.props} ref={setRef} className={`${SCROLL_FADE} ${className}`}>
      {children}
    </div>
  );
}
