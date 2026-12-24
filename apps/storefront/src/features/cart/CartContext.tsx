import type { CartDto } from '@sappbite/contracts';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { useAuth } from '../auth/auth-context';
import { CartContext, type CartStatus } from './cart-context';

export function CartProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user } = useAuth();
  const [cart, setCart] = useState<CartDto | null>(null);
  const [status, setStatus] = useState<CartStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [pendingFoodIds, setPendingFoodIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isClearing, setIsClearing] = useState(false);

  // Monotonic sequence prevents stale GET/mutation responses from clobbering newer state
  const stateSeqRef = useRef(0);

  const isCustomer = authStatus === 'authenticated' && user?.role === 'customer';

  const refreshCart = useCallback(async () => {
    if (!isCustomer) {
      return;
    }

    const requestSeq = ++stateSeqRef.current;
    setStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    setError(null);

    try {
      const data = await apiRequest<CartDto>('/cart', { auth: true });
      if (stateSeqRef.current !== requestSeq) {
        return;
      }
      setCart(data);
      setStatus('ready');
    } catch (err) {
      if (stateSeqRef.current !== requestSeq) {
        return;
      }
      const message =
        err instanceof ApiClientError ? err.message : 'Unable to load your cart right now.';
      setError(message);
      setStatus('error');
    }
  }, [isCustomer]);

  useEffect(() => {
    if (!isCustomer) {
      stateSeqRef.current += 1;
      return;
    }

    let active = true;
    const requestSeq = ++stateSeqRef.current;

    void (async () => {
      try {
        const data = await apiRequest<CartDto>('/cart', { auth: true });
        if (!active || stateSeqRef.current !== requestSeq) {
          return;
        }
        setCart(data);
        setError(null);
        setStatus('ready');
      } catch (err) {
        if (!active || stateSeqRef.current !== requestSeq) {
          return;
        }
        const message =
          err instanceof ApiClientError ? err.message : 'Unable to load your cart right now.';
        setError(message);
        setStatus('error');
      }
    })();

    return () => {
      active = false;
    };
  }, [isCustomer]);

  const setFoodPending = useCallback((foodId: string, pending: boolean) => {
    setPendingFoodIds((prev) => {
      const next = new Set(prev);
      if (pending) {
        next.add(foodId);
      } else {
        next.delete(foodId);
      }
      return next;
    });
  }, []);

  const addItem = useCallback(
    async (foodId: string, quantity = 1): Promise<CartDto | null> => {
      if (!isCustomer) {
        return null;
      }
      const requestSeq = ++stateSeqRef.current;
      setFoodPending(foodId, true);
      setError(null);
      try {
        const data = await apiRequest<CartDto>('/cart/items', {
          method: 'POST',
          auth: true,
          body: { foodId, quantity },
        });
        if (stateSeqRef.current === requestSeq) {
          setCart(data);
          setStatus('ready');
        }
        return data;
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [isCustomer, setFoodPending],
  );

  const updateQuantity = useCallback(
    async (foodId: string, quantity: number): Promise<CartDto | null> => {
      if (!isCustomer) {
        return null;
      }
      const requestSeq = ++stateSeqRef.current;
      setFoodPending(foodId, true);
      setError(null);
      try {
        const data = await apiRequest<CartDto>(`/cart/items/${encodeURIComponent(foodId)}`, {
          method: 'PATCH',
          auth: true,
          body: { quantity },
        });
        if (stateSeqRef.current === requestSeq) {
          setCart(data);
          setStatus('ready');
        }
        return data;
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [isCustomer, setFoodPending],
  );

  const removeItem = useCallback(
    async (foodId: string): Promise<CartDto | null> => {
      if (!isCustomer) {
        return null;
      }
      const requestSeq = ++stateSeqRef.current;
      setFoodPending(foodId, true);
      setError(null);
      try {
        const data = await apiRequest<CartDto>(`/cart/items/${encodeURIComponent(foodId)}`, {
          method: 'DELETE',
          auth: true,
        });
        if (stateSeqRef.current === requestSeq) {
          setCart(data);
          setStatus('ready');
        }
        return data;
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [isCustomer, setFoodPending],
  );

  const clearCart = useCallback(async (): Promise<CartDto | null> => {
    if (!isCustomer) {
      return null;
    }
    const requestSeq = ++stateSeqRef.current;
    setIsClearing(true);
    setError(null);
    try {
      const data = await apiRequest<CartDto>('/cart', {
        method: 'DELETE',
        auth: true,
      });
      if (stateSeqRef.current >= requestSeq) {
        setCart(data);
        setStatus('ready');
      }
      return data;
    } finally {
      setIsClearing(false);
    }
  }, [isCustomer]);

  const effectiveCart = isCustomer ? cart : null;
  const effectiveStatus: CartStatus = isCustomer ? status : 'idle';
  const effectiveError = isCustomer ? error : null;

  const value = useMemo(
    () => ({
      cart: effectiveCart,
      status: effectiveStatus,
      error: effectiveError,
      itemCount: effectiveCart?.itemCount ?? 0,
      pendingFoodIds,
      isClearing,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [
      effectiveCart,
      effectiveStatus,
      effectiveError,
      pendingFoodIds,
      isClearing,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
