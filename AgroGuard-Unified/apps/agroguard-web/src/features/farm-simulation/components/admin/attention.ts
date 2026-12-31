import type { FarmReport, FloodBoard, IncidentBoard, IncidentCase, RecoveryView } from '../../lib/api.ts';
import { floodNotice } from '../../lib/floodNotice.ts';
import { caseState, countText, farmsOf, minutesText, reasonText } from './adminText.ts';

export type AttentionView = 'farms' | 'recovery' | 'cases';
export type LoadName = 'recovery' | 'cases' | 'farms' | 'floods';

export interface AttentionRow {
  id: string;
  tone: 'error' | 'warning';
  title: string;
  farms: string[];
  people: string;
  /** Null when the start is not known. Left out when the title already gives the date. */
  since?: string | null;
  turn: string;
  next: string;
  action: string;
  view: AttentionView;
}

interface Sources {
  recovery: RecoveryView | null;
  board: IncidentBoard | null;
  report: FarmReport | null;
  floods?: FloodBoard | null;
}

const person = (account: string) => account.replace(/^code:/, '');

const PARTS: readonly [key: 'uploads' | 'market' | 'feeds' | 'gaps' | 'rejected' | 'jobs' | 'releases', en: string, my: string][] = [
  ['uploads', 'Phone uploads', 'ဖုန်းမှ ပို့မှုများ'],
  ['market', 'Market', 'ဈေးကွက်'],
  ['feeds', 'Water readings', 'ရေ တိုင်းတာချက်များ'],
  ['gaps', 'Sensor reports', 'အာရုံခံ တိုင်းတာချက်များ'],
  ['rejected', 'Records not accepted', 'လက်မခံခဲ့သော မှတ်တမ်းများ'],
  ['jobs', 'Background jobs', 'နောက်ခံ အလုပ်များ'],
  ['releases', 'App releases', 'အက်ပ် ထုတ်ပြန်မှုများ'],
];

function peopleText(farms: string[], report: FarmReport | null, my: boolean): string {
  if (!report) return my ? 'လူဦးရေ မသိရပါ၊ လယ်ယာစာရင်း မရသေးပါ' : 'People not known: the farm list did not load';
  const users = new Map(farmsOf(report).map((farm) => [farm.farm_id, farm.users]));
  const counts = farms.map((id) => users.get(id));
  if (!farms.length || counts.some((n) => n === undefined)) return my ? 'လူဦးရေ မသိရပါ' : 'People not known';
  return manyText(counts.reduce<number>((sum, n) => sum + (n ?? 0), 0), farms.length > 1, my);
}

function manyText(n: number, upTo: boolean, my: boolean): string {
  if (my) return upTo ? `အများဆုံး လူ ${countText(n)} ဦး` : `လူ ${countText(n)} ဦး`;
  const words = `${countText(n)} ${n === 1 ? 'person' : 'people'}`;
  return upTo ? `Up to ${words}` : words;
}

const backFrom = (at: string, seconds: number) => new Date(Date.parse(at) - seconds * 1000).toISOString().replace('.000Z', '+00:00');

