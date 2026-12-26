import { useState, type JSX } from 'react';
import { forgetCrashes, simpleGraphics, skipLastProject } from '../state/device';
import { updateNow } from './actions';
import { Icon } from './controls/Icon';
import { useUi } from '../state/ui';

/** Explains the simpler graphics after the browser had to close the page. */
export function CrashBanner(): JSX.Element | null {
  const [closed, setClosed] = useState(false);
  if (closed || !simpleGraphics()) return null;
  const skipped = skipLastProject();
  return (
    <div className="update" role="status">
      <span>{skipped ? 'Sidan har stängts flera gånger. Ditt projekt är kvar, men öppnas inte av sig själv.' : 'Sidan stängdes oväntat. 3D-vyn är enklare nu för att spara minne.'}</span>
      {skipped ? (
        <button type="button" className="update-now" onClick={() => { setClosed(true); useUi.getState().set({ dialog: 'projects' }); }}>Mina projekt</button>
      ) : (
        <button type="button" className="update-now" onClick={() => { forgetCrashes(); void updateNow(); }}>Full grafik</button>
      )}
      <button type="button" className="tool" aria-label="Stäng" onClick={() => setClosed(true)}><Icon name="close" /></button>
    </div>
  );
}
