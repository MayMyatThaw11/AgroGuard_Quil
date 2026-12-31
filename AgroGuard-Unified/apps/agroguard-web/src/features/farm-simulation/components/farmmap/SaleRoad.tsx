import React from 'react';
import { Banknote, Check, HandCoins, Handshake, Search, Sprout, Tractor, Truck, UserCheck, Wheat, type LucideIcon } from 'lucide-react';
import { useLang } from '../../lib/i18n.ts';

export interface Stop {
  id: string;
  label: string;
  state: 'done' | 'next' | 'todo';
}

const ICON: Record<string, LucideIcon> = {
  profile: Tractor,
  list: Wheat,
  offer: Handshake,
  chosen: UserCheck,
  deliver: Truck,
  paid: Banknote,
  search: Search,
  ask: Sprout,
  select: UserCheck,
  receive: Truck,
};

export const SaleRoad: React.FC<{ label: string; stops: readonly Stop[] }> = ({ label, stops }) => {
  const my = useLang() === 'my';
  return (
    <div className="aq-road" data-stops={stops.length}>
      <ol aria-label={label}>
        {stops.map(({ id, label: name, state }) => {
          const Icon = state === 'done' ? Check : (ICON[id] ?? HandCoins);
          return (
            <li key={id} className={`is-${state}`} aria-current={state === 'next' ? 'step' : undefined}>
              <span className="aq-road-stop" aria-hidden="true">
                <Icon size={22} strokeWidth={2.2} />
              </span>
              <span className="aq-road-name">
                {name}
                {state === 'done' ? <span className="sr-only">{my ? ' ပြီးပြီ' : ', done'}</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
