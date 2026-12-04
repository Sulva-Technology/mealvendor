import { ChevronDown, Clock } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatDate } from '@/src/lib/format';
import type { SlotGroup } from '@/src/lib/slot-groups';

export function SlotGroupHeader({
  group,
  count,
  noun,
  collapsed,
  onToggle,
  right,
}: {
  group: SlotGroup<unknown>;
  count: number;
  noun: string;
  collapsed: boolean;
  onToggle: () => void;
  right?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-100/70"
    >
      <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--color-muted-foreground)] transition-transform ${collapsed ? '-rotate-90' : ''}`} />
      <Clock className="h-4 w-4 shrink-0 text-[var(--color-muted-foreground)]" />
      <span className="font-semibold capitalize text-[var(--color-foreground)]">{group.info.name}</span>
      {group.info.time && <span className="text-xs tabular-nums text-[var(--color-muted-foreground)]">{group.info.time}</span>}
      <span className="text-xs text-[var(--color-muted-foreground)]">
        {formatDate(group.serviceDate)} · {count} {count === 1 ? noun : `${noun}s`}
      </span>
      {right && <span className="ml-auto text-xs font-semibold tabular-nums text-[var(--color-muted-foreground)]">{right}</span>}
    </button>
  );
}
