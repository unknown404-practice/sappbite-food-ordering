import { FOOD_CATEGORIES, type FoodDto } from '@sappbite/contracts';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FoodCard } from '../src/components/FoodCard';

const AVAILABLE_FOOD: FoodDto = {
  id: '65f0c1a9c4b0e1234567890a',
  name: 'Peri Peri Paneer Roll',
  slug: 'peri-peri-paneer-roll',
  description: 'Flaky paratha wrap filled with smoky peri-peri paneer cubes.',
  pricePaise: 19900,
  category: FOOD_CATEGORIES[1],
  imageKey: 'food-550e8400-e29b-41d4-a716-446655440000.webp',
  isAvailable: true,
  isActive: true,
  createdAt: '2026-12-23T00:00:00.000Z',
  updatedAt: '2026-12-23T00:00:00.000Z',
};

describe('Storefront catalog presentation consistency', () => {
  it('renders INR price via formatINR, category badge, and fixed-dimension image', () => {
    const onAdd = vi.fn();
    render(<FoodCard food={AVAILABLE_FOOD} onAddToCart={onAdd} />);

    expect(screen.getByText('Rolls')).toBeInTheDocument();
    expect(screen.getByText('₹199.00')).toBeInTheDocument();

    const img = screen.getByAltText('Peri Peri Paneer Roll');
    expect(img).toHaveAttribute('width', '400');
    expect(img).toHaveAttribute('height', '300');

    fireEvent.click(screen.getByRole('button', { name: /add to cart/i }));
    expect(onAdd).toHaveBeenCalledWith(AVAILABLE_FOOD);
  });

  it('shows graceful fallback on broken image and disables unavailable items', () => {
    render(<FoodCard food={{ ...AVAILABLE_FOOD, isAvailable: false }} onAddToCart={vi.fn()} />);

    const img = screen.getByAltText('Peri Peri Paneer Roll');
    fireEvent.error(img);
    expect(screen.getByText('Image unavailable')).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Unavailable' });
    expect(button).toBeDisabled();
  });
});
