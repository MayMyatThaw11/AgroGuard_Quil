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
import { reasonText, timeText } from './adminText.ts';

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

function SignalRow({ signal, board, onChanged }: { signal: IncidentSignal; board: IncidentBoard; onChanged: () => void }) {
  const my = useLang() === 'my';
  const [reviewer, setReviewer] = useState(board.me);
  const { busy, message, run } = useAction(my);
  return (
    <li>
      <strong>{reasonText(signal.kind, my)}</strong>
      <p className="is-quiet">
        {signal.farms.map((farm) => farm.farm_id).join(', ')} · {timeText(signal.since, my)}
      </p>
      <div className="aq-admin-form">
        <ReviewerSelect value={reviewer} options={board.reviewers} onChange={setReviewer} />
        <button
          type="button"
          className="wb-button"
          disabled={busy}
          onClick={() => void run(() => openIncident(signal.id, reviewer), my ? 'အမှုဖွင့်ပြီး' : 'Case opened', onChanged)}
        >
          {my ? 'အမှုဖွင့်ပြီး လယ်ယာများကို အကြောင်းကြားရန်' : 'Open case and ask the farms'}
        </button>
      </div>
      {message ? <p role="status">{message}</p> : null}
    </li>
  );
}

function CaseRow({ item, board, onChanged }: { item: IncidentCase; board: IncidentBoard; onChanged: () => void }) {
  const my = useLang() === 'my';
  const [note, setNote] = useState('');
  const [reviewer, setReviewer] = useState(item.reviewer);
  const { busy, message, run } = useAction(my);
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
        <div className="aq-admin-form">
          <label>
            {my ? 'မှတ်ချက်' : 'Note'}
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
      {message ? <p role="status">{message}</p> : null}
    </li>
  );
}

export function IncidentsView() {
  const my = useLang() === 'my';
  const state = useLoaded(getIncidents);
  const board = state.data;
  return (
    <section>
      <LoadState title={my ? 'လယ်ကွင်း အမှုများ' : 'Field cases'} state={state} />
      {board ? (
        <>
          <h3>{my ? 'ယခု သတိပေးချက်များ' : 'Current alerts'}</h3>
          {board.signals.length ? (
            <ul className="aq-admin-list">
              {board.signals.map((signal) => (
                <SignalRow key={signal.id} signal={signal} board={board} onChanged={state.reload} />
              ))}
            </ul>
          ) : (
            <p>{my ? 'သတိပေးချက် မရှိပါ' : 'No alerts now'}</p>
          )}
          <h3>{my ? 'အမှုများ' : 'Cases'}</h3>
          {board.cases.length ? (
            <ul className="aq-admin-list">
              {board.cases.map((item) => (
                <CaseRow key={`${item.id}-${item.revision}`} item={item} board={board} onChanged={state.reload} />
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
