import type { FarmRisk, FloodLevel, RiverDay } from './api.ts';
import { shortDate } from './i18n.ts';

export interface FloodNotice {
  tone: FloodLevel;
  title: string;
  body: string;
  left: string | null;
  steps: { id: 'harvest' | 'drains' | 'seed'; text: string }[];
  /** The forecast could not be refreshed, so this is the last good copy. */
  older: boolean;
}

const localDate = (iso: string) => new Date(`${iso}T00:00:00`);

export const floodDay = (iso: string, my: boolean): string => shortDate(localDate(iso), my ? 'my-MM' : 'en-GB');

const daysUntil = (iso: string, now: Date) =>
  Math.round((localDate(iso).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);

export const riverDays = (risk: FarmRisk, now: Date): RiverDay[] => (risk.river?.days ?? []).filter((d) => daysUntil(d.date, now) >= 0);

const QUIET_DAYS = 3;

/** Whether an outlook saved on the phone may still be shown when no new one can be loaded. */
export function stillUseful(risk: FarmRisk, savedAt: number, now: Date): boolean {
  if (risk.level === 'unknown') return false;
  if (risk.level === 'low' || !risk.flood_date) return now.getTime() - savedAt < QUIET_DAYS * 86_400_000;
  return daysUntil(risk.flood_date, now) >= 0;
}

export function dayText(day: RiverDay, watchPct: number, my: boolean): string {
  if (day.likely > 100) return my ? 'ရေကြီးမှတ် ကျော်ဖွယ်ရှိသည်' : 'Likely to pass the flood mark';
  if (day.could > 100) return my ? 'ရေကြီးမှတ် ကျော်နိုင်သည်' : 'Could pass the flood mark';
  if (day.could > watchPct) return my ? 'သတိမှတ် ကျော်နိုင်သည်' : 'Could pass the watch mark';
  return my ? 'သတိမှတ် ကျော်ရန် ဖြစ်နိုင်ခြေ နည်းသည်' : 'Unlikely to reach watch mark';
}

export function floodNotice(risk: FarmRisk | 'error', my: boolean, now = new Date()): FloodNotice {
  if (risk === 'error' || risk.level === 'unknown') {
    return {
      tone: 'unknown', older: false, left: null, steps: [],
      title: my ? 'ရေကြီးနိုင်ခြေ မသိရသေးပါ' : 'No flood outlook right now',
      body: my ? 'အန္တရာယ် မရှိဟု မဆိုလိုပါ။ တရားဝင် သတိပေးချက်များကို နားထောင်ပါ။' : 'This does not mean there is no danger. Listen for official flood warnings.',
    };
  }
  const older = risk.missing.some((m) => m.field === 'river_discharge');
  if (risk.level === 'low' || !risk.flood_date) {
    return {
      tone: 'low', older, left: null, steps: [],
      title: my ? 'ရက် 30 အတွင်း မြစ်ရေကြီးရန် မမျှော်လင့်ပါ' : 'No river flood expected in the next 30 days',
      body: my ? 'အနီးအနားတွင် မိုးသည်းပါက လယ်ရေကြီးနိုင်သေးသည်။' : 'Heavy rain near you can still flood a field.',
    };
  }
  const day = floodDay(risk.flood_date, my);
  const left = daysUntil(risk.flood_date, now);
  const parcels = risk.parcels ?? [];
  const cut = parcels.filter((p) => p.advice.action === 'harvest_early').map((p) => p.id).join(', ');
  const steps: FloodNotice['steps'] = [];
  if (cut) steps.push({ id: 'harvest', text: my ? `${cut} ကို ${day} ရက် မတိုင်မီ ရိတ်သိမ်းပါ` : `Harvest ${cut} before ${day}` });
  if (!cut || parcels.some((p) => p.advice.action === 'protect')) {
    steps.push(
      { id: 'drains', text: my ? 'ရေနုတ်မြောင်း ရှင်းပြီး ကန်သင်း စစ်ပါ' : 'Clear drains, check bunds' },
      { id: 'seed', text: my ? 'ပြန်စိုက်ရန် မျိုးစေ့ ချန်ထားပါ' : 'Keep seed for replanting' },
    );
  }
  const high = risk.level === 'high';
  return {
    tone: risk.level, older, steps,
    title: my ? (high ? `${day} ရက်မှစ၍ မြစ်ရေကြီးနိုင်ခြေ မြင့်သည်` : `${day} ရက်မှစ၍ မြစ်ရေ တက်နိုင်သည်`) : high ? `High flood risk from ${day}` : `The river may rise from ${day}`,
    left: left > 0 ? (my ? `ပြင်ဆင်ရန် ${left} ရက် ရှိသည်` : `${left} ${left === 1 ? 'day' : 'days'} to get ready`) : my ? 'ယနေ့ စတင်နိုင်သည်' : 'It could start today',
    body: my ? 'တရားဝင် သတိပေးချက်များကို ဦးစားပေး လိုက်နာပါ။' : 'Official flood warnings come first.',
  };
}
