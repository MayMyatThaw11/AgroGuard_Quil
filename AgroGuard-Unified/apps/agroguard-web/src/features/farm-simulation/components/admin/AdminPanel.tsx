import { ArrowLeft } from 'lucide-react';
import { useState, type ComponentType } from 'react';
import { useLang } from '../../lib/i18n.ts';
import { AttentionPanel } from './AttentionPanel.tsx';
import { DeltaScene } from '../yangon/DeltaScene.tsx';
import { useYangon } from '../yangon/useYangon.ts';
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

export function AdminPanel({ onBack }: { onBack: () => void }) {
  const my = useLang() === 'my';
  const [active, setActive] = useState('attention');
  const View = VIEWS.find((row) => row.id === active)?.View;
  const tabs = [{ id: 'attention', en: 'Needs attention', my: 'ဂရုစိုက်ရန်' }, ...VIEWS];
  const yangon = useYangon(my);
  return (
    <div className="aq-admin">
      <header className="aq-sky-host">
        <DeltaScene now={yangon} />
        <button type="button" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
          {my ? 'စိုက်ခင်းမြေပုံသို့ ပြန်ရန်' : 'Back to farm map'}
        </button>
        <h1>{my ? 'IT လုပ်ငန်းခွင်' : 'IT desk'}</h1>
      </header>
      <p className="aq-admin-can">
        {my
          ? 'ဤနေရာတွင် စစ်ဆေးခြင်း၊ လယ်ယာကို အကြောင်းကြားခြင်းနှင့် ရပ်နေသောအလုပ် ပြန်စခြင်း လုပ်နိုင်သည်။ IT အကောင့်ဖြင့် ရောင်းဝယ်ခြင်း၊ လယ်ယာဆုံးဖြတ်ချက် လက်မှတ်ထိုးခြင်းနှင့် လယ်လုပ်ငန်း အတည်ပြုခြင်း မလုပ်နိုင်ပါ။'
          : 'Here you can check records, ask farms to check something and restart stopped jobs. An IT account cannot buy or sell, sign farm decisions or approve farm work.'}
      </p>
      <nav aria-label={my ? 'IT အပိုင်းများ' : 'IT sections'}>
        {tabs.map((row) => (
          <button key={row.id} type="button" aria-pressed={row.id === active} onClick={() => setActive(row.id)}>
            {my ? row.my : row.en}
          </button>
        ))}
      </nav>
      {View ? <View /> : <AttentionPanel onOpen={setActive} />}
    </div>
  );
}
