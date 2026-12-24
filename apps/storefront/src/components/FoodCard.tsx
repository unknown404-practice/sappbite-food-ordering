import type { FoodDto } from '@sappbite/contracts';
import { Badge } from './Badge';
import { Button } from './Button';
import { FoodImage } from './FoodImage';
import { Price } from './Price';

export interface FoodCardProps {
  food: FoodDto;
  onAddToCart?: (food: FoodDto) => void;
  onQuickView?: (food: FoodDto) => void;
  isAdding?: boolean;
  cartQuantity?: number;
}

export function FoodCard({
  food,
  onAddToCart,
  onQuickView,
  isAdding = false,
  cartQuantity = 0,
}: FoodCardProps) {
  const canOrder = food.isAvailable && food.isActive;

  return (
    <article
      className={`food-card ${!canOrder ? 'food-card-unavailable' : ''}`.trim()}
      data-food-id={food.id}
    >
      {onQuickView ? (
        <button
          type="button"
          className="food-card-image-trigger"
          onClick={() => onQuickView(food)}
          aria-label={`View details for ${food.name}`}
        >
          <FoodImage imageKey={food.imageKey} alt={food.name} />
        </button>
      ) : (
        <FoodImage imageKey={food.imageKey} alt={food.name} />
      )}

      <div className="food-card-body">
        <div className="food-card-meta">
          <Badge>{food.category}</Badge>
          {!food.isAvailable ? (
            <Badge variant="danger">Unavailable</Badge>
          ) : cartQuantity > 0 ? (
            <Badge variant="success">{cartQuantity} in cart</Badge>
          ) : null}
        </div>

        <h3 className="food-card-title">
          {onQuickView ? (
            <button type="button" className="food-card-title-btn" onClick={() => onQuickView(food)}>
              {food.name}
            </button>
          ) : (
            food.name
          )}
        </h3>

        <p className="food-card-desc">{food.description}</p>

        <div className="food-card-footer">
          <Price paise={food.pricePaise} className="food-card-price" />
          {onAddToCart ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!canOrder || isAdding}
              isLoading={isAdding}
              onClick={() => onAddToCart(food)}
            >
              {!food.isAvailable ? 'Unavailable' : isAdding ? 'Adding…' : 'Add to cart'}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
