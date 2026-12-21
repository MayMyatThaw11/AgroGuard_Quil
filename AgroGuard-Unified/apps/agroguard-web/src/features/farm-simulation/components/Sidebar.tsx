import { useLang } from '../lib/i18n';
import React from 'react';
import { BookOpen, CalendarDays, FileCode, FlaskConical, Layers, NotebookText, Users, X } from 'lucide-react';
import type { ActivityDestination } from './ActivityBar';
import { INITIAL_AI_AGENTS } from '../lib/agents/agentSystem';
import type { ContractReport } from '../lib/useContractLint';
import { WIND_CEILING_MS } from '../lib/safety';

interface SidebarProps {
  destination: ActivityDestination;
  selection: string;
  onSelect: (value: string) => void;
  onClose: () => void;
  file: string;
  report: ContractReport;
  mcpValveOpen: boolean;
  onToggleValve: () => void;
  sluiceGateHeight: number;
  onChangeSluiceGate: (height: number) => void;
  droneSimulated: boolean;
  onDispatchDrone: () => void;
  windSpeedMs: number;
}

export function Sidebar({
  destination, selection, onSelect, onClose, file, report, mcpValveOpen, onToggleValve,
  sluiceGateHeight, onChangeSluiceGate, droneSimulated, onDispatchDrone, windSpeedMs,
}: SidebarProps) {
  const my = useLang() === 'my';
  const t = (en: string, mm: string) => my ? mm : en;
  const windBlocked = !Number.isFinite(windSpeedMs) || windSpeedMs > WIND_CEILING_MS;
  const item = (id: string, label: string, icon: React.ReactNode, detail?: string) => (
    <button key={id} className="wb-item" aria-pressed={selection === id} onClick={() => onSelect(id)}>
      {icon}<span>{label}{detail && <small>{detail}</small>}</span>
    </button>
  );
  return (
    <aside className="wb-menu" aria-label={t('Primary Sidebar', 'ဘေးမီနူး')}>
      <div className="wb-section">
        <h2>{{ explorer: t('Scenario', 'စမ်းသပ်မူကြမ်း'), workflows: t('Simulation', 'သရုပ်ပြ'), agents: t('Farm crew', 'စိုက်ခင်းအဖွဲ့'), tests: t('Diagnostics', 'စစ်ဆေးချက်များ'),
          knowledge: t('Field notes', 'ကွင်းဆင်းမှတ်စု'), agronomy: '', spatial: '', operations: '' }[destination]}</h2>
        <button className="wb-icon" onClick={onClose} aria-label={t('Close sidebar', 'ဘေးမီနူးပိတ်ရန်')}><X size={16} /></button>
      </div>
      {destination === 'explorer' && <>
        {item('', t('Scenario source', 'မူကြမ်းကုဒ်'), <FileCode size={17} />, file)}
        {item('boundary', t('Parcel reference', 'လယ်ကွက်ကိုးကားချက်'), <Layers size={17} />, t('Example geometry', 'နမူနာနယ်နိမိတ်'))}
        <p>{t('Changes to the script stay in this tab. Export a copy before reloading or changing presets.', 'ဤစာမျက်နှာတွင်သာ ပြင်ဆင်ချက်များရှိသည်။ ပြန်ဖွင့်ခြင်း သို့မဟုတ် နမူနာပြောင်းခြင်းမပြုမီ မိတ္တူထုတ်ပါ။')}</p>
        <button className="wb-button" onClick={() => onSelect('tests')}>{t('Review diagnostics', 'စစ်ဆေးချက်များ ကြည့်ရန်')}</button>
      </>}
      {destination === 'workflows' && <>
        {item('', t('Hybrid farming', 'ပေါင်းစပ်စိုက်ပျိုးရေး'), <Layers size={17} />)}
        {item('equipment', t('Equipment preview', 'စက်ပစ္စည်း အကြိုကြည့်ရန်'), <Layers size={17} />)}
        {item('calendar', t('Season calendar', 'ရာသီပြက္ခဒိန်'), <CalendarDays size={17} />)}
        {selection==="equipment" && <div className="wb-controls">
          <h3>{t('Virtual equipment', 'သရုပ်ပြစက်ပစ္စည်း')}</h3>
          <label>{t('Sluice gate', 'ရေတံခါး')} <b>{sluiceGateHeight} cm</b>
            <input type="range" min="0" max="100" value={sluiceGateHeight}
              onChange={event => onChangeSluiceGate(Number(event.target.value))} />
          </label>
          <button role="switch" aria-checked={mcpValveOpen} onClick={onToggleValve}>{t('Irrigation valve', 'ရေသွင်းအဆို့ရှင်')}</button>
          <button role="switch" aria-checked={droneSimulated && !windBlocked}
            disabled={windBlocked} onClick={onDispatchDrone}>{t('Drone simulation', 'ဒရုန်းသရုပ်ပြ')}</button>
          <p>{windBlocked ? t('Drone held by the example wind check.', 'လေတိုက်နှုန်းကြောင့် ဒရုန်းရပ်ထားသည်။') : t('Local preview only. No device commands are sent.', 'သရုပ်ပြသာဖြစ်သည်။ စက်သို့ အမိန့်မပို့ပါ။')}</p>
        </div>}
      </>}
      {destination === 'agents' && <>
        {item('', t('Alerts', 'သတိပေးချက်များ'), <Users size={17} />, INITIAL_AI_AGENTS.length + t(' crew members', ' ဦး'))}
        {INITIAL_AI_AGENTS.map(agent => item(agent.id, agent.name,
          <b className="wb-initials">{agent.avatarIcon}</b>, agent.mission))}
      </>}
      {destination === 'tests' && <>
        {item('', t('All findings', 'တွေ့ရှိချက်အားလုံး'), <FlaskConical size={17} />, report.label)}
        {item('ERROR', t('Errors', 'အမှားများ'), <strong>{report.status === 'ready' ? report.errors : '–'}</strong>)}
        {item('WARNING', t('Warnings', 'သတိပြုရန်'), <strong>{report.status === 'ready' ? report.warnings : '–'}</strong>)}
        <p>{t('Choose a finding to open that line in the editor.', 'မူကြမ်းပါ စာကြောင်းကို ကြည့်ရန် တွေ့ရှိချက်ကို ရွေးပါ။')}</p>
      </>}
      {destination === 'knowledge' && <>
        {item('', t('Regional records', 'ဒေသမှတ်တမ်း'), <BookOpen size={17} />)}
        {item('profile', t('Crop profile', 'သီးနှံအချက်အလက်'), <BookOpen size={17} />)}
        {item('standard', t('Standard & inputs', 'စံနှုန်းနှင့် သွင်းအားစု'), <NotebookText size={17} />)}
        {item('harvest', t('Harvest records', 'ရိတ်သိမ်းမှတ်တမ်း'), <CalendarDays size={17} />)}
      </>}
    </aside>
  );
}
