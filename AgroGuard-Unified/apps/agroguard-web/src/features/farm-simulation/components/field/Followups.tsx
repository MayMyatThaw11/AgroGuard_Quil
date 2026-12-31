import React, { useState } from 'react';
import type { CrewTask } from '../../data/ops/types.ts';
import { BLOCK_REASONS, followupKey, resolveFollowup, type BlockReason, type Followup } from '../../lib/followups.ts';
import { writeErrorText } from '../../lib/apiError.ts';
import { newId } from '../../lib/useFieldQueue.ts';
import { useLang } from '../../lib/i18n.ts';
import type { FarmField } from './useFarmField.ts';

const REASONS = Object.entries(BLOCK_REASONS) as [BlockReason, { en: string; my: string }][];

function ReasonText({ reason, waiting }: { reason: BlockReason; waiting: boolean }) {
  const my = useLang() === 'my';
  const label = BLOCK_REASONS[reason][my ? 'my' : 'en'];
  return (
    <p className="mt-2 text-[13px] text-(--ops-amber)" role="status">
      {my ? `မပြီးသေးပါ · ${label}` : `Not done · ${label}`}
      <span className="block text-(--ops-ink-2)">
        {waiting
          ? my
            ? 'ဖုန်းတွင် သိမ်းထားသည်။ လိုင်းရလျှင် တာဝန်ခံထံ ပို့မည်။'
            : 'Saved on this phone. It goes to the manager when there is signal.'
          : my
            ? 'တာဝန်ခံထံ ရောက်ပြီး။ ဖြေရှင်းပြီးသည်အထိ ဖွင့်ထားမည်။'
            : 'The manager has it. It stays open until it is solved.'}
      </span>
    </p>
  );
}

