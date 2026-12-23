import { formatINR, type FoodDto } from '@sappbite/contracts';
import { FoodImage } from './FoodImage';

export interface FoodCardProps {
  food: FoodDto;
  onAddToCart?: (food: FoodDto) => void;
}

export function FoodCard({ food, onAddToCart }: FoodCardProps) {
  return (
    <article className="food-card" data-food-id={food.id}>
      <FoodImage imageKey={food.imageKey} alt={food.name} />
      <div className="food-card-body">
        <div className="food-card-meta">
          <span className="badge">{food.category}</span>
          {!food.isAvailable ? <span className="badge badge-unavailable">Unavailable</span> : null}
        </div>
        <h3 className="food-card-title">{food.name}</h3>
        <p className="food-card-desc">{food.description}</p>
        <div className="food-card-footer">
          <span className="food-card-price">{formatINR(food.pricePaise)}</span>
          {onAddToCart ? (
            <button
              type="button"
              className="btn btn-primary"
              disabled={!food.isAvailable || !food.isActive}
              onClick={() => onAddToCart(food)}
            >
              {food.isAvailable ? 'Add to cart' : 'Unavailable'}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
