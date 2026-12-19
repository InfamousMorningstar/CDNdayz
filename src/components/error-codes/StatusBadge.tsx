import { cn } from '@/lib/utils';
import type { DayzErrorCode } from '@/data/dayzErrorCodes';

type Status = DayzErrorCode['status'];

const statusMeta: Record<Status, { label: string; className: string }> = {
  documented: {
    label: 'Documented',
    className: 'error-status-documented'
  },
  partially_documented: {
    label: 'Partially Documented',
    className: 'error-status-partial'
  },
  inferred: {
    label: 'Inferred',
    className: 'error-status-inferred'
  }
};

type StatusBadgeProps = {
  status: Status;
  className?: string;
};

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const meta = statusMeta[status];

  return (
    <span className={cn('error-status', meta.className, className)}>
      {meta.label}
    </span>
  );
}

export const statusBadgeMeta = statusMeta;
