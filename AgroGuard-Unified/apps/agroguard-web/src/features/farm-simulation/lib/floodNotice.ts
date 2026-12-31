import type { FarmRisk, FloodLevel } from './api.ts';
import { shortDate } from './i18n.ts';

export interface FloodNotice {
  tone: FloodLevel;
  title: string;
  body: string;
  /** The forecast could not be refreshed, so this is the last good copy. */
  older: boolean;
}

export const floodDay = (iso: string, my: boolean): string => shortDate(new Date(`${iso}T00:00:00`), my ? 'my-MM' : 'en-GB');

export function floodNotice(risk: FarmRisk | 'error', my: boolean): FloodNotice {
  if (risk === 'error' || risk.level === 'unknown') {
    return {
      tone: 'unknown', older: false,
      title: my ? 'ရေကြီးနိုင်ခြေ မသိရသေးပါ' : 'No flood outlook right now',
      body: my ? 'အန္တရာယ် မရှိဟု မဆိုလိုပါ။ တရားဝင် သတိပေးချက်များကို နားထောင်ပါ။' : 'This does not mean there is no danger. Listen for official flood warnings.',
    };
  }
  const older = risk.missing.some((m) => m.field === 'river_discharge');
  if (risk.level === 'low' || !risk.flood_date) {
    return {
      tone: 'low', older,
      title: my ? 'ရက် ၃၀ အတွင်း မြစ်ရေကြီးရန် မမျှော်လင့်ပါ' : 'No river flood expected in the next 30 days',
      body: my ? 'အနီးအနားတွင် မိုးသည်းပါက လယ်ရေကြီးနိုင်သေးသည်။' : 'Heavy rain near you can still flood a field.',
    };
  }
  const day = floodDay(risk.flood_date, my);
  const parcels = risk.parcels ?? [];
  const cut = parcels.filter((p) => p.advice.action === 'harvest_early').map((p) => p.id).join(', ');
  const steps = [
    cut ? (my ? `လယ်ကွက် ${cut} ကို ${day} ရက် မတိုင်မီ ရိတ်သိမ်းရန် စီစဉ်ပါ။` : `Field ${cut}: plan to harvest before ${day}.`) : null,
    !cut || parcels.some((p) => p.advice.action === 'protect') ? (my ? 'ရေနုတ်မြောင်းများ ရှင်းပြီး ကန်သင်းများကို စစ်ပါ။ ပြန်စိုက်ရန် မျိုးစေ့ ချန်ထားပါ။' : 'Clear the drains and check the bunds. Keep seed for replanting.') : null,
    my ? 'တရားဝင် သတိပေးချက်များကို ဦးစားပေး လိုက်နာပါ။' : 'Official flood warnings come first.',
  ];
  const high = risk.level === 'high';
  return {
    tone: risk.level, older,
    title: my ? (high ? `${day} ရက်မှစ၍ မြစ်ရေကြီးနိုင်ခြေ မြင့်မားသည်` : `${day} ရက်မှစ၍ မြစ်ရေ တက်နိုင်သည်`) : high ? `High flood risk from ${day}` : `The river may rise from ${day}`,
    body: steps.filter(Boolean).join(' '),
  };
}
