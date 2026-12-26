import type { JSX } from 'react';
import { Dialog } from '../controls/Dialog';
import { Section } from '../controls/fields';

const KEYS: [string, string][] = [
  ['G, R, S', 'Flytta, vrid, ändra storlek'],
  ['M', 'Måttläge'],
  ['F', 'Visa det markerade'],
  ['1, 3, 7, 0', 'Framifrån, från höger, ovanifrån, snett'],
  ['Piltangenter', 'Flytta ett rutsteg. Page Up och Page Down i höjd'],
  ['Alt under drag', 'Släpp snappningen'],
  ['Skift + klick', 'Markera flera'],
  ['Ctrl D', 'Duplicera'],
  ['Delete', 'Ta bort'],
  ['Ctrl Z, Ctrl Y', 'Ångra, gör om'],
  ['Ctrl S', 'Spara'],
];

export function Help(): JSX.Element {
  return (
    <Dialog title="Så fungerar det">
      <Section title="I 3D-vyn">
        <ul className="tips">
          <li>Dra med ett finger eller vänster musknapp för att snurra. Nyp eller rulla för att zooma. Två fingrar eller höger musknapp flyttar vyn.</li>
          <li>Tryck på en del för att markera den. Dra i den för att flytta den längs golvet, eller i pilarna för en riktning i taget.</li>
          <li>Tryck på ett blått mått för att skriva in ett nytt.</li>
          <li>Markera en stolpe för att se om den står i linje med de andra. Grön linje är rätt. Står det hur många mm den är snett rättar ett tryck på texten till det.</li>
          <li>Med länkningen på följer stolparna med när du höjer eller sänker en platta.</li>
        </ul>
      </Section>
      <Section title="Fogar">
        <ul className="tips">
          <li>När två delar möts skapar appen fogen: tappar, hål, skruvar och spel. Flyttar du isär dem försvinner hålen igen.</li>
          <li>Välj fogtyp för hela projektet när inget är markerat, eller för en enda fog i delens egenskaper.</li>
          <li>Modellen du ser är samma geometri som i STL-filerna. Dra isär den med Sprängskiss för att se fogarna.</li>
        </ul>
      </Section>
      <Section title="Tangenter">
        <dl className="facts keys">{KEYS.map(([k, t]) => <div key={k}><dt>{k}</dt><dd>{t}</dd></div>)}</dl>
      </Section>
    </Dialog>
  );
}