export const ReportBlocked: React.FC<{ task: CrewTask; field: FarmField }> = ({ task, field }) => {
  const my = useLang() === 'my';
  const [choosing, setChoosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const key = followupKey(task);
  const waiting = field.waitingFollowups.find((row) => followupKey(row) === key);
  const open = field.followups.find((row) => row.status === 'open' && followupKey(row) === key);
  const known = open ?? waiting;
  if (known) return <ReasonText reason={known.reason} waiting={!open} />;
  const send = async (reason: BlockReason) => {
    const at = new Date().toISOString();
    const saved = await field.add({
      id: newId(),
      kind: 'followup',
      queuedAt: at,
      body: { title: task.title, paddy_id: task.paddy_id, reason, note: '', reported_at: at },
    });
    setFailed(!saved);
    if (saved) setChoosing(false);
  };
  return (
    <div className="mt-2">
      <button type="button" className="ops-btn" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
        {my ? 'မလုပ်နိုင်ပါ' : 'Could not do this'}
      </button>
      {choosing && (
        <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label={my ? 'အကြောင်းရင်း' : 'Reason'}>
          {REASONS.map(([reason, label]) => (
            <button key={reason} type="button" className="ops-btn" onClick={() => void send(reason)}>
              {my ? label.my : label.en}
            </button>
          ))}
        </div>
      )}
      {failed && (
        <p className="mt-2 text-[13px] text-(--ops-red)" role="alert">
          {my ? 'မသိမ်းရသေးပါ။ ထပ်ကြိုးစားပါ။' : 'Not saved. Try again.'}
        </p>
      )}
    </div>
  );
};

const IT_CHECKS: Record<string, string> = {
  'Check the water sensor': 'ရေ အာရုံခံကိရိယာကို စစ်ပါ',
  'Check the water level': 'ရေအမှတ်ကို စစ်ပါ',
  'Measure the water level by hand': 'ရေအမှတ်ကို လက်ဖြင့် တိုင်းပါ',
};

const fromIt = (row: Followup) => row.reported_by === 'IT';

function titleText(row: Followup, my: boolean): string {
  if (!my || !fromIt(row)) return row.title;
  const [task, ...devices] = row.title.split(': ');
  return IT_CHECKS[task] ? [IT_CHECKS[task], ...devices].join(' - ') : row.title;
}

export const RequestNotice: React.FC<{ field: FarmField; onOpen?: () => void }> = ({ field, onOpen }) => {
  const my = useLang() === 'my';
  const open = field.followups.filter((row) => row.status === 'open' && (onOpen || fromIt(row)));
  const asked = open.find(fromIt);
  const [first] = asked ? [asked] : open;
  if (!first) return null;
  return (
    <section className="ops-task aq-request mb-3" aria-label={my ? 'အဖြေစောင့်နေသည်' : 'Waiting for an answer'}>
      <h2>{asked ? (my ? 'IT က စစ်ခိုင်းထားသည်' : 'IT asks your farm to check') : my ? 'အကူအညီ လိုနေသော အလုပ်ရှိသည်' : 'A job needs your help'}</h2>
      <p className="wrap-anywhere">{titleText(first, my)}</p>
      {onOpen ? (
        <button type="button" className="ops-btn is-primary mt-2" onClick={onOpen}>
          {my ? `ဖွင့်ပြီး ဖြေရန် (${open.length})` : `Open and answer (${open.length})`}
        </button>
      ) : (
        <p className="text-[13px] text-(--ops-ink-2)">{my ? 'စစ်ပြီး သင့်လယ်ယာ တာဝန်ခံကို ပြောပါ။ တာဝန်ခံက IT ကို ဖြေပါမည်။' : 'Check it and tell your farm manager. The manager answers IT.'}</p>
      )}
    </section>
  );
};

function OpenFollowup({ row, field }: { row: Followup; field: FarmField }) {
  const my = useLang() === 'my';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const evidence = String(new FormData(event.currentTarget).get('evidence') ?? '').trim();
    if (!evidence) return;
    setBusy(true);
    setError(null);
    try {
      await resolveFollowup(row.farm_id, row.id, evidence);
      await field.refresh();
    } catch (err) {
      setError(writeErrorText(err, 'not closed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="ops-task">
      <h4 className="wrap-anywhere">{titleText(row, my)}</h4>
      <p className="mt-1 text-[13px]">
        {fromIt(row) ? (my ? 'IT က တောင်းဆိုသည်' : 'IT asks you to check this') : `${BLOCK_REASONS[row.reason][my ? 'my' : 'en']} · ${row.reported_by}`} ·{' '}
        <time dateTime={row.reported_at}>{new Date(row.reported_at).toLocaleString(my ? 'my-MM' : 'en-GB')}</time>
      </p>
      <form className="mt-2" onSubmit={close}>
        <label className="block text-[13px] text-(--ops-ink-2)">
          {fromIt(row) ? (my ? 'ဘာတွေ့ခဲ့သလဲ' : 'What did you find?') : my ? 'မည်သို့ ဖြေရှင်းခဲ့သနည်း' : 'What was done'}
          <input className="ops-input mt-1" name="evidence" required maxLength={500} />
        </label>
        <button type="submit" className="ops-btn is-primary mt-2" disabled={busy || !field.online}>
          {fromIt(row) ? (my ? 'IT ထံ အဖြေပို့ရန်' : 'Send answer to IT') : my ? 'ဖြေရှင်းပြီးအဖြစ် ပိတ်ရန်' : 'Mark as solved'}
        </button>
      </form>
      {error && (
        <p className="mt-2 text-[13px] text-(--ops-red)" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

export const FollowupList: React.FC<{ field: FarmField }> = ({ field }) => {
  const my = useLang() === 'my';
  const open = field.followups.filter((row) => row.status === 'open');
  if (open.length === 0 && !field.followupsFailed) return null;
  return (
    <section className="mb-4">
      <h2 className="ops-eyebrow mb-2">{my ? 'သင့်အဖြေ လိုသည်များ' : 'Waiting for your answer'}</h2>
      {field.followupsFailed && (
        <div className="mb-2" role="alert">
          <p className="text-[13px] text-(--ops-red)">
            {my
              ? 'အကူအညီ လိုနေသော အလုပ်များကို မဖွင့်နိုင်ပါ။ အသစ်များ ရှိနိုင်သည်။'
              : 'Could not load the jobs that need help. There may be new ones.'}
          </p>
          <button type="button" className="ops-btn mt-2" onClick={() => void field.refresh()}>
            {my ? 'ထပ်ကြိုးစားရန်' : 'Try again'}
          </button>
        </div>
      )}
      <ul className="space-y-2">
        {open.map((row) => (
          <OpenFollowup key={row.id} row={row} field={field} />
        ))}
      </ul>
    </section>
  );
};
