import { useEffect, type JSX } from 'react';
import { useProject } from '../state/project';
import { useUi, type RightTab, type Sheet } from '../state/ui';
import { useDerived } from '../state/derived';
import { Icon, type IconName } from './controls/Icon';
import { ExportDialog } from './dialogs/Export';
import { Help } from './dialogs/Help';
import { NewProject, SaveAs } from './dialogs/NewProject';
import { PricesDialog } from './dialogs/Prices';
import { Projects } from './dialogs/Projects';
import { SettingsDialog } from './dialogs/Settings';
import { SpecificationDialog } from './dialogs/Specification';
import { useDark, useMedia } from './hooks';
import { Checks } from './panels/Checks';
import { Design } from './panels/Design';
import { Inspector } from './panels/Inspector';
import { Levels } from './panels/Levels';
import { Library } from './panels/Library';
import { onKeyDown } from './shortcuts';
import { StatusBar } from './StatusBar';
import { Toasts } from './Toasts';
import { Toolbar } from './Toolbar';
import { CrashBanner } from './CrashBanner';
import { UpdateBanner } from './UpdateBanner';
import { ViewportHost } from './ViewportHost';

const TABS: { id: RightTab; label: string; icon: IconName }[] = [
  { id: 'inspector', label: 'Egenskaper', icon: 'sliders' },
  { id: 'levels', label: 'Nivåer', icon: 'layers' },
  { id: 'checks', label: 'Kontroll', icon: 'gauge' },
  { id: 'design', label: 'Utseende', icon: 'palette' },
];

function Panel({ id }: { id: NonNullable<Sheet> }): JSX.Element {
  switch (id) {
    case 'library':
      return <Library />;
    case 'inspector':
      return <Inspector />;
    case 'levels':
      return <Levels />;
    case 'checks':
      return <Checks />;
    case 'design':
      return <Design />;
  }
}

function useProblemCount(): number {
  return useDerived((s) => s.analysis.issues.filter((i) => i.severity !== 'info').length);
}

function Desktop(): JSX.Element {
  const tab = useUi((s) => s.tab);
  const problems = useProblemCount();
  const { set } = useUi.getState();
  return (
    <div className="workspace">
      <aside className="panel left" aria-label="Komponentbibliotek"><Library /></aside>
      <main className="centre">
        <ViewportHost />
        <StatusBar />
      </main>
      <aside className="panel right" aria-label="Egenskaper och kontroll">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => set({ tab: t.id })}>
              {t.label}
              {t.id === 'checks' && problems > 0 && <span className="badge">{problems}</span>}
            </button>
          ))}
        </div>
        <Panel id={tab} />
      </aside>
    </div>
  );
}

function Mobile(): JSX.Element {
  const sheet = useUi((s) => s.sheet);
  const selected = useProject((s) => s.selection.length);
  const problems = useProblemCount();
  const { set } = useUi.getState();
  const items: { id: NonNullable<Sheet>; label: string; icon: IconName; badge?: number }[] = [
    { id: 'library', label: 'Lägg till', icon: 'plus' },
    { id: 'inspector', label: selected > 0 ? 'Markerat' : 'Projekt', icon: 'sliders', badge: selected || undefined },
    { id: 'levels', label: 'Nivåer', icon: 'layers' },
    { id: 'checks', label: 'Kontroll', icon: 'gauge', badge: problems || undefined },
    { id: 'design', label: 'Utseende', icon: 'palette' },
  ];
  return (
    <div className="workspace mobile">
      <main className="centre">
        <ViewportHost />
        {!sheet && <StatusBar />}
      </main>
      {sheet && (
        <section className="sheet" aria-label={items.find((i) => i.id === sheet)?.label}>
          <button type="button" className="sheet-close" aria-label="Stäng panelen" onClick={() => set({ sheet: null })}><Icon name="chevron" size={18} /></button>
          <Panel id={sheet} />
        </section>
      )}
      <nav className="dock" aria-label="Paneler">
        {items.map((i) => (
          <button key={i.id} type="button" aria-pressed={sheet === i.id} onClick={() => set({ sheet: sheet === i.id ? null : i.id })}>
            <span className="dock-icon"><Icon name={i.icon} />{i.badge ? <span className={i.id === 'checks' ? 'badge' : 'badge quiet'}>{i.badge}</span> : null}</span>
            {i.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

function Dialogs(): JSX.Element | null {
  switch (useUi((s) => s.dialog)) {
    case 'projects':
      return <Projects />;
    case 'new':
      return <NewProject />;
    case 'save-as':
      return <SaveAs />;
    case 'export':
      return <ExportDialog />;
    case 'specification':
      return <SpecificationDialog />;
    case 'settings':
      return <SettingsDialog />;
    case 'prices':
      return <PricesDialog />;
    case 'help':
      return <Help />;
    default:
      return null;
  }
}

export function App(): JSX.Element {
  const small = useMedia('(max-width: 900px)');
  const dark = useDark();
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#17211e' : '#f7f9f8');
  }, [dark]);
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    <div className="app">
      <CrashBanner />
      <UpdateBanner />
      <Toolbar />
      {small ? <Mobile /> : <Desktop />}
      <Dialogs />
      <Toasts />
    </div>
  );
}
