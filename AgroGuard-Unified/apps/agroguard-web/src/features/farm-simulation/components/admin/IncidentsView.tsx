import { useState } from 'react';
import {
  assignIncident,
  getIncidents,
  openIncident,
  resolveIncident,
  type IncidentBoard,
  type IncidentCase,
  type IncidentSignal,
} from '../../lib/api.ts';
import { useLang } from '../../lib/i18n.ts';
import { LoadState } from './AdminParts.tsx';
import { useAction, useLoaded } from './adminHooks.ts';
import { alertText, caseState, reasonText, timeText } from './adminText.ts';

type Act = ReturnType<typeof useAction>;
type RowProps = { board: IncidentBoard; act: Act; onChanged: () => void };

const person = (account: string) => account.replace(/^code:/, '');

function ReviewerSelect({ value, options, onChange }: { value: string; options: string[]; onChange: (value: string) => void }) {
  const my = useLang() === 'my';
  return (
    <label>
      {my ? 'တာဝန်ခံ' : 'Reviewer'}
      <select className="ops-input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((account) => (
          <option key={account} value={account}>
            {person(account)}
          </option>
        ))}
      </select>
    </label>
  );
}

function SignalRow({ signal, board, act, onChanged }: RowProps & { signal: IncidentSignal }) {
  const my = useLang() === 'my';
  const { found, covered } = caseState(signal, board.cases);
  const [reviewer, setReviewer] = useState(board.me);
  return (
    <li>
      <strong>{reasonText(signal.kind, my)}</strong>
      <p className="is-quiet">
        {signal.farms.map((farm) => `${farm.farm_id} (${farm.devices.join(', ')})`).join(', ')} · {my ? 'နောက်ဆုံး' : 'last reading'}{' '}
        {timeText(signal.since, my)}
      </p>
      <p>{alertText(signal.kind, my)}</p>
      {covered && found ? (
        <p>
          {my ? 'အမှုဖွင့်ပြီးသား ဖြစ်သည်။ တာဝန်ခံ' : 'Already in an open case below. Reviewer'}: {person(found.reviewer)}
        </p>
      ) : (
        <div className="aq-admin-form">
          {found ? null : <ReviewerSelect value={reviewer} options={board.reviewers} onChange={setReviewer} />}
          <button
            type="button"
            className="wb-button"
            disabled={act.busy}
            onClick={() =>
              void act.run(
                () => openIncident(signal.id, found?.reviewer ?? reviewer),
                my ? 'အမှုဖွင့်ပြီး လယ်ယာများကို အကြောင်းကြားပြီးပါပြီ' : 'Case saved. The farms have been asked to check.',
                onChanged
              )
            }
          >
            {found
              ? my
                ? 'ဖွင့်ထားသော အမှုထဲ ထည့်ရန်'
                : 'Add to the open case'
              : my
                ? 'အမှုဖွင့်ပြီး လယ်ယာများကို အကြောင်းကြားရန်'
                : 'Open case and ask the farms'}
          </button>
        </div>
      )}
    </li>
  );
}

