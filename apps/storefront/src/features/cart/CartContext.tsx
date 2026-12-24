import type { CartDto } from '@sappbite/contracts';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { useAuth } from '../auth/auth-context';
import { CartContext, type CartStatus } from './cart-context';

interface ScopedCartState {
  ownerId: string;
  cart: CartDto;
}

interface ScopedStatusState {
  ownerId: string;
  status: CartStatus;
}

interface ScopedErrorState {
  ownerId: string;
  message: string | null;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user } = useAuth();
  const [cartState, setCartState] = useState<ScopedCartState | null>(null);
  const [statusState, setStatusState] = useState<ScopedStatusState | null>(null);
  const [errorState, setErrorState] = useState<ScopedErrorState | null>(null);
  const [pendingFoodIds, setPendingFoodIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isClearing, setIsClearing] = useState(false);

  // Monotonic sequence prevents stale GET responses from clobbering newer state
  const stateSeqRef = useRef(0);
  // Serializes cart mutations so concurrent clicks on different items or clearCart never race
  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const activeCustomerIdRef = useRef<string | null>(null);

  const customerId = authStatus === 'authenticated' && user?.role === 'customer' ? user.id : null;

  const refreshCart = useCallback(async () => {
    if (!customerId) {
      return;
    }

    const requestSeq = ++stateSeqRef.current;
    setStatusState((prev) =>
      prev?.ownerId === customerId && prev.status === 'ready'
        ? prev
        : { ownerId: customerId, status: 'loading' },
    );
    setErrorState({ ownerId: customerId, message: null });

    try {
      const data = await apiRequest<CartDto>('/cart', { auth: true });
      if (stateSeqRef.current !== requestSeq || activeCustomerIdRef.current !== customerId) {
        return;
      }
      setCartState({ ownerId: customerId, cart: data });
      setStatusState({ ownerId: customerId, status: 'ready' });
    } catch (err) {
      if (stateSeqRef.current !== requestSeq || activeCustomerIdRef.current !== customerId) {
        return;
      }
      const message =
        err instanceof ApiClientError ? err.message : 'Unable to load your cart right now.';
      setErrorState({ ownerId: customerId, message });
      setStatusState({ ownerId: customerId, status: 'error' });
    }
  }, [customerId]);

  useEffect(() => {
    activeCustomerIdRef.current = customerId;
    if (!customerId) {
      stateSeqRef.current += 1;
      return;
    }

    let active = true;
    const requestSeq = ++stateSeqRef.current;

    void (async () => {
      try {
        const data = await apiRequest<CartDto>('/cart', { auth: true });
        if (
          !active ||
          stateSeqRef.current !== requestSeq ||
          activeCustomerIdRef.current !== customerId
        ) {
          return;
        }
        setCartState({ ownerId: customerId, cart: data });
        setErrorState({ ownerId: customerId, message: null });
        setStatusState({ ownerId: customerId, status: 'ready' });
      } catch (err) {
        if (
          !active ||
          stateSeqRef.current !== requestSeq ||
          activeCustomerIdRef.current !== customerId
        ) {
          return;
        }
        const message =
          err instanceof ApiClientError ? err.message : 'Unable to load your cart right now.';
        setErrorState({ ownerId: customerId, message });
        setStatusState({ ownerId: customerId, status: 'error' });
      }
    })();

    return () => {
      active = false;
    };
  }, [customerId]);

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

  const enqueueMutation = useCallback(<T,>(ownerId: string, task: () => Promise<T>): Promise<T> => {
    stateSeqRef.current += 1;
    const run = mutationQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        if (activeCustomerIdRef.current !== ownerId) {
          throw new ApiClientError(401, 'SESSION_CHANGED', 'Your session changed.');
        }
        return task();
      });
    mutationQueueRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const addItem = useCallback(
    async (foodId: string, quantity = 1): Promise<CartDto | null> => {
      if (!customerId) {
        return null;
      }
      const ownerId = customerId;
      setFoodPending(foodId, true);
      setErrorState({ ownerId, message: null });
      try {
        return await enqueueMutation(ownerId, async () => {
          const data = await apiRequest<CartDto>('/cart/items', {
            method: 'POST',
            auth: true,
            body: { foodId, quantity },
          });
          if (activeCustomerIdRef.current === ownerId) {
            setCartState({ ownerId, cart: data });
            setStatusState({ ownerId, status: 'ready' });
          }
          return data;
        });
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [customerId, enqueueMutation, setFoodPending],
  );

  const updateQuantity = useCallback(
    async (foodId: string, quantity: number): Promise<CartDto | null> => {
      if (!customerId) {
        return null;
      }
      const ownerId = customerId;
      setFoodPending(foodId, true);
      setErrorState({ ownerId, message: null });
      try {
        return await enqueueMutation(ownerId, async () => {
          const data = await apiRequest<CartDto>(`/cart/items/${encodeURIComponent(foodId)}`, {
            method: 'PATCH',
            auth: true,
            body: { quantity },
          });
          if (activeCustomerIdRef.current === ownerId) {
            setCartState({ ownerId, cart: data });
            setStatusState({ ownerId, status: 'ready' });
          }
          return data;
        });
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [customerId, enqueueMutation, setFoodPending],
  );

  const removeItem = useCallback(
    async (foodId: string): Promise<CartDto | null> => {
      if (!customerId) {
        return null;
      }
      const ownerId = customerId;
      setFoodPending(foodId, true);
      setErrorState({ ownerId, message: null });
      try {
        return await enqueueMutation(ownerId, async () => {
          const data = await apiRequest<CartDto>(`/cart/items/${encodeURIComponent(foodId)}`, {
            method: 'DELETE',
            auth: true,
          });
          if (activeCustomerIdRef.current === ownerId) {
            setCartState({ ownerId, cart: data });
            setStatusState({ ownerId, status: 'ready' });
          }
          return data;
        });
      } finally {
        setFoodPending(foodId, false);
      }
    },
    [customerId, enqueueMutation, setFoodPending],
  );

  const clearCart = useCallback(async (): Promise<CartDto | null> => {
    if (!customerId) {
      return null;
    }
    const ownerId = customerId;
    setIsClearing(true);
    setErrorState({ ownerId, message: null });
    try {
      return await enqueueMutation(ownerId, async () => {
        const data = await apiRequest<CartDto>('/cart', {
          method: 'DELETE',
          auth: true,
        });
        if (activeCustomerIdRef.current === ownerId) {
          setCartState({ ownerId, cart: data });
          setStatusState({ ownerId, status: 'ready' });
        }
        return data;
      });
    } finally {
      setIsClearing(false);
    }
  }, [customerId, enqueueMutation]);

  const effectiveCart = customerId && cartState?.ownerId === customerId ? cartState.cart : null;
  const effectiveStatus: CartStatus = !customerId
    ? 'idle'
    : statusState?.ownerId === customerId
      ? statusState.status
      : 'loading';
  const effectiveError =
    customerId && errorState?.ownerId === customerId ? errorState.message : null;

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
