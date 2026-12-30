export type BoundaryKind = 'example' | 'generated' | 'file' | 'drawn' | 'suggested' | 'reviewed';

const LABEL: Record<BoundaryKind, [en: string, my: string]> = {
  example: ['Example outline, not a real farm', 'နမူနာ နယ်နိမိတ်၊ တကယ့်လယ် မဟုတ်ပါ'],
  generated: ['Generated outline, not a field boundary', 'စနစ်က ဖန်တီးထားသော ပုံစံ၊ လယ်နယ်နိမိတ် မဟုတ်ပါ'],
  file: ['Outline from your file, not reviewed', 'သင့်ဖိုင်မှ နယ်နိမိတ်၊ မစစ်ဆေးရသေးပါ'],
  drawn: ['Drawn on the map, not reviewed', 'မြေပုံပေါ်တွင် ဆွဲထားသည်၊ မစစ်ဆေးရသေးပါ'],
  suggested: ['Suggested by OpenStreetMap, not reviewed', 'OpenStreetMap မှ အကြံပြုထားသည်၊ မစစ်ဆေးရသေးပါ'],
  reviewed: ['Reviewed outline', 'စစ်ဆေးပြီးသော နယ်နိမိတ်'],
};

export function boundaryLabel(kind: BoundaryKind, my: boolean): string {
  return LABEL[kind][my ? 1 : 0];
}
