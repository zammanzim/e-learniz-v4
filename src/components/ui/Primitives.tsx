import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'xs' | 'sm' | 'md';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const variantClasses = {
    primary: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-xs',
    secondary: 'bg-bg-surface border border-border-line text-fg-primary hover:bg-bg-subtle',
    ghost: 'text-fg-secondary hover:bg-bg-subtle hover:text-fg-primary',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
  }[variant];

  const sizeClasses = {
    xs: 'px-2.5 py-1 text-xs rounded-lg gap-1.5',
    sm: 'px-3 py-1.5 text-xs sm:text-sm rounded-lg gap-1.5',
    md: 'px-4 py-2 text-sm rounded-xl gap-2',
  }[size];

  return (
    <button
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${variantClasses} ${sizeClasses} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Avatar({
  name,
  src,
  size = 'md',
}: {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const dims = {
    xs: 'h-6 w-6 text-[10px]',
    sm: 'h-8 w-8 text-xs',
    md: 'h-9 w-9 text-sm',
    lg: 'h-14 w-14 text-lg',
  }[size];

  const initials = (name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dims} rounded-full object-cover border border-border-line shrink-0 bg-bg-subtle`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-full bg-accent-soft text-accent font-semibold flex items-center justify-center border border-accent/20 shrink-0 select-none`}
    >
      {initials || 'U'}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-border-line bg-bg-surface/60 px-6 py-12">
      <div className="h-11 w-11 rounded-xl bg-bg-subtle border border-border-line flex items-center justify-center text-fg-muted mb-3">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-fg-primary">{title}</h3>
      {description && <p className="text-xs text-fg-muted max-w-sm mt-1 leading-relaxed">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-border-line bg-bg-surface p-4 space-y-3 animate-pulse">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-bg-subtle" />
        <div className="space-y-1.5 flex-1">
          <div className="h-3.5 w-1/3 rounded bg-bg-subtle" />
          <div className="h-2.5 w-1/4 rounded bg-bg-subtle" />
        </div>
      </div>
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="h-3 w-full rounded bg-bg-subtle" />
      ))}
    </div>
  );
}
