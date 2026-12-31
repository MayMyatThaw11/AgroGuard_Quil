import type { FarmReport, IncidentCase, IncidentSignal } from '../../lib/api.ts';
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
  no_return_for_period: ['No accounts for this period', 'ဤကာလအတွက် စာရင်း မရှိပါ'],
  conflicting_returns: ['Two copies of the accounts disagree', 'စာရင်းနှစ်ခု မကိုက်ညီပါ'],
  incomplete_return: ['Accounts are not complete', 'စာရင်း မပြည့်စုံသေးပါ'],
  current: ['Prices of that year', 'ထိုနှစ်၏ ဈေးနှုန်း'],
  constant: ['Fixed prices, inflation removed', 'ပုံသေဈေးနှုန်း၊ ငွေကြေးဖောင်းပွမှု ဖယ်ထားသည်'],
  records: ['Readings from phones and sensors', 'ဖုန်းနှင့် အာရုံခံကိရိယာမှ တိုင်းတာချက်များ'],
  photos: ['Photos', 'ဓာတ်ပုံများ'],
  working: ['Being saved', 'သိမ်းနေသည်'],
  down: ['Cannot be saved now', 'ယခု သိမ်း၍ မရပါ'],
  not_checked: ['Not checked in the last 2 minutes', 'လွန်ခဲ့သော ၂ မိနစ်အတွင်း မစစ်ရသေးပါ'],
  no_check: ['The server was not running', 'ဆာဗာ အလုပ်မလုပ်ခဲ့ပါ'],
  check_failed: ['The server could not save', 'ဆာဗာ မသိမ်းနိုင်ခဲ့ပါ'],
  release_activated: ['Released', 'ထုတ်ပြန်သည်'],
  release_refused: ['Stopped before release', 'မထုတ်မီ ရပ်ထားသည်'],
  release_paused: ['Releases paused', 'ထုတ်ပြန်မှု ရပ်ဆိုင်းသည်'],
  release_resumed: ['Releases allowed again', 'ထုတ်ပြန်မှု ပြန်ခွင့်ပြုသည်'],
  release_rolled_back: ['Returned to the earlier version', 'ယခင်ဗားရှင်းသို့ ပြန်သွားသည်'],
  app: ['app', 'အက်ပ်'],
  schema: ['stored data layout', 'သိမ်းဆည်းပုံ'],
  rules: ['farm rules', 'စိုက်ပျိုးရေး စည်းမျဉ်း'],
  language: ['language', 'ဘာသာစကား'],
  data: ['reference data', 'ကိုးကားအချက်အလက်'],
  model: ['model', 'မော်ဒယ်'],
  STALLED: ['Stopped part way', 'တစ်ဝက်တွင် ရပ်နေသည်'],
};

export function reasonText(code: string, my: boolean): string {
  return REASONS[code]?.[my ? 1 : 0] ?? code.replaceAll('_', ' ');
}

const ALERTS: Readonly<Record<string, Words>> = {
  shared_sensor_failure: [
    'Sensors on the same network went quiet together, so check the gateway first. This does not show that fields are dry.',
    'ကွန်ရက်တူ အာရုံခံကိရိယာများ အတူရပ်သွားသဖြင့် ဂိတ်ဝေးကို အရင်စစ်ပါ။ လယ်ရေခန်းသည်ဟု မဆိုလိုပါ။',
  ],
  sensor_failure: [
    'The sensor went quiet or keeps repeating one number. The real water level is not known.',
    'အာရုံခံကိရိယာ ရပ်နေသည် သို့မဟုတ် ကိန်းတစ်ခုတည်း ထပ်ပို့နေသည်။ ရေအမှန် မသိရပါ။',
  ],
  low_water_confirmed: [
    'A person measured low water. The farmer decides about pumping, not IT.',
    'လူကိုယ်တိုင် တိုင်းရာ ရေနည်းသည်။ ရေတင်ရန် လယ်သမားက ဆုံးဖြတ်သည်၊ IT မဟုတ်ပါ။',
  ],
  low_water_unconfirmed: [
    'Only the sensor says so. The farm is asked to measure by hand.',
    'အာရုံခံကိရိယာကသာ ပြသည်။ လယ်ယာကို လက်ဖြင့် တိုင်းရန် တောင်းဆိုမည်။',
  ],
};

export function alertText(kind: string, my: boolean): string {
  return ALERTS[kind]?.[my ? 1 : 0] ?? '';
}

export function caseState(signal: IncidentSignal, cases: IncidentCase[]): { found: IncidentCase | undefined; covered: boolean } {
  const devices = (row: IncidentSignal) => row.farms.flatMap((farm) => farm.devices);
  const wanted = devices(signal);
  const found = cases.find((row) => row.status === 'open' && row.kind === signal.kind && devices(row).some((d) => wanted.includes(d)));
  return { found, covered: found ? wanted.every((d) => devices(found).includes(d)) : false };
}

