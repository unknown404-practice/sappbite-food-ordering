import type {
  OrderStatus,
  PaymentMethod,
  PaymentScenario,
  PaymentStatus,
} from '@sappbite/contracts';
import type { BadgeVariant } from '../../components/Badge';

export function formatOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'PENDING_PAYMENT':
      return 'Pending payment';
    case 'CONFIRMED':
      return 'Confirmed';
    case 'PREPARING':
      return 'Preparing';
    case 'READY':
      return 'Ready';
    case 'OUT_FOR_DELIVERY':
      return 'Out for delivery';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

export function getOrderStatusBadgeVariant(status: OrderStatus): BadgeVariant {
  switch (status) {
    case 'PENDING_PAYMENT':
      return 'warning';
    case 'CONFIRMED':
    case 'PREPARING':
    case 'READY':
    case 'OUT_FOR_DELIVERY':
      return 'accent';
    case 'DELIVERED':
      return 'success';
    case 'CANCELLED':
      return 'danger';
  }
}

export function formatPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Simulation not started';
    case 'SIMULATED_PENDING':
      return 'Simulated: Pending';
    case 'SIMULATED_PROCESSING':
      return 'Simulated: Processing';
    case 'SIMULATED_SUCCEEDED':
      return 'Simulated: Succeeded';
    case 'SIMULATED_FAILED':
      return 'Simulated: Failed';
    case 'SIMULATED_CANCELLED':
      return 'Simulated: Cancelled';
    case 'SIMULATED_TIMEOUT':
      return 'Simulated: Timed out';
  }
}

export function getPaymentStatusBadgeVariant(status: PaymentStatus): BadgeVariant {
  switch (status) {
    case 'NOT_STARTED':
    case 'SIMULATED_PENDING':
    case 'SIMULATED_PROCESSING':
      return 'warning';
    case 'SIMULATED_SUCCEEDED':
      return 'success';
    case 'SIMULATED_FAILED':
    case 'SIMULATED_CANCELLED':
    case 'SIMULATED_TIMEOUT':
      return 'danger';
  }
}

export function getSimulationStatusMessage(status: PaymentStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'This order is awaiting synthetic payment simulation. No real payment is processed and no money is moved.';
    case 'SIMULATED_PENDING':
    case 'SIMULATED_PROCESSING':
      return 'A synthetic payment attempt is currently pending resolution. Fulfillment remains paused until the simulator records a successful outcome.';
    case 'SIMULATED_FAILED':
      return 'The latest simulated payment attempt was declined. Your order has been preserved as pending payment so you can retry.';
    case 'SIMULATED_CANCELLED':
      return 'The latest simulated payment attempt was cancelled. Your order has been preserved as pending payment so you can retry.';
    case 'SIMULATED_TIMEOUT':
      return 'The latest simulated payment attempt timed out. Your order has been preserved as pending payment so you can retry.';
    case 'SIMULATED_SUCCEEDED':
      return 'The internal simulator recorded a successful synthetic payment. No real money was moved.';
  }
}

export function formatOrderTimestamp(isoTimestamp: string): string {
  return new Date(isoTimestamp).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatPaymentMethodLabel(method: PaymentMethod): string {
  switch (method) {
    case 'SIMULATED_CARD':
      return 'Demo Card';
    case 'SIMULATED_UPI':
      return 'Demo UPI';
    case 'SIMULATED_WALLET':
      return 'Demo Wallet';
  }
}

export function formatPaymentScenarioLabel(scenario: PaymentScenario): string {
  switch (scenario) {
    case 'APPROVE':
      return 'Approve (Simulated Success)';
    case 'DECLINE':
      return 'Decline (Simulated Failure)';
    case 'CANCEL':
      return 'Cancel (Simulated Cancellation)';
    case 'PROCESSING':
      return 'Processing (Hold for Admin Resolver)';
    case 'TIMEOUT':
      return 'Timeout (Simulated Timeout)';
  }
}
