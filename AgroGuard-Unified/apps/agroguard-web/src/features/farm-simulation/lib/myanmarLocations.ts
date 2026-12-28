export interface MyanmarTownship {
  id: string;
  name: string;
  my: string;
  lat: number;
  lon: number;
}

export interface MyanmarDivision {
  id: string;
  name: string;
  my: string;
  kind: 'region' | 'state' | 'union_territory';
  townships: readonly MyanmarTownship[];
}

export const MYANMAR_DIVISIONS: readonly MyanmarDivision[] = [
  {
    id: 'yangon',
    name: 'Yangon Region',
    my: 'ရန်ကုန်တိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'ygn-downtown', name: 'Yangon (Kyauktada / Downtown)', my: 'ရန်ကုန် (ကျောက်တံတား)', lat: 16.7745, lon: 96.1588 },
      { id: 'ygn-hmawbi', name: 'Hmawbi', my: 'မှော်ဘီ', lat: 17.1016, lon: 96.0468 },
      { id: 'ygn-hlegu', name: 'Hlegu', my: 'လှည်းကူး', lat: 17.0956, lon: 96.2194 },
      { id: 'ygn-taikkyi', name: 'Taikkyi', my: 'တိုက်ကြီး', lat: 17.3144, lon: 95.9636 },
      { id: 'ygn-thanlyin', name: 'Thanlyin', my: 'သန်လျင်', lat: 16.7689, lon: 96.2456 },
      { id: 'ygn-hlaingthaya', name: 'Hlaingthaya', my: 'လှိုင်သာယာ', lat: 16.8667, lon: 96.0667 },
      { id: 'ygn-insein', name: 'Insein', my: 'အင်းစိန်', lat: 16.8965, lon: 96.0985 },
      { id: 'ygn-mingaladon', name: 'Mingaladon', my: 'မင်္ဂလာဒုံ', lat: 16.9577, lon: 96.1367 },
      { id: 'ygn-twante', name: 'Twante', my: 'တွံတေး', lat: 16.7106, lon: 95.9286 },
      { id: 'ygn-kyauktan', name: 'Kyauktan', my: 'ကျောက်တန်း', lat: 16.6333, lon: 96.3167 },
      { id: 'ygn-khayan', name: 'Khayan', my: 'ခရမ်း', lat: 16.9053, lon: 96.5578 },
      { id: 'ygn-thongwa', name: 'Thongwa', my: 'သုံးခွ', lat: 16.7622, lon: 96.5256 },
    ],
  },
  {
    id: 'ayeyarwady',
    name: 'Ayeyarwady Region',
    my: 'ဧရာဝတီတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'ayy-pathein', name: 'Pathein', my: 'ပုသိမ်', lat: 16.7792, lon: 94.7321 },
      { id: 'ayy-hinthada', name: 'Hinthada', my: 'ဟင်္သာတ', lat: 17.6494, lon: 95.4571 },
      { id: 'ayy-maubin', name: 'Maubin', my: 'မအူပင်', lat: 16.7314, lon: 95.6544 },
      { id: 'ayy-myaungmya', name: 'Myaungmya', my: 'မြောင်းမြ', lat: 16.5889, lon: 94.9267 },
      { id: 'ayy-pyapon', name: 'Pyapon', my: 'ဖျာပုံ', lat: 16.2854, lon: 95.6788 },
      { id: 'ayy-bogale', name: 'Bogale', my: 'ဘိုကလေး', lat: 16.2942, lon: 95.3974 },
      { id: 'ayy-wakema', name: 'Wakema', my: 'ဝါးခယ်မ', lat: 16.6033, lon: 95.1828 },
      { id: 'ayy-danubyu', name: 'Danubyu', my: 'ဓနုဖြူ', lat: 17.2583, lon: 95.5861 },
      { id: 'ayy-nyaungdon', name: 'Nyaungdon', my: 'ညောင်တုန်း', lat: 17.0439, lon: 95.6361 },
      { id: 'ayy-kyonpyaw', name: 'Kyonpyaw', my: 'ကျုံပျော်', lat: 17.3000, lon: 95.2000 },
      { id: 'ayy-labutta', name: 'Labutta', my: 'လပွတ္တာ', lat: 16.1483, lon: 94.7608 },
      { id: 'ayy-pantanaw', name: 'Pantanaw', my: 'ပန်းတနော်', lat: 16.9794, lon: 95.4667 },
    ],
  },
  {
    id: 'bago',
    name: 'Bago Region',
    my: 'ပဲခူးတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'bgo-bago', name: 'Bago', my: 'ပဲခူး', lat: 17.3352, lon: 96.4814 },
      { id: 'bgo-pyay', name: 'Pyay', my: 'ပြည်', lat: 18.8246, lon: 95.2222 },
      { id: 'bgo-taungoo', name: 'Taungoo', my: 'တောင်ငူ', lat: 18.9429, lon: 96.4341 },
      { id: 'bgo-nyaunglebin', name: 'Nyaunglebin', my: 'ညောင်လေးပင်', lat: 17.9536, lon: 96.7225 },
      { id: 'bgo-daiku', name: 'Daik-U', my: 'ဒိုက်ဦး', lat: 17.7842, lon: 96.6656 },
      { id: 'bgo-waw', name: 'Waw', my: 'ဝေါ', lat: 17.4761, lon: 96.6789 },
      { id: 'bgo-thanatpin', name: 'Thanatpin', my: 'သနပ်ပင်', lat: 17.2878, lon: 96.5756 },
      { id: 'bgo-kawa', name: 'Kawa', my: 'ကဝ', lat: 17.0906, lon: 96.4628 },
      { id: 'bgo-letpadan', name: 'Letpadan', my: 'လက်ပံတန်း', lat: 17.7867, lon: 95.7508 },
      { id: 'bgo-gyobingauk', name: 'Gyobingauk', my: 'ကြို့ပင်ကောက်', lat: 18.2278, lon: 95.6500 },
      { id: 'bgo-paungde', name: 'Paungde', my: 'ပေါင်းတည်', lat: 18.4917, lon: 95.5056 },
    ],
  },
  {
    id: 'mandalay',
    name: 'Mandalay Region',
    my: 'မန္တလေးတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'mdy-mandalay', name: 'Mandalay', my: 'မန္တလေး', lat: 21.9588, lon: 96.0891 },
      { id: 'mdy-pyinoolwin', name: 'Pyin Oo Lwin', my: 'ပြင်ဦးလွင်', lat: 22.0350, lon: 96.4568 },
      { id: 'mdy-kyaukse', name: 'Kyaukse', my: 'ကျောက်ဆည်', lat: 21.6056, lon: 96.1351 },
      { id: 'mdy-meiktila', name: 'Meiktila', my: 'မိတ္ထီလာ', lat: 20.8778, lon: 95.8584 },
      { id: 'mdy-myingyan', name: 'Myingyan', my: 'မြင်းခြံ', lat: 21.4600, lon: 95.3884 },
      { id: 'mdy-nyaungu', name: 'Nyaung-U (Bagan)', my: 'ညောင်ဦး (ပုဂံ)', lat: 21.1980, lon: 94.9094 },
      { id: 'mdy-yamethin', name: 'Yamethin', my: 'ရမည်းသင်း', lat: 20.4319, lon: 96.1388 },
      { id: 'mdy-pyawbwe', name: 'Pyawbwe', my: 'ပျော်ဘွယ်', lat: 20.5944, lon: 96.0500 },
      { id: 'mdy-sintgaing', name: 'Sintgaing', my: 'စဉ့်ကိုင်', lat: 21.7333, lon: 96.1167 },
      { id: 'mdy-madaya', name: 'Madaya', my: 'မတ္တရာ', lat: 22.2100, lon: 96.1128 },
    ],
  },
  {
    id: 'sagaing',
    name: 'Sagaing Region',
    my: 'စစ်ကိုင်းတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'sgg-monywa', name: 'Monywa', my: 'မုံရွာ', lat: 22.1086, lon: 95.1358 },
      { id: 'sgg-sagaing', name: 'Sagaing', my: 'စစ်ကိုင်း', lat: 21.8787, lon: 95.9797 },
      { id: 'sgg-shwebo', name: 'Shwebo', my: 'ရွှေဘို', lat: 22.5693, lon: 95.6982 },
      { id: 'sgg-kalay', name: 'Kalay', my: 'ကလေး', lat: 23.1888, lon: 94.0512 },
      { id: 'sgg-katha', name: 'Katha', my: 'ကသာ', lat: 24.1821, lon: 96.3306 },
      { id: 'sgg-wetlet', name: 'Wetlet', my: 'ဝက်လက်', lat: 22.3717, lon: 95.7889 },
      { id: 'sgg-yeu', name: 'Ye-U', my: 'ရေဦး', lat: 22.7756, lon: 95.4258 },
      { id: 'sgg-kanbalu', name: 'Kanbalu', my: 'ကန့်ဘလူ', lat: 23.2044, lon: 95.5161 },
      { id: 'sgg-myinmu', name: 'Myinmu', my: 'မြင်းမူ', lat: 21.9333, lon: 95.5833 },
    ],
  },
  {
    id: 'magway',
    name: 'Magway Region',
    my: 'မကွေးတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'mgw-magway', name: 'Magway', my: 'မကွေး', lat: 20.1496, lon: 94.9325 },
      { id: 'mgw-pakokku', name: 'Pakokku', my: 'ပခုက္ကူ', lat: 21.3349, lon: 95.0844 },
      { id: 'mgw-minbu', name: 'Minbu', my: 'မင်းဘူး', lat: 20.1789, lon: 94.8764 },
      { id: 'mgw-thayet', name: 'Thayet', my: 'သရက်', lat: 19.3208, lon: 95.1828 },
      { id: 'mgw-aunglan', name: 'Aunglan', my: 'အောင်လံ', lat: 19.3653, lon: 95.2194 },
      { id: 'mgw-taungdwingyi', name: 'Taungdwingyi', my: 'တောင်တွင်းကြီး', lat: 20.0065, lon: 95.5453 },
      { id: 'mgw-yenangyaung', name: 'Yenangyaung', my: 'ရေနံချောင်း', lat: 20.4650, lon: 94.8712 },
      { id: 'mgw-pwintbyu', name: 'Pwintbyu', my: 'ပွင့်ဖြူ', lat: 20.3667, lon: 94.6667 },
      { id: 'mgw-salin', name: 'Salin', my: 'စလင်း', lat: 20.5761, lon: 94.6522 },
    ],
  },
  {
    id: 'tanintharyi',
    name: 'Tanintharyi Region',
    my: 'တနင်္သာရီတိုင်းဒေသကြီး',
    kind: 'region',
    townships: [
      { id: 'tni-dawei', name: 'Dawei', my: 'ထားဝယ်', lat: 14.0823, lon: 98.1915 },
      { id: 'tni-myeik', name: 'Myeik', my: 'မြိတ်', lat: 12.4395, lon: 98.6003 },
      { id: 'tni-kawthaung', name: 'Kawthaung', my: 'ကော့သောင်း', lat: 9.9825, lon: 98.5503 },
      { id: 'tni-yebyu', name: 'Yebyu', my: 'ရေဖြူ', lat: 14.2333, lon: 98.2000 },
      { id: 'tni-palaw', name: 'Palaw', my: 'ပုလော', lat: 12.9744, lon: 98.6458 },
    ],
  },
  {
    id: 'naypyidaw',
    name: 'Naypyidaw Union Territory',
    my: 'နေပြည်တော် ပြည်ထောင်စုနယ်မြေ',
    kind: 'union_territory',
    townships: [
      { id: 'npw-pyinmana', name: 'Pyinmana', my: 'ပျဉ်းမနား', lat: 19.7381, lon: 96.2074 },
      { id: 'npw-lewe', name: 'Lewe', my: 'လယ်ဝေး', lat: 19.6347, lon: 96.1086 },
      { id: 'npw-tatkon', name: 'Tatkon', my: 'တပ်ကုန်း', lat: 20.1306, lon: 96.2044 },
      { id: 'npw-zabuthiri', name: 'Zabuthiri', my: 'ဇမ္ဗူသီရိ', lat: 19.7475, lon: 96.1150 },
      { id: 'npw-zeyathiri', name: 'Zeyathiri', my: 'ဇေယျာသီရိ', lat: 19.8350, lon: 96.2700 },
      { id: 'npw-ottarathiri', name: 'Ottarathiri', my: 'ဥတ္တရသီရိ', lat: 19.8600, lon: 96.1200 },
    ],
  },
  {
    id: 'shan',
    name: 'Shan State',
    my: 'ရှမ်းပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'shn-taunggyi', name: 'Taunggyi', my: 'တောင်ကြီး', lat: 20.7892, lon: 97.0378 },
      { id: 'shn-aungban', name: 'Aungban', my: 'အောင်ပန်း', lat: 20.6625, lon: 96.6336 },
      { id: 'shn-kalaw', name: 'Kalaw', my: 'ကလော', lat: 20.6317, lon: 96.5653 },
      { id: 'shn-nyaungshwe', name: 'Nyaungshwe (Inle)', my: 'ညောင်ရွှေ (အင်းလေး)', lat: 20.6606, lon: 96.9333 },
      { id: 'shn-lashio', name: 'Lashio', my: 'လားရှိုး', lat: 22.9359, lon: 97.7498 },
      { id: 'shn-muse', name: 'Muse', my: 'မူဆယ်', lat: 23.9889, lon: 97.9014 },
      { id: 'shn-kengtung', name: 'Kengtung', my: 'ကျိုင်းတုံ', lat: 21.2917, lon: 99.6083 },
      { id: 'shn-hsipaw', name: 'Hsipaw', my: 'သီပေါ', lat: 22.6239, lon: 97.3000 },
      { id: 'shn-pindaya', name: 'Pindaya', my: 'ပင်းတယ', lat: 20.9439, lon: 96.6639 },
      { id: 'shn-tachileik', name: 'Tachileik', my: 'တာချီလိတ်', lat: 20.4475, lon: 99.8808 },
    ],
  },
  {
    id: 'mon',
    name: 'Mon State',
    my: 'မွန်ပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'mon-mawlamyine', name: 'Mawlamyine', my: 'မော်လမြိုင်', lat: 16.4905, lon: 97.6283 },
      { id: 'mon-thaton', name: 'Thaton', my: 'သထုံ', lat: 16.9206, lon: 97.3714 },
      { id: 'mon-mudon', name: 'Mudon', my: 'မုဒုံ', lat: 16.2578, lon: 97.7264 },
      { id: 'mon-thanbyuzayat', name: 'Thanbyuzayat', my: 'သံဖြူဇရပ်', lat: 15.9667, lon: 97.7333 },
      { id: 'mon-ye', name: 'Ye', my: 'ရေး', lat: 15.2467, lon: 97.8556 },
      { id: 'mon-kyaikto', name: 'Kyaikto', my: 'ကျိုက်ထို', lat: 17.3086, lon: 97.0117 },
      { id: 'mon-paung', name: 'Paung', my: 'ပေါင်', lat: 16.6256, lon: 97.4606 },
    ],
  },
  {
    id: 'kayin',
    name: 'Kayin State',
    my: 'ကရင်ပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'kyn-hpaan', name: 'Hpa-An', my: 'ဘားအံ', lat: 16.8895, lon: 97.6348 },
      { id: 'kyn-myawaddy', name: 'Myawaddy', my: 'မြဝတီ', lat: 16.6878, lon: 98.5083 },
      { id: 'kyn-kawkareik', name: 'Kawkareik', my: 'ကော့ကရိတ်', lat: 16.5556, lon: 98.2400 },
      { id: 'kyn-hlaingbwe', name: 'Hlaingbwe', my: 'လှိုင်းဘွဲ့', lat: 17.1200, lon: 97.8200 },
      { id: 'kyn-thandaunggyi', name: 'Thandaunggyi', my: 'သံတောင်ကြီး', lat: 19.0750, lon: 96.6783 },
    ],
  },
  {
    id: 'kachin',
    name: 'Kachin State',
    my: 'ကချင်ပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'kcn-myitkyina', name: 'Myitkyina', my: 'မြစ်ကြီးနား', lat: 25.3833, lon: 97.4000 },
      { id: 'kcn-bhamo', name: 'Bhamo', my: 'ဗန်းမော်', lat: 24.2526, lon: 97.2336 },
      { id: 'kcn-mohnyin', name: 'Mohnyin', my: 'မိုးညှင်း', lat: 24.7833, lon: 96.3667 },
      { id: 'kcn-mogaung', name: 'Mogaung', my: 'မိုးကောင်း', lat: 25.3000, lon: 96.9333 },
      { id: 'kcn-waingmaw', name: 'Waingmaw', my: 'ဝိုင်းမော်', lat: 25.3500, lon: 97.4333 },
      { id: 'kcn-putao', name: 'Putao', my: 'ပူတာအို', lat: 27.3333, lon: 97.4167 },
    ],
  },
  {
    id: 'kayah',
    name: 'Kayah State',
    my: 'ကယားပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'kyh-loikaw', name: 'Loikaw', my: 'လွိုင်ကော်', lat: 19.6742, lon: 97.2094 },
      { id: 'kyh-demoso', name: 'Demoso', my: 'ဒီးမော့ဆို', lat: 19.5417, lon: 97.1583 },
      { id: 'kyh-hpruso', name: 'Hpruso', my: 'ဖရူဆို', lat: 19.4167, lon: 97.1250 },
      { id: 'kyh-bawlakhe', name: 'Bawlakhe', my: 'ဘော်လခဲ', lat: 19.1750, lon: 97.3417 },
    ],
  },
  {
    id: 'chin',
    name: 'Chin State',
    my: 'ချင်းပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'chn-hakha', name: 'Hakha', my: 'ဟားခါး', lat: 22.6445, lon: 93.6108 },
      { id: 'chn-falam', name: 'Falam', my: 'ဖလမ်း', lat: 22.9134, lon: 93.6778 },
      { id: 'chn-tedim', name: 'Tedim', my: 'တီးတိန်', lat: 23.3667, lon: 93.6500 },
      { id: 'chn-mindat', name: 'Mindat', my: 'မင်းတပ်', lat: 21.3728, lon: 93.9806 },
      { id: 'chn-matupi', name: 'Matupi', my: 'မတူပီ', lat: 21.6000, lon: 93.4333 },
    ],
  },
  {
    id: 'rakhine',
    name: 'Rakhine State',
    my: 'ရခိုင်ပြည်နယ်',
    kind: 'state',
    townships: [
      { id: 'rkn-sittwe', name: 'Sittwe', my: 'စစ်တွေ', lat: 20.1462, lon: 92.8984 },
      { id: 'rkn-kyaukphyu', name: 'Kyaukphyu', my: 'ကျောက်ဖြူ', lat: 19.4361, lon: 93.5508 },
      { id: 'rkn-thandwe', name: 'Thandwe', my: 'သံတွဲ', lat: 18.4622, lon: 94.3664 },
      { id: 'rkn-taungup', name: 'Taungup', my: 'တောင်ကုတ်', lat: 18.8500, lon: 94.2333 },
      { id: 'rkn-mrauku', name: 'Mrauk-U', my: 'မြောက်ဦး', lat: 20.5964, lon: 93.1939 },
      { id: 'rkn-kyauktaw', name: 'Kyauktaw', my: 'ကျောက်တော်', lat: 20.8428, lon: 92.9722 },
    ],
  },
];

