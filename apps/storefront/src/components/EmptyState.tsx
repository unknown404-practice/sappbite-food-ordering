import type { ReactNode } from 'react';

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <section className="state-panel" aria-live="polite">
      {icon ? (
        <div className="state-panel-icon" aria-hidden="true">
          {icon}
        </div>
      ) : null}
      <h2 className="state-panel-title">{title}</h2>
      <p className="state-panel-desc">{description}</p>
      {action ? <div className="state-panel-action">{action}</div> : null}
    </section>
  );
}
