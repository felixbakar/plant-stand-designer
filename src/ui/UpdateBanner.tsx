import { useState, type JSX } from 'react';
import { useUi } from '../state/ui';
import { updateNow } from './actions';
import { Icon } from './controls/Icon';

/** Offers the new version without interrupting the work in progress. */
export function UpdateBanner(): JSX.Element | null {
  const ready = useUi((s) => s.updateReady);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ready || later) return null;
  return (
    <div className="update" role="status">
      <span>Det finns en ny version av appen.</span>
      <button type="button" className="update-now" disabled={busy} onClick={() => { setBusy(true); void updateNow(); }}>{busy ? 'Uppdaterar…' : 'Uppdatera'}</button>
      <button type="button" className="tool" aria-label="Inte nu" onClick={() => setLater(true)}><Icon name="close" /></button>
    </div>
  );
}
