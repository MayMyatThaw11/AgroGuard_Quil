import type { LucideIcon } from 'lucide-react';

interface RoleTabsProps<T extends string> {
  label: string;
  value: T;
  items: readonly { value: T; label: string; icon: LucideIcon }[];
  onChange: (value: T) => void;
}

export function RoleTabs<T extends string>({ label, value, items, onChange }: RoleTabsProps<T>) {
  return (
    <div className="aq-role-tabs" role="tablist" aria-label={label}>
      {items.map(({ value: id, label: text, icon: Icon }) => (
        <button key={id} type="button" role="tab" aria-selected={id === value} onClick={() => { onChange(id); window.scrollTo({ top: 0 }); }}>
          <Icon size={22} aria-hidden="true" />
          <span>{text}</span>
        </button>
      ))}
    </div>
  );
}
