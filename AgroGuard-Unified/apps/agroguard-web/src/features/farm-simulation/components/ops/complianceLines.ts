import type { CrewTask } from '../../data/ops/types.ts';
import type { Certificate } from '../../lib/api.ts';

export type LineTone = 'green' | 'amber' | 'red' | 'none';

export interface ComplianceLine {
  tone: LineTone;
  word: string;
  text: string;
}

export interface Conversion {
  standard: string | null;
  qualifies: boolean | null;
  earliest: string | null;
  reason: string | null;
  anchor?: 'sowing' | 'harvest';
  clause?: string;
  status?: string;
}

type CertificateDue = Pick<Certificate, 'number' | 'due' | 'due_for' | 'days_left' | 'alert' | 'deadline_status'>;
type FormatDate = (iso: string) => string;

const STANDARD_NAME: Readonly<Record<string, string>> = {
  EU_2018_848: 'EU',
  USDA_NOP: 'NOP',
  ASEAN_ORGANIC_ASOA: 'ASOA',
};

export function certificateLine(cert: CertificateDue, my: boolean, formatDate: FormatDate): ComplianceLine {
  const { alert, days_left: days } = cert;
  const badge: Pick<ComplianceLine, 'tone' | 'word'> =
    alert === 'expired'
      ? { tone: 'red', word: my ? 'ကုန်ဆုံး' : 'Expired' }
      : alert === 'urgent'
        ? { tone: 'red', word: my ? 'အရေးကြီး' : 'Urgent' }
        : alert === 'due'
          ? { tone: 'amber', word: my ? 'သက်တမ်းတိုး' : 'Renew' }
          : { tone: 'green', word: my ? 'အကျုံးဝင်' : 'Valid' };
  const date = formatDate(cert.due);
  const due =
    cert.due_for === 'expiry'
      ? my
        ? `${date} တွင် ကုန်ဆုံးမည်`
        : `expires ${date}`
      : my
        ? `${date} မတိုင်မီ သက်တမ်းတိုးပါ`
        : `renew by ${date}`;
  const left =
    days < 0
      ? my
        ? `${-days} ရက် ကျော်ပြီ`
        : `${-days} days ago`
      : my
        ? `${days} ရက် ကျန်`
        : `${days} days left`;
  return { ...badge, text: [cert.number, due, left, cert.deadline_status].filter(Boolean).join(' · ') };
}

export function conversionLine(record: Conversion | null | undefined, my: boolean, formatDate: FormatDate): ComplianceLine {
  if (!record) {
    return {
      tone: 'none',
      word: my ? 'မရှိ' : 'None',
      text: my ? 'ဤကွက်အတွက် အော်ဂဲနစ် မှတ်တမ်း မရှိပါ' : 'No organic claim recorded for this plot',
    };
  }
  const badge: Pick<ComplianceLine, 'tone' | 'word'> =
    record.qualifies === true
      ? { tone: 'green', word: my ? 'ပြည့်မီ' : 'Meets' }
      : record.qualifies === false
        ? { tone: 'red', word: my ? 'မရသေး' : 'Not yet' }
        : { tone: 'amber', word: my ? 'မသိရ' : 'Unknown' };
  if (!record.anchor) {
    return {
      ...badge,
      text: my ? 'ဤစံနှုန်းအတွက် ကူးပြောင်းကာလ စည်းမျဉ်း မရှိပါ' : 'No conversion rule recorded for this standard',
    };
  }
  if (!record.earliest) {
    return {
      ...badge,
      text: my ? 'ကူးပြောင်းမှု စတင်သည့်ရက် မမှတ်ထားပါ' : 'No conversion start date recorded',
    };
  }
  const name = STANDARD_NAME[record.standard ?? ''] ?? record.standard ?? '';
  const date = formatDate(record.earliest);
  const sowing = record.anchor === 'sowing';
  const text = my
    ? `${name} အော်ဂဲနစ် ${sowing ? 'စိုက်ပျိုး' : 'ရိတ်သိမ်း'}နိုင်သည့်ရက် ${date} မှစ၍`
    : `${name}-organic ${record.anchor} from ${date}`;
  const unknown =
    record.qualifies === null
      ? my
        ? `${sowing ? 'စိုက်ရက်' : 'ရိတ်ရက်'} မရှိ၍ မစစ်ရသေးပါ`
        : `${record.anchor} date missing`
      : null;
  return { ...badge, text: [text, unknown, record.status === 'TO VERIFY' ? 'TO VERIFY' : null].filter(Boolean).join(' · ') };
}

export type NumberCheck = { state: 'checked' } | { state: 'held'; numbers: string[] } | { state: 'unchecked' };

const UNTRACED = /^UNTRACED_NUMBER:(.+?) in the text/;

export function numberCheck(task: Pick<CrewTask, 'numbers_checked' | 'blocked_reason'>): NumberCheck {
  if (task.numbers_checked === true) return { state: 'checked' };
  if (task.numbers_checked === undefined) return { state: 'unchecked' };
  const numbers = UNTRACED.exec(task.blocked_reason ?? '')?.[1].split(', ') ?? [];
  return { state: 'held', numbers };
}
