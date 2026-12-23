import type { FoodDto } from '@sappbite/contracts';
import { useEffect, useRef } from 'react';

export interface ConfirmArchiveDialogProps {
  food: FoodDto | null;
  submitting: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmArchiveDialog({
  food,
  submitting,
  error,
  onCancel,
  onConfirm,
}: ConfirmArchiveDialogProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!food) {
      return;
    }
    cancelBtnRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [food, submitting, onCancel]);

  if (!food) {
    return null;
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        className="modal-panel modal-panel-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-archive-title"
      >
        <h2 id="confirm-archive-title">Remove or archive food item</h2>
        <p className="modal-desc">
          Are you sure you want to remove <strong>{food.name}</strong>? Items referenced in existing
          orders are safely archived so order history and snapshots remain intact.
        </p>

        {error ? (
          <div className="auth-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="modal-actions">
          <button
            ref={cancelBtnRef}
            type="button"
            className="btn-secondary"
            disabled={submitting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button type="button" className="btn-danger" disabled={submitting} onClick={onConfirm}>
            {submitting ? 'Removing...' : 'Confirm removal'}
          </button>
        </div>
      </div>
    </div>
  );
}
