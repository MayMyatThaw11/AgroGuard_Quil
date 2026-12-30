import { ApiError, BusyError } from '../../lib/apiError.ts';

type Words = readonly [en: string, my: string];

const REASONS: Readonly<Record<string, Words>> = {
  no_location: ['No location recorded', 'တည်နေရာ မှတ်တမ်းမရှိပါ'],
  location_outside_country: ['Location is outside the country', 'တည်နေရာသည် နိုင်ငံပြင်ပတွင် ရှိနေသည်'],
  region_not_reviewed: ['Region not checked yet', 'တိုင်း/ပြည်နယ် မစစ်ရသေးပါ'],
  moved_since_review: ['Location changed, check the region again', 'တည်နေရာ ပြောင်းသွားသည်၊ ပြန်စစ်ပါ'],
  farm_file_unreadable: ['Farm record cannot be read', 'လယ်ယာမှတ်တမ်း ဖတ်မရပါ'],
  no_official_release_imported: ['No official figure has been imported', 'တရားဝင်ကိန်းဂဏန်း မထည့်သွင်းရသေးပါ'],
  no_release_for_this_period: ['No official figure for this period', 'ဤကာလအတွက် တရားဝင်ကိန်းဂဏန်း မရှိပါ'],
  choose_a_series: ['More than one official series matches', 'တရားဝင်စာရင်း တစ်ခုထက်ပို ကိုက်ညီနေသည်'],
  no_complete_farm_returns: ['No farm has complete accounts for this period', 'ဤကာလအတွက် စာရင်းပြည့်စုံသော လယ်ယာမရှိပါ'],
  no_official_figure: ['No official figure to compare with', 'နှိုင်းယှဉ်ရန် တရားဝင်ကိန်းဂဏန်း မရှိပါ'],
  period_differs: ['The periods differ', 'ကာလ မတူပါ'],
  price_basis_differs: ['The price basis differs', 'ဈေးနှုန်းအခြေခံ မတူပါ'],
  sector_differs: ['The two figures cover different activities', 'ကိန်းဂဏန်းနှစ်ခုသည် လုပ်ငန်းအမျိုးအစား မတူပါ'],
  market_switched_off: ['The market is switched off', 'ဈေးကွက် ပိတ်ထားသည်'],
  shared_sensor_failure: ['Several sensors stopped together', 'အာရုံခံကိရိယာများ တစ်ပြိုင်နက် ရပ်သွားသည်'],
  sensor_failure: ['One sensor needs checking', 'အာရုံခံကိရိယာ တစ်ခု စစ်ရန်လိုသည်'],
  low_water_confirmed: ['Low water, confirmed by hand', 'ရေနည်းသည်၊ လူကိုယ်တိုင် အတည်ပြုပြီး'],
  low_water_unconfirmed: ['Low water reading, not confirmed', 'ရေနည်းကြောင်း ပြသည်၊ အတည်မပြုရသေးပါ'],
  opened: ['Case opened', 'အမှုဖွင့်သည်'],
  farms_added: ['Farms added', 'လယ်ယာများ ထပ်ထည့်သည်'],
  reviewer_changed: ['Reviewer changed', 'တာဝန်ခံ ပြောင်းသည်'],
  farm_replied: ['Farm finished its check', 'လယ်ယာက စစ်ဆေးပြီးသည်'],
  resolved: ['Case closed', 'အမှုပိတ်သည်'],
  open: ['Open', 'ဖွင့်ထားသည်'],
  done: ['Done', 'ပြီးပါပြီ'],
  missing: ['Not sent', 'မပို့ရသေးပါ'],
  stale: ['Old reading', 'တိုင်းတာချက် ဟောင်းနေသည်'],
  never_received: ['Nothing received yet', 'ဘာမှ မရသေးပါ'],
  FAILED: ['Failed', 'မအောင်မြင်ပါ'],
  STALLED: ['Stopped part way', 'တစ်ဝက်တွင် ရပ်နေသည်'],
};

export function reasonText(code: string, my: boolean): string {
  return REASONS[code]?.[my ? 1 : 0] ?? code.replaceAll('_', ' ');
}

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export const countText = (value: number) => number.format(value);

function known(value: number | null, unit: string, my: boolean): string {
  return value === null ? (my ? 'မသိရသေးပါ' : 'Not known') : `${number.format(value)} ${unit}`;
}

export const tonnesText = (value: number | null, my: boolean) => known(value, my ? 'တန်' : 't', my);
export const areaText = (value: number | null, my: boolean) => known(value, my ? 'ဟက်တာ' : 'ha', my);

export function harvestText(kg: Record<string, number>, my: boolean): string {
  const rows = Object.entries(kg);
  if (!rows.length) return my ? 'မှတ်တမ်းမရှိပါ' : 'None recorded';
  return rows.map(([crop, value]) => `${crop.replaceAll('_', ' ')} ${number.format(value)} ${my ? 'ကီလို' : 'kg'}`).join(', ');
}

export function timeText(value: string | null, my: boolean): string {
  if (!value) return my ? 'မသိရသေးပါ' : 'Not known';
  return `${new Date(value).toLocaleString(my ? 'my' : 'en-GB', { timeZone: 'Asia/Yangon', dateStyle: 'medium', timeStyle: 'short' })} MMT`;
}

export function adminProblem(error: unknown, my: boolean): string {
  if (error instanceof BusyError) return my ? 'ဆာဗာ အလုပ်များနေသည်။ ခဏစောင့်ပါ။' : 'The server is busy. Wait a moment and try again.';
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403)
      return my ? 'IT အကောင့်များသာ ကြည့်နိုင်သည်။' : 'Only IT accounts can open or change this.';
    if ((error.status === 409 || error.status === 422 || error.status === 404) && !error.message.startsWith('['))
      return error.message;
    return my ? 'မအောင်မြင်ပါ။ ထပ်စမ်းကြည့်ပါ။' : 'That did not work. Try again.';
  }
  return my ? 'ချိတ်ဆက်မှု မရပါ။ လိုင်းကို စစ်ပြီး ထပ်စမ်းပါ။' : 'No connection. Check the connection and try again.';
}