export interface ResolvedTownship {
  division: MyanmarDivision;
  township: MyanmarTownship;
}

export function allTownships(): ResolvedTownship[] {
  return MYANMAR_DIVISIONS.flatMap((division) =>
    division.townships.map((township) => ({ division, township }))
  );
}

export function findTownships(query: string, limit = 8): ResolvedTownship[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return allTownships()
    .filter(
      ({ division, township }) =>
        township.name.toLowerCase().includes(q) ||
        township.my.includes(query.trim()) ||
        division.name.toLowerCase().includes(q) ||
        division.my.includes(query.trim())
    )
    .slice(0, limit);
}

export function nearestTownship(lat: number, lon: number): ResolvedTownship {
  let best = allTownships()[0];
  let bestDist = Infinity;
  for (const entry of allTownships()) {
    const dLat = entry.township.lat - lat;
    const dLon = entry.township.lon - lon;
    const d = dLat * dLat + dLon * dLon;
    if (d < bestDist) {
      bestDist = d;
      best = entry;
    }
  }
  return best;
}

export function googleMapsUrl(lat: number, lon: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(5)},${lon.toFixed(5)}`;
}

export function googleMapsEmbedUrl(lat: number, lon: number): string {
  return `https://maps.google.com/maps?q=${lat.toFixed(5)},${lon.toFixed(5)}&z=13&output=embed`;
}
