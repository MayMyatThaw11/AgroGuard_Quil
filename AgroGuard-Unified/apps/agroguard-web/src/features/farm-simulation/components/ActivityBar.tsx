import React from 'react';
import {User, HelpCircle, PanelLeftClose, ClipboardList} from 'lucide-react';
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
}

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
  adminActive = false
}) => {
  const account = React.useRef<HTMLDialogElement>(null);
  const session = activeSession();
  const my = useLang() === 'my';
  const labels = {
    operations: 'စိုက်ခင်းမြေပုံ', agronomy: 'စိုက်ပျိုးရေး', explorer: 'မူကြမ်း',
    workflows: 'လုပ်ငန်းစဉ်များ', agents: 'သတိပေးချက်များ', tests: 'စစ်ဆေးချက်များ', knowledge: 'ဒေသနှင့် မှတ်တမ်းများ',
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
      label: 'Agronomy',
      description: 'Conditions, irrigation scenarios and crop tools',
    },
    {
      id: 'explorer',
      label: 'Explorer',
      description: 'Scenario editor and example parcel',
      badgeCount: errorCount > 0 ? errorCount : undefined
    },
    {
      id: 'workflows',
      label: 'Workflows',
      description: 'Hybrid farming, water rehearsal, fleet and calendar',
    },
    {
      id: 'agents',
      label: 'Agents',
      description: 'Water alerts, field evidence and farm proposals',
    },
    {
      id: 'tests',
      label: 'Tests',
      description: 'Draft diagnostics, model evidence and replay',
    },
    {
      id: 'knowledge',
      label: 'Knowledge',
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

  return (
    <aside
      className={`bg-[var(--surface-sunken)] flex flex-col items-center justify-between py-2 select-none z-20 shrink-0 transition-all duration-300 ease-in-out overflow-hidden ${
        activityBarOpen
          ? 'w-12 opacity-100 border-r border-[var(--border-default)]'
          : 'w-0 opacity-0 pointer-events-none border-none p-0'
      }`}
      aria-label={my ? 'လုပ်ငန်းရွေးရန်' : 'Activity Bar'}
      inert={!activityBarOpen}
    >
      <div className="flex flex-col space-y-1 w-full" role="tablist" aria-orientation="vertical" onKeyDown={event=>{
        const tabs=Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'));
        const index=tabs.indexOf(document.activeElement as HTMLButtonElement);
        if(index<0)return;
        const next=({ArrowDown:index+1,ArrowUp:index-1,Home:0,End:tabs.length-1} as Record<string,number>)[event.key];
        if(next===undefined)return;
        event.preventDefault();
        tabs[(next+tabs.length)%tabs.length].focus();
      }}>
        {destinations.map((dest) => {
          const isSelected = activeDestination === dest.id;
          return (
            <button
              key={dest.id}
              type="button"
              role="tab"
              tabIndex={isSelected ? 0 : -1}
              aria-selected={isSelected}
              onClick={() => handleItemClick(dest.id)}
              className={`relative w-full h-10 flex items-center justify-center transition-colors group focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${
                isSelected
                  ? 'text-[var(--accent)] bg-[var(--surface-hover)] rounded-lg ring-1 ring-inset ring-[var(--border-strong)]'
                  : 'text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)]'
              }`}
              title={my ? labels[dest.id] : dest.label + " — " + dest.description}
              aria-label={my ? labels[dest.id] : dest.label}
            >
              <FarmMark name={dest.id} />
              {dest.badgeCount !== undefined && dest.badgeCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--status-error)] ring-2 ring-[var(--surface-sunken)]"
                  aria-label={`${dest.badgeCount} issue`}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom Auxiliary Actions: Account, Help, Settings, Collapse */}
      <div className="flex flex-col space-y-1 w-full items-center pt-2 border-t border-[var(--border-subtle)]">
        {session?.workspace === 'it' && session.roles.includes('it') && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className={`w-8 h-8 flex items-center justify-center rounded hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)] transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${adminActive ? 'text-[var(--accent)] bg-[var(--accent-subtle)]' : 'text-[var(--text-tertiary)]'}`}
            title={my ? 'IT လုပ်ငန်းခွင်' : 'IT desk'}
            aria-label={my ? 'IT လုပ်ငန်းခွင်' : 'IT desk'}
            aria-pressed={adminActive}
          >
            <ClipboardList className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => account.current?.showModal()}
          aria-haspopup="dialog"
          className="w-8 h-8 flex items-center justify-center rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)] transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
          title={my ? 'အကောင့်' : 'Account and operator profile'}
          aria-label={my ? 'အကောင့်' : 'Account'}
        >
          <User className="w-4 h-4" aria-hidden="true" />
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
        <button
          type="button"
          onClick={onOpenHelp}
          className="w-8 h-8 flex items-center justify-center rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)] transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
          title="Help & Architecture Tour"
          aria-label={my ? 'အကူအညီ' : 'Help'}
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className={`w-8 h-8 flex items-center justify-center rounded hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)] transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)] ${settingsActive ? 'text-[var(--accent)] bg-[var(--accent-subtle)]' : 'text-[var(--text-tertiary)]'}`}
          title="Paddy settings"
          aria-label={my ? 'ဆက်တင်များ' : 'Settings'}
          aria-pressed={settingsActive}
        >
          <FarmMark name="settings" size={21} />
        </button>

        {onToggleActivityBar && (
          <button
            type="button"
            onClick={onToggleActivityBar}
            className="w-8 h-8 flex items-center justify-center rounded text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-base)] transition focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]"
            title="Collapse Activity Bar (Hide Rail)"
            aria-label={my ? 'မီနူးပိတ်ရန်' : 'Collapse Activity Bar'}
          >
            <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  );
};
