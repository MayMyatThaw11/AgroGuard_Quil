import { useLang } from '../../lib/i18n.ts';
import { headline, type AttentionView, type LoadName } from './attention.ts';
import { timeText } from './adminText.ts';
import { useAttention } from './useAttention.ts';

const LOADS: Record<LoadName, [en: string, my: string]> = {
  recovery: ['Service checks', 'ဝန်ဆောင်မှု စစ်ဆေးချက်'],
  cases: ['Field cases', 'လယ်ကွင်း အမှုများ'],
  farms: ['The farm list', 'လယ်ယာစာရင်း'],
  floods: ['Flood outlooks', 'ရေကြီးနိုင်ခြေ'],
};

export function AttentionPanel({ onOpen }: { onOpen: (view: AttentionView) => void }) {
  const my = useLang() === 'my';
  const { rows, waiting, noOutlook, failed, checkedAt, ready, reload } = useAttention(my, true);
  return (
    <section>
      <div className="aq-admin-head">
        <h2>{ready ? headline(rows.length, failed, my) : my ? 'စစ်ဆေးနေသည်…' : 'Checking…'}</h2>
        <button type="button" className="wb-button" onClick={reload} disabled={!ready}>
          {my ? 'ပြန်ဖွင့်ရန်' : 'Refresh'}
        </button>
      </div>
      {failed.length ? (
        <p role="alert">
          {failed.map((name) => LOADS[name][my ? 1 : 0]).join(', ')}
          {my ? ' မဖွင့်နိုင်ပါ။ ပြဿနာ ရှိနိုင်သေးသည်။ အင်တာနက်ကို စစ်ပြီး ပြန်ဖွင့်ပါ။' : ' did not load, so there may be more. Check the connection and press Refresh.'}
        </p>
      ) : null}
      {checkedAt ? <p className="is-quiet">{my ? 'စစ်ဆေးချိန်' : 'Checked'} {timeText(checkedAt, my)}</p> : null}
      <ul className="aq-admin-jobs">
        {rows.map((row) => (
          <li key={row.id} data-tone={row.tone} data-row={row.id}>
            <div>
              <h3>{row.title}</h3>
              <p className="is-quiet">
                {[row.farms.join(', '), row.people, row.since === undefined ? null : row.since ? `${my ? 'စတင်ချိန်' : 'since'} ${timeText(row.since, my)}` : my ? 'စတင်ချိန် မသိရပါ' : 'start time not known']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <p>
                <strong>{row.turn}:</strong> {row.next}
              </p>
            </div>
            <button type="button" className="wb-button is-primary" onClick={() => onOpen(row.view)}>
              {row.action}
            </button>
          </li>
        ))}
      </ul>
      {noOutlook.length ? (
        <p className="is-quiet">
          {my ? `ရေကြီးနိုင်ခြေ မသိရသေးသော လယ်ယာ: ${noOutlook.join('၊ ')}။ အန္တရာယ် မရှိဟု မဆိုလိုပါ။` : `No flood outlook for ${noOutlook.join(', ')}. This does not mean they are safe.`}
        </p>
      ) : null}
      {waiting ? (
        <p className="is-quiet">
          {my ? `လယ်ယာ၏ အဖြေကို စောင့်နေသော အမှု ${waiting} ခု ရှိသည်။ ` : waiting === 1 ? '1 case is waiting for a farm to reply. ' : `${waiting} cases are waiting for a farm to reply. `}
          <button type="button" className="aq-admin-link" onClick={() => onOpen('cases')}>
            {my ? 'အမှုများ ကြည့်ရန်' : 'See the cases'}
          </button>
        </p>
      ) : null}
    </section>
  );
}