export function farmsOf(report: Pick<FarmReport, 'countries' | 'unlocated'>) {
  const placed = report.countries.flatMap((country) => country.regions.flatMap((region) => region.farms));
  return [...placed, ...report.unlocated.farms].sort((a, b) => a.farm_id.localeCompare(b.farm_id));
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

export function minutesText(seconds: number, my: boolean): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 120) return my ? `${minutes} မိနစ်` : `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return my ? `${hours} နာရီ` : `${hours} hours`;
}

export function timeText(value: string | null, my: boolean): string {
  if (!value) return my ? 'မသိရသေးပါ' : 'Not known';
  return `${new Date(value).toLocaleString(my ? 'my' : 'en-GB', { timeZone: 'Asia/Yangon', dateStyle: 'medium', timeStyle: 'short' })} MMT`;
}

const REFUSALS: readonly [start: string, en: string, my: string][] = [
  ['no newer good reading from ', 'This case cannot be closed yet. No newer good reading from: ', 'အမှုကို မပိတ်နိုင်သေးပါ။ တိုင်းတာချက်အသစ် မရသေးသော လယ်ယာ - '],
  ['only the assigned reviewer can close', 'Only the assigned reviewer can close this case.', 'သတ်မှတ်ထားသော တာဝန်ခံသာ ဤအမှုကို ပိတ်နိုင်သည်။'],
  ['this case changed', 'Someone else changed this case. Press Refresh and try again.', 'အခြားသူက ဤအမှုကို ပြောင်းလိုက်သည်။ ပြန်ဖွင့်ပြီး ထပ်စမ်းပါ။'],
  ['this case is already closed', 'This case is already closed.', 'ဤအမှုကို ပိတ်ပြီးပါပြီ။'],
  ['this alert is no longer active', 'This alert has ended. Press Refresh.', 'ဤသတိပေးချက် ပြီးဆုံးသွားပါပြီ။ ပြန်ဖွင့်ပါ။'],
  ['this job is already running', 'This job is already running.', 'ဤအလုပ် လုပ်ဆောင်နေဆဲ ဖြစ်သည်။'],
  ['only a failed or stalled run', 'This job is no longer stopped. Press Refresh.', 'ဤအလုပ် ရပ်မနေတော့ပါ။ ပြန်ဖွင့်ပါ။'],
  ['unknown farm or parcel for ', 'This farm or parcel was not found: ', 'ဤလယ်ယာ သို့မဟုတ် အကွက် ရှာမတွေ့ပါ - '],
  ['each parcel can be planned once', 'Each parcel can be added only once.', 'အကွက်တစ်ခုကို တစ်ကြိမ်သာ ထည့်နိုင်သည်။'],
  ['the harvest window ends before', 'The last harvest day is before the first one.', 'ရိတ်သိမ်းပြီးမည့်ရက်သည် စတင်မည့်ရက်ထက် စောနေသည်။'],
  ['add the farm location before', 'The farm must add its location first.', 'လယ်ယာက တည်နေရာကို အရင် ထည့်ရမည်။'],
  ['choose a state or region', 'Choose a state or region of Myanmar.', 'မြန်မာနိုင်ငံ၏ တိုင်း သို့မဟုတ် ပြည်နယ် ရွေးပါ။'],
  ['choose an IT account', 'Choose an IT account as reviewer.', 'တာဝန်ခံအဖြစ် IT အကောင့်ကို ရွေးပါ။'],
  ['this edition is already stored', 'This edition is already saved with other numbers. Check the edition name.', 'ဤထုတ်ဝေမှုကို အခြားကိန်းဂဏန်းဖြင့် သိမ်းပြီးဖြစ်သည်။ ထုတ်ဝေမှုအမည်ကို စစ်ပါ။'],
];

function refusal(message: string, my: boolean): string | null {
  const row = REFUSALS.find(([start]) => message.startsWith(start));
  if (!row) return null;
  return (my ? row[2] : row[1]) + (row[0].endsWith(' ') ? message.slice(row[0].length) : '');
}

export function adminProblem(error: unknown, my: boolean): string {
  if (error instanceof BusyError) return my ? 'ဆာဗာ အလုပ်များနေသည်။ ခဏစောင့်ပါ။' : 'The server is busy. Wait a moment and try again.';
  if (error instanceof ApiError) {
    const known = refusal(error.message, my);
    if (known) return known;
    if (error.status === 401 || error.status === 403)
      return my ? 'IT အကောင့်များသာ ကြည့်နိုင်သည်။' : 'Only IT accounts can open or change this.';
    if (error.status === 422)
      return my ? 'အချက်အလက်အချို့ကို လက်မခံပါ။ ဖြည့်ထားသည်များကို စစ်ပြီး ထပ်စမ်းပါ။' : 'Some details were not accepted. Check them and try again.';
    if (error.status === 404 || error.status === 409)
      return my ? 'ဤမှတ်တမ်း ပြောင်းသွားသည် သို့မဟုတ် မရှိတော့ပါ။ ပြန်ဖွင့်ပါ။' : 'This record has changed or is gone. Press Refresh.';
    return my ? 'မအောင်မြင်ပါ။ ထပ်စမ်းကြည့်ပါ။' : 'That did not work. Try again.';
  }
  return my ? 'ချိတ်ဆက်မှု မရပါ။ လိုင်းကို စစ်ပြီး ထပ်စမ်းပါ။' : 'No connection. Check the connection and try again.';
}
