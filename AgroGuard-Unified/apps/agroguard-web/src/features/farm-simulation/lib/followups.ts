import { request } from './api.ts';

export const BLOCK_REASONS = {
  no_fuel: { en: 'No fuel', my: 'လောင်စာ မရှိ' },
  no_crew: { en: 'No workers', my: 'လုပ်သား မရှိ' },
  machine_broken: { en: 'Machine broken', my: 'စက် ပျက်နေ' },
  field_not_ready: { en: 'Field not ready', my: 'လယ်ကွက် အသင့်မဖြစ်သေး' },
  other: { en: 'Another reason', my: 'အခြားအကြောင်း' },
} as const;

export type BlockReason = keyof typeof BLOCK_REASONS;

export interface FollowupDraft {
  title: string;
  paddy_id: string | null;
  reason: BlockReason;
  note: string;
  reported_at: string;
}

export interface Followup extends FollowupDraft {
  id: string;
  farm_id: string;
  status: 'open' | 'done';
  reported_by: string;
  evidence: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
}

export const followupKey = (job: Pick<FollowupDraft, 'paddy_id' | 'title'>) => `${job.paddy_id ?? 'farm'}:${job.title}`;

const url = (farmId: string) => `/api/v1/agriquill/contracts/${encodeURIComponent(farmId)}/followups`;
const post = (path: string, body: unknown) =>
  request<Followup>(path, { method: 'POST', body: JSON.stringify(body) });

export const getFollowups = (farmId: string) => request<{ followups: Followup[] }>(url(farmId));
export const reportFollowup = (farmId: string, id: string, draft: FollowupDraft) => post(url(farmId), { id, ...draft });
export const resolveFollowup = (farmId: string, id: string, evidence: string) =>
  post(`${url(farmId)}/${encodeURIComponent(id)}/resolve`, { evidence });
