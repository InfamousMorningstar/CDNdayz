import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Badge({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border border-gray-300/60 dark:border-neutral-700/50 bg-gray-100/50 dark:bg-black/20',
        'px-2.5 py-0.5 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-neutral-400',
        className,
      )}
      {...props}
    />
  );
}
