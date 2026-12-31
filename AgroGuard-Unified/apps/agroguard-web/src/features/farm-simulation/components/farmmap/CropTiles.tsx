import React, { useId } from 'react';
import { PRODUCE, type Produce } from '../../lib/farmmap/market.ts';
import { useT, type Key } from '../../lib/i18n.ts';
import { CropArt } from '../CropArt.tsx';

export const CropShot: React.FC<{ crop: Produce; size?: number }> = ({ crop, size = 64 }) => (
  <span className="aq-shot" data-crop={crop} aria-hidden="true"><CropArt crop={crop} size={size} /></span>
);

export const CropTiles: React.FC<{ value: Produce; crops?: readonly Produce[]; onPick: (crop: Produce) => void }> = ({ value, crops = PRODUCE, onPick }) => {
  const t = useT();
  const name = useId();
  return (
    <fieldset className="aq-crops">
      <legend>{t('farmMap.market.produce')}</legend>
      {crops.map((crop) => (
        <label key={crop} className="aq-crop">
          <input type="radio" name={name} value={crop} checked={crop === value} onChange={() => onPick(crop)} />
          <CropShot crop={crop} />
          <span>{t(`farmMap.produce.${crop}` as Key)}</span>
        </label>
      ))}
    </fieldset>
  );
};
