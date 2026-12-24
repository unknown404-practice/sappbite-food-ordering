import { createContext, useContext } from 'react';
import type { CartDto } from '@sappbite/contracts';

export type CartStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface CartContextValue {
  cart: CartDto | null;
  status: CartStatus;
  error: string | null;
  itemCount: number;
  pendingFoodIds: ReadonlySet<string>;
  isClearing: boolean;
  refreshCart: () => Promise<void>;
  addItem: (foodId: string, quantity?: number) => Promise<CartDto | null>;
  updateQuantity: (foodId: string, quantity: number) => Promise<CartDto | null>;
  removeItem: (foodId: string) => Promise<CartDto | null>;
  clearCart: () => Promise<CartDto | null>;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider.');
  }
  return ctx;
}
