export interface PackNotice {
  complete: boolean;
  coverage: string;
  example: boolean;
  parcel: string;
  from: string | null;
  to: string | null;
  sections: { name: string; rows: number; voided: number; failed: boolean }[];
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&amp;': '&' };

function cell(file: string, section: string, field: string): string | null {
  const html = new RegExp(`<tr><td>${section}</td><td>${field}</td><td>([^<]*)</td></tr>`).exec(file);
  if (html) return html[1].replace(/&(?:lt|gt|quot|#x27|amp);/g, (code) => ENTITIES[code]);
  const csv = new RegExp(`^${section},${field},(?:"((?:[^"]|"")*)"|([^\\r\\n]*))`, 'm').exec(file);
  return csv ? csv[1]?.replaceAll('""', '"') ?? csv[2] : null;
}

const known = (value: string | null) => (value === null || value === 'None' ? null : value);

export function packNotice(file: string): PackNotice | null {
  const coverage = cell(file, 'coverage', 'label');
  const sections = cell(file, 'coverage', 'sections');
  if (coverage === null || sections === null) return null;
  const read = JSON.parse(sections) as Record<string, { status: string; rows: number; voided: number }>;
  return {
    complete: cell(file, 'coverage', 'complete') === 'True',
    coverage,
    example: cell(file, 'shipment', 'example') === 'True',
    parcel: cell(file, 'scope', 'parcel') ?? '',
    from: known(cell(file, 'scope', 'from')),
    to: known(cell(file, 'scope', 'to')),
    sections: Object.entries(read).map(([name, row]) => ({ name, rows: row.rows, voided: row.voided, failed: row.status === 'failed' })),
  };
}

export async function everyRow<T>(read: (offset: number) => Promise<T[]>, size: number): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await read(rows.length);
    rows.push(...page);
    if (page.length < size) return rows;
  }
}
