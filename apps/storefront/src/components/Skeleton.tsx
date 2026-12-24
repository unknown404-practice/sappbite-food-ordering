export interface SkeletonProps {
  className?: string;
  width?: string;
  height?: string;
}

export function Skeleton({ className = '', width, height }: SkeletonProps) {
  return (
    <span
      className={`skeleton ${className}`.trim()}
      style={{
        ...(width ? { width } : {}),
        ...(height ? { height } : {}),
      }}
      aria-hidden="true"
    />
  );
}

export function FoodCardSkeleton() {
  return (
    <div className="food-card food-card-skeleton" aria-hidden="true">
      <Skeleton className="skeleton-image" />
      <div className="food-card-body">
        <Skeleton width="4.5rem" height="1.25rem" />
        <Skeleton width="78%" height="1.35rem" />
        <Skeleton width="100%" height="0.9rem" />
        <Skeleton width="65%" height="0.9rem" />
        <div className="food-card-footer">
          <Skeleton width="4.5rem" height="1.25rem" />
          <Skeleton width="6.5rem" height="2.25rem" />
        </div>
      </div>
    </div>
  );
}
