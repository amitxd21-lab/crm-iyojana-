import React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { X, CheckCircle2, AlertTriangle, Clock, Info, XCircle } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary:
        'bg-[#14243A] text-white hover:bg-[#1E3352] dark:bg-[#12A89D] dark:hover:bg-[#0F9288]',
      accent: 'bg-[#12A89D] text-white hover:bg-[#0F9288]',
      secondary:
        'bg-[#EEF2F7] text-[#14243A] hover:bg-[#E2E8F0] dark:bg-[#1A2B44] dark:text-slate-100 dark:hover:bg-[#233858]',
      outline:
        'border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#121E31] text-[#14243A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-[#1A2B44]',
      ghost:
        'bg-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2B44] hover:text-[#14243A] dark:hover:text-white',
      danger: 'bg-[#DC2626] text-white hover:bg-[#B91C1C]',
    };
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 px-3 text-xs gap-1.5',
      md: 'h-9 px-4 text-sm gap-2',
      lg: 'h-10 px-5 text-sm gap-2',
      icon: 'h-9 w-9 p-0',
    };
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D] disabled:opacity-50 disabled:pointer-events-none cursor-pointer',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl bg-white dark:bg-[#121E31] border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(16,24,40,0.04)]',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] px-3 text-sm text-[#14243A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#12A89D]/40 focus:border-[#12A89D] disabled:opacity-50',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] p-3 text-sm text-[#14243A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#12A89D]/40 focus:border-[#12A89D] disabled:opacity-50',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F1929] px-3 text-sm text-[#14243A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#12A89D]/40 focus:border-[#12A89D] disabled:opacity-50',
      className
    )}
    {...props}
  >
    {children}
  </select>
));
NativeSelect.displayName = 'NativeSelect';

export function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
      {children}
      {required && <span className="text-[#DC2626] ml-0.5">*</span>}
    </label>
  );
}

// Dialog wrapper built on Radix Dialog
export function ModalDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  maxWidth = 'max-w-2xl',
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
  footer?: React.ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#0B1320]/60 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=closed]:animate-out" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[94vw] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white dark:bg-[#121E31] border border-slate-200 dark:border-slate-800 shadow-xl flex flex-col max-h-[88vh]',
            maxWidth
          )}
        >
          <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <DialogPrimitive.Title className="text-base font-semibold text-[#14243A] dark:text-white font-display">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close dialog"
                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <div className="overflow-y-auto px-6 py-5 flex-1">{children}</div>
          {footer && (
            <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0F1929] rounded-b-xl flex items-center justify-end gap-2.5">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex items-center gap-1 rounded-lg bg-[#EEF2F7] dark:bg-[#0F1929] p-1 border border-slate-200/70 dark:border-slate-800 overflow-x-auto max-w-full',
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors text-slate-600 dark:text-slate-400 hover:text-[#14243A] dark:hover:text-white data-[state=active]:bg-white dark:data-[state=active]:bg-[#1A2B44] data-[state=active]:text-[#14243A] dark:data-[state=active]:text-white data-[state=active]:shadow-xs cursor-pointer',
        className
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

export function ProgressBar({
  value,
  tone = 'teal',
  className,
}: {
  value: number;
  tone?: 'teal' | 'green' | 'amber' | 'red' | 'blue';
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const colors = {
    teal: 'bg-[#12A89D]',
    green: 'bg-[#16A34A]',
    amber: 'bg-[#D97706]',
    red: 'bg-[#DC2626]',
    blue: 'bg-[#2563EB]',
  };
  return (
    <ProgressPrimitive.Root
      value={clamped}
      className={cn(
        'relative h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800',
        className
      )}
    >
      <ProgressPrimitive.Indicator
        className={cn('h-full transition-transform duration-300', colors[tone])}
        style={{ transform: `translateX(-${100 - clamped}%)` }}
      />
    </ProgressPrimitive.Root>
  );
}

export function ToggleSwitch({
  checked,
  onCheckedChange,
  ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={ariaLabel}
      className="relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-slate-300 dark:bg-slate-700 transition-colors data-[state=checked]:bg-[#12A89D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#12A89D]"
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-transform translate-x-0.5 data-[state=checked]:translate-x-[18px]" />
    </SwitchPrimitive.Root>
  );
}

// Accessible semantic status indicator (text + icon, never hue-only and never pill-heavy)
export type SemanticTone = 'green' | 'amber' | 'red' | 'blue' | 'neutral';

export function SemanticStatus({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: SemanticTone;
}) {
  const config: Record<
    SemanticTone,
    { text: string; Icon: React.ComponentType<{ className?: string }> }
  > = {
    green: { text: 'text-[#15803D] dark:text-emerald-400', Icon: CheckCircle2 },
    amber: { text: 'text-[#B45309] dark:text-amber-400', Icon: Clock },
    red: { text: 'text-[#B91C1C] dark:text-red-400', Icon: AlertTriangle },
    blue: { text: 'text-[#1D4ED8] dark:text-blue-400', Icon: Info },
    neutral: { text: 'text-slate-600 dark:text-slate-400', Icon: XCircle },
  };
  const { text, Icon } = config[tone];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', text)}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#14243A] dark:text-white font-display">
          {title}
        </h1>
        {subtitle && (
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 flex-wrap">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="py-12 px-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
      <p className="text-sm font-semibold text-[#14243A] dark:text-white">{title}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <Button variant="accent" size="sm" className="mt-4" onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
