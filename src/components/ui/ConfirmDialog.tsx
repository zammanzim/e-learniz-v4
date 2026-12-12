import * as React from 'react';
import { AlertTriangle, HelpCircle, Trash2, type LucideIcon } from 'lucide-react';
import { DetailDialog } from './DetailDialog';
import { Button } from './Primitives';

export type ConfirmTone = 'danger' | 'warning' | 'primary';

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  icon?: LucideIcon;
  loading?: boolean;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Lanjutkan',
  cancelLabel = 'Batal',
  tone = 'danger',
  icon,
  loading = false,
}: ConfirmDialogProps) {
  const [busy, setBusy] = React.useState(false);
  const isBusy = loading || busy;

  const Icon =
    icon || (tone === 'danger' ? Trash2 : tone === 'warning' ? AlertTriangle : HelpCircle);

  const toneBoxClass =
    tone === 'danger'
      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25'
      : tone === 'warning'
        ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25'
        : 'bg-accent-soft text-accent border-accent/25';

  async function handleConfirm() {
    if (isBusy) return;
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <DetailDialog
      open={open}
      onClose={() => {
        if (!isBusy) onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isBusy}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            size="sm"
            disabled={isBusy}
            onClick={() => void handleConfirm()}
          >
            {isBusy ? 'Memproses...' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${toneBoxClass}`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <div className="text-xs sm:text-sm text-fg-secondary leading-relaxed pt-0.5 space-y-1.5 min-w-0">
          {description}
        </div>
      </div>
    </DetailDialog>
  );
}
