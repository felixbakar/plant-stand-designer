import { useEffect, useState } from 'react';
import { useUi } from '../state/ui';

export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const update = (): void => setMatch(m.matches);
    update();
    m.addEventListener('change', update);
    return () => m.removeEventListener('change', update);
  }, [query]);
  return match;
}

export function useDark(): boolean {
  const system = useMedia('(prefers-color-scheme: dark)');
  const theme = useUi((s) => s.theme);
  return theme === 'dark' || (theme === 'auto' && system);
}