export function attention({ recovery, board, report, floods }: Sources, my: boolean): AttentionRow[] {
  const rows: AttentionRow[] = [];
  const add = (row: Omit<AttentionRow, 'people' | 'turn' | 'action'> & { people?: string; turn?: string }) =>
    rows.push({
      people: peopleText(row.farms, report, my),
      action:
        row.view === 'farms' ? (my ? 'လယ်ယာ ကြည့်ရန်' : 'Open Farms') : row.view === 'cases' ? (my ? 'လယ်ကွင်း အမှုများ ဖွင့်ရန်' : 'Open Field cases') : my ? 'ပြန်လည်ထူထောင်ရေး ဖွင့်ရန်' : 'Open Recovery',
      ...row,
      turn: row.turn ?? (my ? 'သင့်အလှည့်' : 'Your turn'),
    });
  const everyone = report ? manyText(report.totals.users, false, my) : peopleText([], null, my);

  if (recovery) {
    for (const [key, en, burmese] of PARTS)
      if (recovery[key].state === 'unavailable')
        add({
          id: `part-${key}`,
          tone: 'error',
          title: my ? `${burmese} ကို စစ်ဆေး၍ မရပါ` : `${en} cannot be checked`,
          farms: [],
          people: my ? 'ထိခိုက်သူ မသိရပါ' : 'People affected not known',
          since: null,
          next: my ? 'ပြန်ဖွင့်ပါ။ ထပ်ဖြစ်လျှင် ဆာဗာ တာဝန်ခံကို အကြောင်းကြားပါ။' : 'Press Refresh. If it stays, tell the person who runs the server.',
          view: 'recovery',
        });
    for (const row of recovery.uploads.rows)
      if (row.state !== 'working')
        add({
          id: `upload-${row.path}`,
          tone: row.state === 'down' ? 'error' : 'warning',
          title: `${reasonText(row.path, my)}: ${reasonText(row.state, my)}`,
          farms: [],
          people: everyone,
          since: recovery.uploads.outages.find((out) => out.path === row.path && !out.ended)?.started ?? null,
          next: my
            ? 'ဆာဗာ တာဝန်ခံကို ချက်ချင်း အကြောင်းကြားပါ။ မပို့ရသေးသော မှတ်တမ်းများ ဖုန်းတွင် ရှိနေသည်။'
            : 'Tell the person who runs the server now. Records not sent yet stay on the phones.',
          view: 'recovery',
        });
  }

  for (const farm of floods?.farms ?? []) {
    const notice = floodNotice(farm, my);
    const left = notice.steps.filter((step) => !farm.ready?.done.includes(step.id));
    const total = notice.steps.length;
    const done = total - left.length;
    add({
      id: `flood-${farm.farm_id}`,
      tone: farm.level === 'high' ? 'error' : 'warning',
      title: notice.title,
      farms: [farm.farm_id],
      turn: farm.ready ? (left.length ? (my ? 'လယ်သမားကို စောင့်နေသည်' : 'Waiting for the farmer') : my ? 'ပြင်ဆင်ပြီး' : 'Ready') : undefined,
      next: !farm.ready
        ? my ? 'လယ်သမားက သတိပေးချက်ကို မဖွင့်ရသေးပါ။ ဖုန်းဆက်ပါ။' : 'The farmer has not opened the warning. Call them.'
        : left.length
          ? my
            ? `အဆင့် ${total} ခုအနက် ${done} ခု ပြီးသည်။ ကျန်သည်: ${left.map((step) => step.text).join('၊ ')}`
            : `Seen by ${farm.ready.by}. ${done} of ${total} steps done. Left: ${left.map((step) => step.text).join('; ')}.`
          : my ? `အဆင့် ${total} ခုလုံး ပြီးသည်။ မြစ်ရေကို ဆက်စောင့်ကြည့်ပါ။` : `All ${total} steps done by ${farm.ready.by}. Keep watching the river.`,
      view: 'farms',
    });
  }

  for (const signal of board?.signals ?? []) {
    const { found, covered } = caseState(signal, board?.cases ?? []);
    if (covered) continue;
    add({
      id: `alert-${signal.id}`,
      tone: signal.kind === 'low_water_unconfirmed' || signal.kind === 'sensor_failure' ? 'warning' : 'error',
      title: reasonText(signal.kind, my),
      farms: signal.farms.map((farm) => farm.farm_id),
      since: signal.since,
      next: found
        ? my ? 'ဖွင့်ထားသော အမှုထဲ ထည့်ပါ။' : 'Add it to the open case.'
        : my ? 'အမှုဖွင့်ပြီး လယ်ယာကို စစ်ခိုင်းပါ။' : 'Open a case. The farm is then asked to check.',
      view: 'cases',
    });
  }

  for (const item of board?.cases ?? []) {
    const step = caseStep(item);
    if (item.status !== 'open' || step === 'farm') continue;
    const farms = Object.keys(item.followups).filter((id) => step === 'close' || item.followups[id].status === 'missing');
    const mine = item.reviewer === board?.me;
    const owner = person(item.reviewer);
    add({
      id: `case-${item.id}`,
      tone: step === 'close' ? 'warning' : 'error',
      title:
        step === 'close'
          ? my ? `လယ်ယာက ပြန်ဖြေပြီး: ${reasonText(item.kind, my)}` : `The farm replied: ${reasonText(item.kind, my)}`
          : my ? `လယ်ယာကို အကြောင်းမကြားရသေးပါ: ${reasonText(item.kind, my)}` : `The farm has not been told: ${reasonText(item.kind, my)}`,
      farms,
      since: item.opened_at,
      turn: mine ? (my ? 'သင့်အလှည့်' : 'Your turn') : my ? `${owner} ကို စောင့်နေသည်` : `Waiting for ${owner}`,
      next: mine
        ? step === 'close'
          ? my ? 'တိုင်းတာချက်အသစ်ကို စစ်ပြီး အမှုပိတ်ပါ။' : 'Check the new readings and close the case.'
          : my ? 'အမှုကို ဖွင့်ပြီး လယ်ယာကို ထပ်ပို့ပါ။' : 'Open the case and send the request again.'
        : my ? `${owner} သာ ဤအမှုကို ဆက်လုပ်နိုင်သည်။ လိုအပ်လျှင် တာဝန်ခံ ပြောင်းပါ။` : `Only ${owner} can close this case. Change the reviewer if they are away.`,
      view: 'cases',
    });
  }

  if (recovery) {
    const alerted = new Set((board?.signals ?? []).flatMap((signal) => signal.farms.flatMap((farm) => farm.devices)));
    for (const state of new Set(recovery.feeds.rows.map((row) => row.state))) {
      const found = recovery.feeds.rows.filter((row) => row.state === state && !alerted.has(row.device));
      if (!found.length) continue;
      add({
        id: `feed-${state}`,
        tone: 'warning',
        title: my ? `ရေ တိုင်းတာချက်: ${reasonText(state, my)}` : `Water readings: ${reasonText(state, my).toLowerCase()}`,
        farms: [...new Set(found.map((row) => row.farm_id))],
        since: found.map((row) => row.last_seen).filter((at): at is string => at !== null).sort()[0] ?? null,
        next: my ? 'လယ်ယာကို အက်ပ်ဖွင့်ပြီး ရေတိုင်းခိုင်းပါ။' : 'Ask the farm to open the app and measure the water.',
        view: 'recovery',
      });
    }
    for (const row of recovery.jobs.rows)
      add({
        id: `job-${row.run_id}`,
        tone: 'warning',
        title: `${row.job.replaceAll('_', ' ')}: ${reasonText(row.status, my)} · ${minutesText(row.waiting_s, my)}`,
        farms: [],
        people: my ? 'ထိခိုက်သူ မသိရပါ' : 'People affected not known',
        since: backFrom(recovery.checked_at, row.waiting_s),
        next: my ? 'တစ်ကြိမ် ထပ်စမ်းပါ။' : 'Try the job once more.',
        view: 'recovery',
      });
    for (const farm of new Set(recovery.rejected.rows.map((row) => row.farm_id))) {
      const found = recovery.rejected.rows.filter((row) => row.farm_id === farm);
      add({
        id: `rejected-${farm ?? 'unknown'}`,
        tone: 'warning',
        title: my ? `လက်မခံခဲ့သော မှတ်တမ်း ${countText(found.length)} ခု` : `${countText(found.length)} ${found.length === 1 ? 'record' : 'records'} not accepted`,
        farms: farm ? [farm] : [],
        since: found.map((row) => row.at).sort()[0],
        next: my ? 'လယ်ယာကို ပြန်တိုင်းပြီး ပြန်ပို့ခိုင်းပါ။' : 'Ask the farm to measure again and send it.',
        view: 'recovery',
      });
    }
    if (recovery.releases.paused)
      add({
        id: 'releases-paused',
        tone: 'warning',
        title: my ? 'အက်ပ် ထုတ်ပြန်မှု ရပ်ထားသည်' : 'App releases are paused',
        farms: [],
        people: everyone,
        since: recovery.releases.rows.find((row) => row.event === 'release_paused')?.at ?? null,
        next: my ? 'ပြဿနာ မဖြေရှင်းမီ အသစ် မထုတ်ပါနှင့်။' : 'Fix the problem before the next release.',
        view: 'recovery',
      });
  }

  return rows.sort((a, b) => Number(b.tone === 'error') - Number(a.tone === 'error'));
}

