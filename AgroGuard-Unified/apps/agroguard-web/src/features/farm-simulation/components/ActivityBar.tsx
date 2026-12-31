import React from 'react';
import { ClipboardList, Ellipsis, HelpCircle, LogOut, PanelLeftClose, User } from 'lucide-react';
import { SignOutButton } from './SignOutButton.tsx';
import './activityBar.css';
import { activeSession } from '../lib/session';
import { useLang } from '../lib/i18n';
import { AssignmentEditor } from './AssignmentEditor.tsx';
import { FarmMark } from './FarmMark';

export type ActivityDestination =
  | 'operations'
  | 'agronomy'
  | 'explorer'
  | 'spatial'
  | 'workflows'
  | 'agents'
  | 'tests'
  | 'knowledge';

export interface ActivityBarProps {
  activeDestination: ActivityDestination;
  onSelectDestination: (dest: ActivityDestination) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  errorCount?: number;
  activityBarOpen?: boolean;
  onToggleActivityBar?: () => void;
  onOpenHelp?: () => void;
  onOpenSettings?: () => void;
  settingsActive?: boolean;
  onOpenAdmin?: () => void;
  adminActive?: boolean;
  farmMenu?: React.ReactNode;
}

const EVERYDAY: readonly string[] = ['operations', 'agents'];

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeDestination,
  onSelectDestination,
  sidebarOpen,
  onToggleSidebar,
  errorCount = 0,
  activityBarOpen = true,
  onToggleActivityBar,
  onOpenHelp,
  onOpenSettings,
  settingsActive = false,
  onOpenAdmin,
  adminActive = false,
  farmMenu
}) => {
  const account = React.useRef<HTMLDialogElement>(null);
  const [more, setMore] = React.useState(false);
  const session = activeSession();
  const my = useLang() === 'my';
  const labels = {
    operations: 'စိုက်ခင်းမြေပုံ', agronomy: 'စိုက်ပျိုးရေး', explorer: 'မူကြမ်း',
    workflows: 'လုပ်ငန်းစဉ်များ', agents: 'သတိပေးချက်', tests: 'စစ်ဆေးချက်များ', knowledge: 'ဒေသနှင့် မှတ်တမ်းများ',
  };
  const destinations: ReadonlyArray<{
    id: Exclude<ActivityDestination, 'spatial'>;
    label: string;
    description: string;
    badgeCount?: number;
  }> = [
    {
      id: 'operations',
      label: 'Farm map',
      description: 'Farm map: globe to field, live field operations, mixed farming, fleet monitor (⌘0)',
    },
    {
      id: 'agronomy',
      label: 'Crop tools',
      description: 'Conditions, irrigation scenarios and crop tools',
    },
    {
      id: 'explorer',
      label: 'Drafts',
      description: 'Scenario editor and example parcel',
      badgeCount: errorCount > 0 ? errorCount : undefined
    },
    {
      id: 'workflows',
      label: 'Work plans',
      description: 'Hybrid farming, water rehearsal, fleet and calendar',
    },
    {
      id: 'agents',
      label: 'Alerts',
      description: 'Water alerts, field evidence and farm proposals',
    },
    {
      id: 'tests',
      label: 'Checks',
      description: 'Draft diagnostics, model evidence and replay',
    },
    {
      id: 'knowledge',
      label: 'Records',
      description: 'Regional records, historical models and harvest lots',
    }
  ];

  const handleItemClick = (id: ActivityDestination) => {
    if (id === 'operations') return onSelectDestination(id);
    if (activeDestination === id) {
      // Selecting active item collapses or toggles sidebar
      onToggleSidebar();
    } else {
      onSelectDestination(id);
    }
  };

  const everyday = destinations.filter((dest) => EVERYDAY.includes(dest.id));
  const expert = destinations.filter((dest) => !EVERYDAY.includes(dest.id));
  const expertActive = !adminActive && expert.some((dest) => dest.id === activeDestination);
  const moreOpen = more || expertActive || settingsActive;
  const isIt = session?.workspace === 'it' && session.roles.includes('it');

  const moveFocus = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'));
    const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    const next = ({ ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[event.key];
    if (next === undefined) return;
    event.preventDefault();
    tabs[(next + tabs.length) % tabs.length].focus();
  };

  const tabList = (items: typeof destinations, label: string) => {
    const reachable = items.some((dest) => dest.id === activeDestination) ? activeDestination : items[0].id;
    return (
      <div className="aq-rail-group" role="tablist" aria-orientation="vertical" aria-label={label} onKeyDown={moveFocus}>
        {items.map((dest) => {
          const isSelected = activeDestination === dest.id && !adminActive;
          return (
            <button
              key={dest.id}
              type="button"
              role="tab"
              tabIndex={reachable === dest.id ? 0 : -1}
              aria-selected={isSelected}
              onClick={() => handleItemClick(dest.id)}
              className="aq-rail-item"
              title={my ? undefined : dest.description}
            >
              <FarmMark name={dest.id} />
              <span>{my ? labels[dest.id] : dest.label}</span>
              {dest.badgeCount ? <i role="img" aria-label={my ? 'ပြဿနာ ရှိသည်' : 'has a problem'} /> : null}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="aq-rail" data-open={activityBarOpen} aria-label={my ? 'လုပ်ငန်းရွေးရန်' : 'Activity Bar'} inert={!activityBarOpen}>
      {tabList(everyday, my ? 'နေ့စဉ်သုံး' : 'Everyday tools')}
      <div className="aq-rail-group">
        {isIt && (
          <button type="button" onClick={onOpenAdmin} className="aq-rail-item" aria-pressed={adminActive}>
            <ClipboardList size={22} aria-hidden="true" />
            <span>{my ? 'IT လုပ်ငန်းခွင်' : 'IT desk'}</span>
          </button>
        )}
        {farmMenu}
        <button type="button" onClick={() => account.current?.showModal()} aria-haspopup="dialog" className="aq-rail-item">
          <User size={22} aria-hidden="true" />
          <span>{my ? 'အကောင့်' : 'Account'}</span>
        </button>
        <dialog ref={account} className="aq-account" aria-labelledby="aq-session-title">
          <h2 id="aq-session-title">{my ? 'အကောင့်' : 'Account'}</h2>
          <strong>{session?.name || (my ? 'အမည်မရှိပါ' : 'No named session')}</strong>
          {session?.roles.length ? <p>{session.roles.join(' · ')}</p> : null}
          {session?.workspace==='it' && session.roles.includes('it') && <AssignmentEditor />}
          <form method="dialog">
            <button className="wb-button">{my ? 'ပိတ်ပါ' : 'Close'}</button>
          </form>
        </dialog>
        <button type="button" className="aq-rail-item" aria-expanded={moreOpen} aria-controls="aq-rail-more" onClick={() => setMore(!moreOpen)}>
          <Ellipsis size={22} aria-hidden="true" />
          <span>{my ? 'ကိရိယာ ပိုမို' : 'More tools'}</span>
          {!moreOpen && errorCount > 0 ? <i role="img" aria-label={my ? 'ပြဿနာ ရှိသည်' : 'has a problem'} /> : null}
        </button>
      </div>
      <div id="aq-rail-more" className="aq-rail-more" hidden={!moreOpen}>
        {tabList(expert, my ? 'ကိရိယာ ပိုမို' : 'More tools')}
        <div className="aq-rail-group">
          <button type="button" onClick={onOpenHelp} className="aq-rail-item">
            <HelpCircle size={22} aria-hidden="true" />
            <span>{my ? 'အကူအညီ' : 'Help'}</span>
          </button>
          <button type="button" onClick={onOpenSettings} className="aq-rail-item" aria-pressed={settingsActive}>
            <FarmMark name="settings" size={22} />
            <span>{my ? 'ဆက်တင်များ' : 'Settings'}</span>
          </button>
          {onToggleActivityBar && (
            <button type="button" onClick={onToggleActivityBar} className="aq-rail-item">
              <PanelLeftClose size={22} aria-hidden="true" />
              <span>{my ? 'မီနူး ဖျောက်ရန်' : 'Hide menu'}</span>
            </button>
          )}
        </div>
      </div>
      <div className="aq-rail-group aq-rail-end">
        <SignOutButton className="aq-rail-item" icon={<LogOut size={22} aria-hidden="true" />} />
      </div>
    </aside>
  );
};
