import React, { useEffect, useState } from 'react';
import { request } from '../lib/api.ts';
import { useLang } from '../lib/i18n.ts';

type Member = { account: string; name: string; farm_id: string | null; revision: number; eligible: boolean };
type Change = {
  revision: number;
  actor: string;
  at: string;
  reason: string;
  previous: string | null;
  farm: string | null;
};
const path = '/api/v1/agriquill/admin/assignments';

export function AssignmentEditor() {
  const my = useLang() === 'my';
  const [members, setMembers] = useState<Member[]>([]);
  const [account, setAccount] = useState('');
  const [changes, setChanges] = useState<Change[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [farm, setFarm] = useState('');
  const [reason, setReason] = useState('');
  const member = members.find((r) => r.account === account);

  async function load() {
    setBusy(true);
    setMessage('');
    try {
      const result = await request<{ accounts: Member[] }>(path);
      setMembers(result.accounts);
      setAccount('');
      setReason('');
      setFarm('');
      if (!result.accounts.length) setMessage(my ? 'လယ်သမားအကောင့် မရှိပါ။' : 'No farmer accounts registered.');
    } catch {
      setMessage(my ? 'စာရင်းဖွင့်၍မရပါ။' : 'Could not refresh assignments.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    setChanges([]);
    if (!member) return;
    const controller = new AbortController();
    void request<{ changes: Change[] }>(path + '/' + member.account + '/history', { signal: controller.signal })
      .then((out) => {
        if (!controller.signal.aborted) setChanges(out.changes);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage(my ? 'မှတ်တမ်း မရပါ။' : 'History unavailable.');
      });
    return () => controller.abort();
  }, [member, my]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!member || busy || !reason.trim()) return;
    setBusy(true);
    const farm_id = farm.trim() || null;
    try {
      const result = await request<{ revision: number }>(path + '/' + member.account, {
        method: 'PUT',
        body: JSON.stringify({ farm_id, reason, expected_revision: member.revision }),
      });
      setMembers((rows) =>
        rows.map((r) =>
          r.account === member.account ? { ...r, farm_id, revision: result.revision, eligible: !!farm_id } : r
        )
      );
      setReason('');
      setMessage(my ? 'ပြင်ဆင်ပြီးပါပြီ။' : 'Assignment saved.');
    } catch {
      setMessage(
        my ? 'မသိမ်းရသေးပါ။ စာရင်းပြန်စစ်ပါ။' : 'Save not confirmed. Refresh and check the farm ID and revision.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-3">
      <button type="button" className="wb-button" onClick={load} disabled={busy}>
        {my ? 'လယ်ယာချိတ်ဆက်မှု' : 'Manage farm access'}
      </button>
      {members.length > 0 && (
        <form onSubmit={save}>
          <fieldset disabled={busy} className="grid gap-3 text-left text-sm">
            <label>
              {my ? 'လယ်သမား' : 'Farmer'}
              <select
                className="ops-input"
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  setFarm(members.find((m) => m.account === e.target.value)?.farm_id ?? '');
                  setReason('');
                  setMessage('');
                }}
              >
                <option value="">—</option>
                {members.map((row) => (
                  <option value={row.account} key={row.account}>
                    {row.name}
                  </option>
                ))}
              </select>
            </label>
            {member && (
              <>
                <p>
                  {member.eligible ? member.farm_id : my ? 'မချိတ်ရသေးပါ' : 'Unassigned'} · v{member.revision}
                </p>
                <label>
                  {my ? 'လယ်ယာအမှတ်' : 'Farm ID'}
                  <input className="ops-input" value={farm} maxLength={100} onChange={(e) => setFarm(e.target.value)} />
                </label>
                <label>
                  {my ? 'အကြောင်းပြချက်' : 'Reason for change'}
                  <input
                    className="ops-input"
                    value={reason}
                    required
                    maxLength={300}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <p>
                  {my
                    ? 'ဖုန်းရှိ မပို့ရသေးသော မှတ်တမ်းများကို ပြန်စစ်ရန်လိုပါမည်။'
                    : 'Pending entries from earlier assignments will need review.'}
                </p>
                <button
                  type="submit"
                  className="wb-button"
                  disabled={!reason.trim() || (farm.trim() || null) === member.farm_id}
                >
                  {farm.trim() ? (my ? 'ချိတ်ဆက်ရန်' : 'Assign farm') : my ? 'ချိတ်ဆက်မှုဖြုတ်ရန်' : 'Revoke access'}
                </button>
                <details>
                  <summary>{my ? 'မှတ်တမ်း' : 'Access history'}</summary>
                  {changes.map((row) => (
                    <p key={row.revision} className="my-2">
                      v{row.revision} · {row.previous ?? '—'} → {row.farm ?? '—'}
                      <br />
                      {row.actor} · {new Date(row.at).toLocaleString()}
                      <br />
                      {row.reason}
                    </p>
                  ))}
                </details>
              </>
            )}
          </fieldset>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