function CaseRow({ item, board, act, onChanged }: RowProps & { item: IncidentCase }) {
  const my = useLang() === 'my';
  const [note, setNote] = useState('');
  const [reviewer, setReviewer] = useState(item.reviewer);
  const { busy, run } = act;
  const text = note.trim();
  return (
    <li>
      <strong>
        {reasonText(item.kind, my)} · {reasonText(item.status, my)}
      </strong>
      <p>
        {my ? 'တာဝန်ခံ' : 'Reviewer'}: {person(item.reviewer)}
      </p>
      <ul>
        {Object.entries(item.followups).map(([farm, reply]) => (
          <li key={farm}>
            {farm}: {reasonText(reply.status, my)}
            {reply.evidence ? ` · ${reply.evidence}` : ''}
          </li>
        ))}
      </ul>
      <details>
        <summary>{my ? 'ဖြစ်စဉ်' : 'Timeline'}</summary>
        <ul className="aq-admin-list">
          {item.timeline.map((row, index) => (
            <li key={`${row.at}-${index}`}>
              {timeText(row.at, my)} · {reasonText(row.event, my)} · {person(row.actor)}
              {row.note ? ` · ${row.note}` : ''}
            </li>
          ))}
        </ul>
      </details>
      {item.status === 'open' ? (
        <p>
          {item.reviewer === board.me
            ? item.kind.startsWith('low_water')
              ? my
                ? 'လယ်ယာမှ လက်ဖြင့်တိုင်းထားသော ရေအမှတ်အသစ် ကောင်းမှသာ ပိတ်နိုင်သည်။'
                : 'You can close this after the farm sends a new hand measurement that is no longer low.'
              : my
                ? 'အာရုံခံကိရိယာတိုင်းမှ တိုင်းတာချက်အသစ် ကောင်းမွန်စွာ ရောက်မှသာ ပိတ်နိုင်သည်။'
                : 'You can close this after every sensor sends a new, normal reading.'
            : my
              ? `${person(item.reviewer)} သာ ပိတ်နိုင်သည်။ သင်လွှဲယူလိုလျှင် တာဝန်ခံတွင် သင့်အမည်ကို ရွေးပြီး အကြောင်းရင်း ရေးပါ။`
              : `Only ${person(item.reviewer)} can close this. To take it over, choose your name as reviewer and write why.`}
        </p>
      ) : null}
      {item.status === 'open' ? (
        <div className="aq-admin-form">
          <label>
            {reviewer === item.reviewer ? (my ? 'မည်သို့ ဖြေရှင်းခဲ့သနည်း' : 'What was done') : my ? 'ပြောင်းရသည့် အကြောင်းရင်း' : 'Why the reviewer changes'}
            <input className="ops-input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <ReviewerSelect value={reviewer} options={board.reviewers} onChange={setReviewer} />
          {reviewer !== item.reviewer ? (
            <button
              type="button"
              className="wb-button"
              disabled={busy || !text}
              onClick={() =>
                void run(() => assignIncident(item.id, reviewer, item.revision, text), my ? 'တာဝန်ခံ ပြောင်းပြီး' : 'Reviewer changed', onChanged)
              }
            >
              {my ? 'တာဝန်ခံ ပြောင်းရန်' : 'Change reviewer'}
            </button>
          ) : item.reviewer === board.me ? (
            <button
              type="button"
              className="wb-button"
              disabled={busy || !text}
              onClick={() => void run(() => resolveIncident(item.id, text), my ? 'အမှုပိတ်ပြီး' : 'Case closed', onChanged)}
            >
              {my ? 'တိုင်းတာချက်စစ်ပြီး ပိတ်ရန်' : 'Check readings and close'}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export function IncidentsView() {
  const my = useLang() === 'my';
  const state = useLoaded(getIncidents);
  const act = useAction(my);
  const board = state.data;
  return (
    <section>
      <LoadState title={my ? 'လယ်ကွင်း အမှုများ' : 'Field cases'} state={state} />
      {act.message ? <p role="status">{act.message}</p> : null}
      {board ? (
        <>
          <h3>{my ? 'ယခု သတိပေးချက်များ' : 'Current alerts'}</h3>
          {board.signals.length ? (
            <ul className="aq-admin-list">
              {board.signals.map((signal) => (
                <SignalRow key={signal.id} signal={signal} board={board} act={act} onChanged={state.reload} />
              ))}
            </ul>
          ) : (
            <p>{my ? 'သတိပေးချက် မရှိပါ' : 'No alerts now'}</p>
          )}
          <h3>{my ? 'အမှုများ' : 'Cases'}</h3>
          {board.cases.length ? (
            <ul className="aq-admin-list">
              {board.cases.map((item) => (
                <CaseRow key={`${item.id}-${item.revision}`} item={item} board={board} act={act} onChanged={state.reload} />
              ))}
            </ul>
          ) : (
            <p>{my ? 'အမှု မရှိသေးပါ' : 'No cases yet'}</p>
          )}
        </>
      ) : null}
    </section>
  );
}
