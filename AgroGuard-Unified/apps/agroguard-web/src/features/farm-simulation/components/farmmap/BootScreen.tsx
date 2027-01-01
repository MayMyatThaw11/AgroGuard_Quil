import React from 'react';
import { Check, RefreshCw, WifiOff } from 'lucide-react';
import { getFarmMap } from '../../lib/farmmap/farmMapData.ts';
import { useT } from '../../lib/i18n.ts';
import { AqButton } from '../aq/aqPrimitives.tsx';
import { AqProgress } from '../aq/aqLayout.tsx';
import { BootScene } from './BootScene.tsx';
import './bootScreen.css';

export type BootStep = 'style' | 'icons' | 'ready';

interface BootScreenProps {
  step: BootStep;
  failed: boolean;
}

export const BootScreen: React.FC<BootScreenProps> = ({ step, failed }) => {
  const t = useT();
  const steps: readonly (readonly [BootStep, string])[] = [
    ['style', t('farmMap.boot.style')],
    ['icons', t('farmMap.boot.icons')],
    ['ready', t('farmMap.boot.index', { n: getFarmMap().farms.length })],
  ];
  const index = steps.findIndex((s) => s[0] === step);
  const done = step === 'ready';
  return (
    <div className={`aq-fm-boot ${done ? 'is-leaving' : ''}`} role="status" aria-live="polite">
      <div className="aq-fm-boot-card">
        <BootScene progress={done ? 1 : index / (steps.length - 1)} still={failed} />
        <div className="aq-boot-body">
          <div>
            <h2 className="aq-title">{t('farmMap.title')}</h2>
            <p className="aq-meta">{t('farmMap.boot.lead')}</p>
          </div>
          {failed ? (
            <div className="aq-alert is-alert" role="alert">
              <WifiOff size={15} aria-hidden="true" />
              <div>
                <p className="aq-fm-boot-fail">{t('farmMap.boot.fail')}</p>
                <p className="aq-meta">{t('farmMap.boot.failHint')}</p>
                <AqButton variant="primary" onClick={() => window.location.reload()}>
                  <RefreshCw size={14} aria-hidden="true" />
                  {t('farmMap.common.tryAgain')}
                </AqButton>
              </div>
            </div>
          ) : (
            <>
              <AqProgress label={t('farmMap.boot.loading')} value={(index + 1) / steps.length} />
              <ul className="aq-fm-boot-steps">
                {steps.map(([key, label], j) => {
                  const complete = j < index || done;
                  return (
                    <li key={key} className={`${j <= index ? 'is-reached' : ''} ${complete ? 'is-done' : j === index ? 'is-current' : ''}`}>
                      <span className="aq-boot-mark" aria-hidden="true">
                        {complete ? <Check size={14} strokeWidth={3.5} /> : j === index ? <span className="aq-fm-spin" /> : null}
                      </span>
                      {label}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
