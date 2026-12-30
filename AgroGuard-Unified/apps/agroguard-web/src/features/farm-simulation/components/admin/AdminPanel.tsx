import { useState, type ComponentType } from 'react';
import { useLang } from '../../lib/i18n.ts';
import { FarmReportView } from './FarmReportView.tsx';
import { HarvestOutlookView } from './HarvestOutlookView.tsx';
import { IncidentsView } from './IncidentsView.tsx';
import { NationalAccountsView } from './NationalAccountsView.tsx';
import { RecoveryPanel } from './RecoveryPanel.tsx';
import './admin.css';

const VIEWS: { id: string; en: string; my: string; View: ComponentType }[] = [
  { id: 'farms', en: 'Farms', my: 'လယ်ယာများ', View: FarmReportView },
  { id: 'recovery', en: 'Recovery', my: 'ပြန်လည်ထူထောင်ရေး', View: RecoveryPanel },
  { id: 'cases', en: 'Field cases', my: 'လယ်ကွင်း အမှုများ', View: IncidentsView },
  { id: 'harvest', en: 'Harvest outlook', my: 'ရိတ်သိမ်းမှု', View: HarvestOutlookView },
  { id: 'accounts', en: 'Official figures', my: 'တရားဝင် ကိန်းဂဏန်း', View: NationalAccountsView },
];

export function AdminPanel() {
  const my = useLang() === 'my';
  const [active, setActive] = useState(VIEWS[0].id);
  const { View } = VIEWS.find((row) => row.id === active) ?? VIEWS[0];
  return (
    <div className="aq-admin">
      <nav aria-label={my ? 'IT အပိုင်းများ' : 'IT sections'}>
        {VIEWS.map((row) => (
          <button key={row.id} type="button" aria-pressed={row.id === active} onClick={() => setActive(row.id)}>
            {my ? row.my : row.en}
          </button>
        ))}
      </nav>
      <View />
    </div>
  );
}
