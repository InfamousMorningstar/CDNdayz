import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const variants = {
  default: 'min-h-[44px] px-6 py-2 border border-red-500/20 bg-red-700 text-white hover:bg-red-600',
  icon: 'h-10 w-10 text-gray-600 dark:text-neutral-400 hover:bg-gray-100 dark:hover:bg-white/5 hover:text-red-700 dark:hover:text-red-400',
};

export function Button({ className, variant = 'default', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof variants;
}) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-full text-sm font-semibold tracking-tight touch-manipulation select-none',
        'transition-[background-color,color,transform] duration-150 ease-out motion-safe:active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}
