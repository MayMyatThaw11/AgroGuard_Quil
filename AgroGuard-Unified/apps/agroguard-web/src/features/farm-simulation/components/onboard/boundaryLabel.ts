import type { BoundaryState } from '../../data/ops/types.ts';

export type BoundaryKind = 'recorded' | 'example' | 'generated' | 'file' | 'drawn' | 'suggested' | 'reviewed';

const LABEL: Record<BoundaryKind, [en: string, my: string]> = {
  example: ['Example outline, not a real farm', 'နမူနာ နယ်နိမိတ်၊ တကယ့်လယ် မဟုတ်ပါ'],
  generated: ['Generated outline, not a field boundary', 'စနစ်က ဖန်တီးထားသော ပုံစံ၊ လယ်နယ်နိမိတ် မဟုတ်ပါ'],
  recorded: ['Outline given by the farm, not reviewed', 'လယ်ယာမှ ပေးထားသော နယ်နိမိတ်၊ မစစ်ဆေးရသေးပါ'],
  file: ['Outline from your file, not reviewed', 'သင့်ဖိုင်မှ နယ်နိမိတ်၊ မစစ်ဆေးရသေးပါ'],
  drawn: ['Drawn on the map, not reviewed', 'မြေပုံပေါ်တွင် ဆွဲထားသည်၊ မစစ်ဆေးရသေးပါ'],
  suggested: ['Suggested by OpenStreetMap, not reviewed', 'OpenStreetMap မှ အကြံပြုထားသည်၊ မစစ်ဆေးရသေးပါ'],
  reviewed: ['Reviewed outline', 'စစ်ဆေးပြီးသော နယ်နိမိတ်'],
};

export function boundaryLabel(kind: BoundaryKind, my: boolean): string {
  return LABEL[kind][my ? 1 : 0];
}

const AREA_SOURCE = {
  boundary: ['Area measured from the outline', 'ဧရိယာကို နယ်နိမိတ်ပုံစံမှ တိုင်းထားသည်'],
  stated: ['Area stated by the farm', 'ဧရိယာကို လယ်ယာမှ ပြောထားသည်'],
  none: ['Area not known', 'ဧရိယာ မသိရသေးပါ'],
};

export function areaNote(state: BoundaryState, my: boolean): string {
  const area = AREA_SOURCE[state.area_source ?? 'none'][my ? 1 : 0];
  const outline =
    state.state === 'no_boundary'
      ? my
        ? 'နယ်နိမိတ် မှတ်တမ်းမရှိပါ'
        : 'No outline recorded'
      : boundaryLabel(state.state === 'reviewed' ? 'reviewed' : state.origin === 'farm' ? 'recorded' : 'suggested', my);
  return my ? `${area}။ ${outline}။` : `${area}. ${outline}.`;
}
