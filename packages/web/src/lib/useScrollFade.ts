/**
 * Tracks whether a scrollable container has overflowing content past its start or end edge, driving
 * the 16px `.scroll-fade` / `.scroll-fade-x` CSS masks cleanly (S26).
 */
import { useEffect, useRef, useState } from 'react';

export const SCROLL_FADE = 'scroll-fade';
export const SCROLL_FADE_X = 'scroll-fade-x';

export function useScrollFade<T extends HTMLElement>(axis: 'y' | 'x' = 'y') {
  const ref = useRef<T | null>(null);
  const [above, setAbove] = useState(false);
  const [below, setBelow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      if (axis === 'x') {
        setAbove(el.scrollLeft > 2);
        setBelow(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
      } else {
        setAbove(el.scrollTop > 2);
        setBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 2);
      }
    };

    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);

    return () => {
      el.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [axis]);

  return {
    ref,
    props: {
      'data-above': above ? 'true' : 'false',
      'data-below': below ? 'true' : 'false',
    },
  };
}
