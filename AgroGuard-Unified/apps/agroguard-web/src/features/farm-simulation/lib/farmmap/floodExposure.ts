export const assessment = {
  url: 'https://documents.worldbank.org/curated/en/646661467990966084/pdf/103631-WP-P157276-PUBLIC-PFLNA-Report-2016.pdf#page=52',
  sha256: '17238b5e5a75eb84802282347582a721cb550c5684d9157a857afd0e74f09c5d',
  table: 6,
  page: 52,
  period: '2015-07/2015-09',
};

export type Exposure = { damage: number; loss: number };
export const millionMMK: Readonly<Partial<Record<string, Exposure>>> = {
  Ayeyarwady: { damage: 7808.4, loss: 158348.8 },
  Bago: { damage: 23746.6, loss: 161318.4 },
  Chin: { damage: 6232.6, loss: 3282.7 },
  Kachin: { damage: 40.6, loss: 4329.6 },
  Kayah: { damage: 0.3, loss: 65.8 },
  Kayin: { damage: 10.3, loss: 49.6 },
  Magway: { damage: 708.2, loss: 30680.4 },
  Mandalay: { damage: 48, loss: 100940.2 },
  Mon: { damage: 229.2, loss: 329.4 },
  Naypyidaw: { damage: 0, loss: 0 },
  Rakhine: { damage: 11940.7, loss: 35691 },
  Sagaing: { damage: 4255.4, loss: 96506.1 },
  Shan: { damage: 187.5, loss: 2835.9 },
  Yangon: { damage: 6971.6, loss: 80642.3 },
};

export const largestLoss = Math.max(...Object.values(millionMMK).map(r => r?.loss ?? 0));
