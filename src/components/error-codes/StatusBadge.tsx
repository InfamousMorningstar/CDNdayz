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

export function StatusBadge({ status }: { status: Status }) {
  const meta = statusMeta[status];

  return (
    <span className={'error-status ' + meta.className}>
      {meta.label}
    </span>
  );
}
