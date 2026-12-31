import { useLang } from '../lib/i18n';

export interface Assumption {
  key: string;
  value: number | null;
  unit: string;
  source: 'entered' | 'not_entered' | 'regional_record' | 'edited_regional_record';
  period: string | null;
  estimated: boolean;
  uncertainty: number | null;
}

const LABEL: Record<string, [en: string, my: string]> = {
  yield: ['Paddy yield', 'စပါးအထွက်နှုန်း'],
  usable_ha: ['Usable land', 'အသုံးပြုနိုင်သော မြေ'],
  rice_cycles: ['Rice cycles', 'စပါးစိုက်ကြိမ်'],
  paddy_price: ['Paddy price', 'စပါးဈေး'],
  seed: ['Seed', 'မျိုးစေ့'],
  field_inputs: ['Field inputs', 'သွင်းအားစု'],
  labor: ['Labor', 'လုပ်အားခ'],
  water: ['Water', 'ရေ'],
  energy: ['Energy', 'စွမ်းအင်'],
  transport: ['Transport', 'သယ်ယူခ'],
  shared: ['Other shared costs', 'အခြားပူးတွဲစရိတ်'],
  exclusive_ha: ['Dedicated land', 'သီးသန့်မြေ'],
  cycles: ['Animal cycles', 'မွေးမြူကြိမ်'],
  stocked_per_cycle: ['Animals per cycle', 'တစ်ကြိမ် အကောင်ရေ'],
  survival_pct: ['Survival', 'ရှင်သန်နှုန်း'],
  enterprise_price: ['Sale price', 'ရောင်းဈေး'],
  stock: ['Stock', 'မျိုးကောင်'],
  feed: ['Feed', 'အစာ'],
  extra: ['Other extra costs', 'အပိုစရိတ်'],
  harvest_kg: ['Weight each', 'တစ်ကောင် အလေးချိန်'],
  salinity_ppt: ['Salinity', 'ဆားငန်နှုန်း'],
};

const SOURCE: Record<Assumption['source'], [en: string, my: string]> = {
  entered: ['entered by you, not measured', 'သင်ထည့်ထားသည်၊ တိုင်းတာထားခြင်း မဟုတ်ပါ'],
  not_entered: ['not entered', 'မထည့်ရသေးပါ'],
  regional_record: ['regional record, not this field', 'ဒေသမှတ်တမ်း၊ ဤလယ်ကွင်း၏ တန်ဖိုး မဟုတ်ပါ'],
  edited_regional_record: ['regional record, edited by you', 'ဒေသမှတ်တမ်းကို သင်ပြင်ဆင်ထားသည်'],
};

export function AssumptionList({ assumptions }: { assumptions: readonly Assumption[] }) {
  const at = useLang() === 'my' ? 1 : 0;
  return (
    <details>
      <summary style={{ minHeight: 44, paddingBlock: 12, cursor: 'pointer' }}>
        {at ? `ခန့်မှန်းတန်ဖိုး ${assumptions.length} ခု၊ အရင်းအမြစ်နှင့်တကွ` : `${assumptions.length} assumptions and where each came from`}
      </summary>
      <p>{at ? 'မည်မျှ ကွာနိုင်သည်ကို မှတ်တမ်းတင်မထားပါ။' : 'How far off each value could be is not recorded.'}</p>
      <ul>
        {assumptions.map((a) => (
          <li key={a.key} data-assumption={a.key} data-source={a.source} style={{ overflowWrap: 'anywhere' }}>
            <strong>{LABEL[a.key]?.[at] ?? a.key}</strong>
            {' · '}
            {a.value === null ? '' : `${a.value.toLocaleString('en-US', { maximumFractionDigits: 3 })} ${a.unit} · `}
            {SOURCE[a.source][at]}
            {a.period ? ` · ${a.period.replace('/', ' – ')}` : ''}
          </li>
        ))}
      </ul>
    </details>
  );
}
