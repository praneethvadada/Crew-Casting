import { useEffect, useRef, useState } from 'react';

/**
 * Adds `.in` when `.reveal` elements scroll into view (once) — drives the
 * reveal animations. Also picks up elements rendered later (async data).
 */
export function useReveal<T extends HTMLElement>(threshold = 0.12) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }, { threshold, rootMargin: '0px 0px -4% 0px' });
    const scan = (el: Element) => {
      if (el.classList.contains('reveal') && !el.classList.contains('in')) io.observe(el);
      el.querySelectorAll('.reveal:not(.in)').forEach((n) => io.observe(n));
    };
    scan(root);
    const mo = new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach((n) => n instanceof Element && scan(n))));
    mo.observe(root, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); };
  }, [threshold]);
  return ref;
}

export function useDocumentTitle(title: string) {
  useEffect(() => { document.title = title ? `${title} · Canada Casting Studio` : 'Canada Casting Studio Inc.'; }, [title]);
}

export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => { const mq = window.matchMedia(q); const h = () => setM(mq.matches); mq.addEventListener('change', h); return () => mq.removeEventListener('change', h); }, [q]);
  return m;
}
