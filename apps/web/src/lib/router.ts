import { useEffect, useState } from 'react';

/** Routeur par fragment (#/match/123?x=1) — fonctionne sur tout hébergement statique. */
export interface Route {
  parts: string[];
  query: URLSearchParams;
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const [path, q = ''] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(q) };
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export const href = (...parts: string[]) => `#/${parts.filter((p) => p !== '').map(encodeURIComponent).join('/')}`;

export function navigate(to: string): void {
  window.location.hash = to.startsWith('#') ? to : `#/${to.replace(/^\//, '')}`;
}
