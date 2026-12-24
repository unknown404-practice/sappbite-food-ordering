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

interface ScopedPendingState {
  ownerId: string;
  foodIds: ReadonlySet<string>;
}

const EMPTY_PENDING_FOOD_IDS: ReadonlySet<string> = new Set();

export function CartProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, user } = useAuth();
  const [cartState, setCartState] = useState<ScopedCartState | null>(null);
  const [statusState, setStatusState] = useState<ScopedStatusState | null>(null);
  const [errorState, setErrorState] = useState<ScopedErrorState | null>(null);
  const [pendingState, setPendingState] = useState<ScopedPendingState | null>(null);
  const [clearingOwnerId, setClearingOwnerId] = useState<string | null>(null);

  // Monotonic sequence prevents stale GET responses from clobbering newer state
  const stateSeqRef = useRef(0);
  // Serializes cart mutations so concurrent clicks on different items or clearCart never race
  const mutationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const activeCustomerIdRef = useRef<string | null>(null);
  const pendingCountsRef = useRef<Map<string, number>>(new Map());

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
    pendingCountsRef.current.clear();
    if (!customerId) {
      stateSeqRef.current += 1;
      return;
    }

    const controller = new AbortController();
    const requestSeq = ++stateSeqRef.current;

    void (async () => {
      setStatusState({ ownerId: customerId, status: 'loading' });
      setErrorState({ ownerId: customerId, message: null });
      try {
        const data = await apiRequest<CartDto>('/cart', {
          auth: true,
          signal: controller.signal,
        });
        if (
          controller.signal.aborted ||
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
          controller.signal.aborted ||
          (err instanceof Error && err.name === 'AbortError') ||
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
      controller.abort();
    };
  }, [customerId]);

  const setFoodPending = useCallback((ownerId: string, foodId: string, pending: boolean) => {
    if (activeCustomerIdRef.current !== ownerId) {
      return;
    }
    const counts = pendingCountsRef.current;
    const prevCount = counts.get(foodId) ?? 0;
    const nextCount = pending ? prevCount + 1 : Math.max(0, prevCount - 1);
    if (nextCount === 0) {
      counts.delete(foodId);
    } else {
      counts.set(foodId, nextCount);
    }
    setPendingState({ ownerId, foodIds: new Set(counts.keys()) });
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
      setFoodPending(ownerId, foodId, true);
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
        setFoodPending(ownerId, foodId, false);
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
      setFoodPending(ownerId, foodId, true);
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
        setFoodPending(ownerId, foodId, false);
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
      setFoodPending(ownerId, foodId, true);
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
        setFoodPending(ownerId, foodId, false);
      }
    },
    [customerId, enqueueMutation, setFoodPending],
  );

  const clearCart = useCallback(async (): Promise<CartDto | null> => {
    if (!customerId) {
      return null;
    }
    const ownerId = customerId;
    setClearingOwnerId(ownerId);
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
      setClearingOwnerId((prev) => (prev === ownerId ? null : prev));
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
  const effectivePendingFoodIds =
    customerId && pendingState?.ownerId === customerId
      ? pendingState.foodIds
      : EMPTY_PENDING_FOOD_IDS;
  const effectiveIsClearing = customerId !== null && clearingOwnerId === customerId;

  const value = useMemo(
    () => ({
      cart: effectiveCart,
      status: effectiveStatus,
      error: effectiveError,
      itemCount: effectiveCart?.itemCount ?? 0,
      pendingFoodIds: effectivePendingFoodIds,
      isClearing: effectiveIsClearing,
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
      effectivePendingFoodIds,
      effectiveIsClearing,
      refreshCart,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
