import type { JSX } from 'react';
import { useUi } from '../state/ui';

export function Toasts(): JSX.Element {
  const toasts = useUi((s) => s.toasts);
  const { dismiss } = useUi.getState();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          <span>{t.text}</span>
          {t.action && (
            <button type="button" onClick={() => { t.action?.run(); dismiss(t.id); }}>{t.action.label}</button>
          )}
        </div>
      ))}
    </div>
  );
}
