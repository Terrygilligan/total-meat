import { useTranslation } from 'react-i18next';
// British pork cuts diagram — public domain (Wikimedia Commons, by GameKeeper).
import raw from '../assets/pork-cuts.svg?raw';

const LABEL_KEYS: Record<string, string> = {
  Head: 'cuts.head',
  Blade: 'cuts.blade',
  Hand: 'cuts.hand',
  Spare: 'cuts.spare_rib',
  Loin: 'cuts.loin',
  Belly: 'cuts.belly',
  'Leg/': 'cuts.ham',
  Hock: 'cuts.hock',
  Trotters: 'cuts.trotters',
};

export default function PorkCutsDiagram() {
  const { t } = useTranslation();
  const svg = raw
    // swap embedded labels for localized text (Spare/rib/roast collapse to one label)
    .replace(/>(Head|Blade|Hand|Spare|Loin|Belly|Leg\/|Ham|Hock|Trotters|rib|roast)</g, (_m, label: string) =>
      `>${LABEL_KEYS[label] ? t(LABEL_KEYS[label]) : ''}<`)
    // theme restyle: loud original region colors -> soft warm tint, labels -> ink
    .replace(/fill:(red|aqua|fuchsia|green|lime|olive|navy|yellow|#ff7f2a)/g, 'fill:#f5e6da')
    .replaceAll('fill:black', 'fill:var(--ink, #3d2f2a)')
    // swap fixed px size for a viewBox (content is ~448x243 after layer translate)
    .replace('width="447.61667"', 'viewBox="-6 -6 460 255" preserveAspectRatio="xMidYMid meet" width="100%"')
    .replace('height="231.78841"', 'height="auto"')
    .replace('<svg', '<svg role="img"');
  return (
    <div
      className="cuts-diagram"
      aria-label={t('cuts.aria')}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