function caseStep(item: IncidentCase): 'farm' | 'send' | 'close' {
  const states = Object.values(item.followups).map((row) => row.status);
  if (states.includes('missing')) return 'send';
  return states.length > 0 && states.every((state) => state === 'done') ? 'close' : 'farm';
}

export const waitingFarms = (board: IncidentBoard | null): number =>
  (board?.cases ?? []).filter((item) => item.status === 'open' && caseStep(item) === 'farm').length;

export const stillClosed = (closed: readonly string[] | null, current: readonly string[]): boolean =>
  closed !== null && current.every((id) => closed.includes(id));

export function headline(count: number, failed: readonly LoadName[], my: boolean): string {
  if (failed.length) {
    if (!count) return my ? 'အချို့အပိုင်းများကို စစ်ဆေး၍ မရသေးပါ' : 'Some parts could not be checked';
    return my ? `အနည်းဆုံး ${countText(count)} ခု ဂရုစိုက်ရန် လိုသည်` : `At least ${countText(count)} ${count === 1 ? 'thing needs' : 'things need'} attention`;
  }
  if (!count) return my ? 'ဂရုစိုက်ရန် မရှိပါ' : 'Nothing needs attention';
  return my ? `${countText(count)} ခု ဂရုစိုက်ရန် လိုသည်` : `${countText(count)} ${count === 1 ? 'thing needs' : 'things need'} attention`;
}
