import type React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Sheet, type SheetSize } from './Sheet';
import { DetailDialog } from './DetailDialog';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  icon?: LucideIcon;
  badge?: string | null;
  badgeTone?: 'auto' | 'new' | 'edit' | 'info';
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Default: 'sheet' (interactive 60fps draggable Bottom Sheet). Pakai 'dialog' untuk centered pop dialog. */
  variant?: 'sheet' | 'dialog';
  showShortcutHint?: boolean;
  hint?: React.ReactNode;
  onSubmitShortcut?: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const MAP_SIZE_TO_SHEET: Record<NonNullable<ModalProps['size']>, SheetSize> = {
  sm: 'compact',
  md: 'default',
  lg: 'default',
  xl: 'wide',
};

/**
 * Unified overlay component:
 * Secara default merender Interactive Bottom Sheet 60fps (`Sheet`) dengan drag pil atas,
 * overscroll-to-close, rubber-band, snapshot konten, dan tombol Back HP.
 */
export function Modal({
  variant = 'sheet',
  size = 'md',
  open,
  onClose,
  title,
  subtitle,
  icon,
  badge,
  badgeTone,
  showShortcutHint,
  hint,
  onSubmitShortcut,
  children,
  footer,
}: ModalProps) {
  if (variant === 'dialog') {
    return (
      <DetailDialog
        open={open}
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        icon={icon}
        size={size}
        footer={footer}
      >
        {children}
      </DetailDialog>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      icon={icon}
      badge={badge}
      badgeTone={badgeTone}
      size={MAP_SIZE_TO_SHEET[size]}
      showShortcutHint={showShortcutHint}
      hint={hint}
      onSubmitShortcut={onSubmitShortcut}
      footer={footer}
    >
      {children}
    </Sheet>
  );
}
