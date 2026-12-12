import type React from 'react';

/**
 * Wrapper transisi halaman 100% GPU (pure CSS, zero JS runtime overhead).
 */
export function PageTransition({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`elz-view-enter ${className}`}>{children}</div>;
}
