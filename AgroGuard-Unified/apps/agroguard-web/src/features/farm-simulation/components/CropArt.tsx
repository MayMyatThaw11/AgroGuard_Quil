import React from 'react';

const images = import.meta.glob<string>('../assets/crops/*.webp', {
  eager: true,
  import: 'default',
});
const aliases: Record<string, string> = {
  'corn_(maize)': 'maize',
  'peanut_(groundnut)': 'groundnut',
  'pepper_/_chili': 'chili',
  oil_palm: 'palm',
  paddy: 'rice',
  rice_lowland: 'rice',
  rice_fish: 'rice',
  rice_shrimp: 'rice',
  coffee_robusta: 'coffee',
  shallot: 'onion',
  leafy_greens: 'veg',
  corn: 'maize',
  sweetcorn: 'maize',
  bean: 'beans',
  pulses: 'beans',
  peanut: 'groundnut',
  vegetables: 'veg',
  vegetables_mixed: 'veg',
  oilpalm: 'palm',
  chillies: 'chili',
  cotton_long_staple: 'cotton',
  cotton_mahlaing_5_6: 'cotton',
  cotton_wagyi: 'cotton',
  krishna_mung: 'green_gram',
  pelun: 'beans',
  tobacco_myanmar: 'tobacco',
  tobacco_virginia: 'tobacco',
  fruits: 'fruit',
  sugar_cane: 'sugarcane',
};
export function CropArt({ crop, size = 28 }: { crop: string; size?: number }) {
  const id = crop.trim().toLowerCase().replace(/[ -]+/g, '_');
  const key = images['../assets/crops/' + id + '.webp']
    ? id
    : (aliases[id] ?? (/beans?|peas?|pulses?/.test(id) ? 'beans' : id));
  const src = images['../assets/crops/' + key + '.webp'];
  return src ? (
    <img
      aria-hidden="true"
      alt=""
      src={src}
      width={size}
      height={size}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        verticalAlign: 'middle',
        flexShrink: 0,
        objectFit: 'contain',
      }}
    />
  ) : null;
}
