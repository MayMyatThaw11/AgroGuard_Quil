export const projection = [-16, -17, -18].map((p50_cm, day) => ({
  date: '2026-10-' + (15 + day),
  p10_cm: p50_cm - 1,
  p50_cm,
  p90_cm: p50_cm + 1,
  rain_mm: [0, 10, 5][day],
}));

type Branch = { p50: number[]; days_below_floor: number };
export interface NextDayForecast {
  date: string;
  sequence: number;
  p50_cm: number;
  source: 'replay-preset-v1';
}
export interface Rehearsal {
  next_day_forecasts: { hold: NextDayForecast; act: NextDayForecast } | null;
  revision: number;
  simulated: true;
  actuated: false;
  water_m3: number;
  branches: { hold: Branch; act: Branch; dry: Branch };
  model_version: string;
}

export type Fault = 'stale' | 'disconnected' | 'missing' | 'duplicate' | 'future' | 'uncalibrated';
interface State {
  revision: number;
  fault: Fault | null;
  inspected: boolean;
  acknowledged: boolean;
  reading: number | null;
  minute: number;
  busy: boolean;
  result: Rehearsal | null;
  error: 'denied' | 'offline' | null;
  decision: 'hold' | 'act' | null;
  followUp: boolean;
  recordedForecast: NextDayForecast | null;
  area: string;
  target: string;
}
type Event =
  | { type: 'reset' | 'inspect' | 'restore' | 'ack' | 'start' | 'advance' }
  | { type: 'fault'; fault: Fault }
  | { type: 'edit'; key: 'area' | 'target'; value: string }
  | { type: 'result'; result: Rehearsal }
  | { type: 'fail'; revision: number; denied: boolean }
  | { type: 'decide'; decision: 'hold' | 'act' };

export const initialReplay: State = {
  revision: 1,
  fault: 'stale',
  inspected: false,
  acknowledged: false,
  reading: null,
  minute: 0,
  busy: false,
  result: null,
  error: null,
  decision: null,
  followUp: false,
  recordedForecast: null,
  area: '1',
  target: '0',
};

export function ready(state: State) {
  return (
    state.acknowledged &&
    !state.fault &&
    !state.decision &&
    !state.busy &&
    state.target.trim() !== '' &&
    +state.target > -15 &&
    +state.target <= 500 &&
    +state.area > 0 &&
    +state.area <= 1_000_000 &&
    state.error !== 'denied'
  );
}

export function replay(state: State, event: Event): State {
  const revision = state.revision + 1;
  if (event.type === 'reset') return { ...initialReplay, revision };
  if (state.decision)
    return event.type === 'advance' && state.recordedForecast
      ? { ...state, followUp: true }
      : state;
  switch (event.type) {
    case 'fault':
      return {
        ...initialReplay,
        revision,
        area: state.area,
        target: state.target,
        minute: state.minute + 1,
        fault: event.fault,
      };
    case 'inspect':
      return state.fault ? { ...state, inspected: true } : state;
    case 'restore':
      return state.fault && state.inspected
        ? { ...state, revision, fault: null, minute: state.minute + 1, reading: state.minute + 1 }
        : state;
    case 'ack':
      return !state.fault ? { ...state, acknowledged: true } : state;
    case 'edit':
      return state.busy || state.error === 'denied'
        ? state
        : { ...state, revision, [event.key]: event.value, error: null };
    case 'start':
      return ready(state) ? { ...state, busy: true, error: null } : state;
    case 'result':
      return state.busy && event.result.revision === state.revision
        ? { ...state, busy: false, result: event.result }
        : state;
    case 'fail':
      return state.busy && event.revision === state.revision
        ? {
            ...state,
            busy: false,
            result: event.denied ? null : state.result,
            error: event.denied ? 'denied' : 'offline',
          }
        : state;
    case 'decide':
      return ready(state) && !state.error && state.result?.revision === state.revision
        ? {
            ...state,
            decision: event.decision,
            recordedForecast: state.result.next_day_forecasts?.[event.decision]
              ? { ...state.result.next_day_forecasts[event.decision] }
              : null,
          }
        : state;
    case 'advance':
      return state;
  }
}

export function followUpComparison(state: State) {
  const forecast = state.recordedForecast;
  if (
    !state.followUp ||
    !forecast ||
    forecast.date !== '2026-10-16' ||
    forecast.sequence !== 2 ||
    forecast.source !== 'replay-preset-v1' ||
    !Number.isFinite(forecast.p50_cm)
  )
    return null;
  const reading_cm = -14;
  return { ...forecast, reading_cm, difference_cm: +(reading_cm - forecast.p50_cm).toFixed(2) };
}
