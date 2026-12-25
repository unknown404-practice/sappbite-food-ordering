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
      return 'Not started';
    case 'SIMULATED_PENDING':
      return 'Pending';
    case 'SIMULATED_PROCESSING':
      return 'Processing';
    case 'SIMULATED_SUCCEEDED':
      return 'Paid';
    case 'SIMULATED_FAILED':
      return 'Failed';
    case 'SIMULATED_CANCELLED':
      return 'Cancelled';
    case 'SIMULATED_TIMEOUT':
      return 'Timed out';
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
      return 'Complete payment to confirm this order.';
    case 'SIMULATED_PENDING':
    case 'SIMULATED_PROCESSING':
      return 'Payment is currently processing. Fulfillment remains paused until payment is confirmed.';
    case 'SIMULATED_FAILED':
      return 'The latest payment attempt was declined. Your order remains pending payment so you can retry.';
    case 'SIMULATED_CANCELLED':
      return 'The latest payment attempt was cancelled. Your order remains pending payment so you can retry.';
    case 'SIMULATED_TIMEOUT':
      return 'The latest payment attempt timed out. Your order remains pending payment so you can retry.';
    case 'SIMULATED_SUCCEEDED':
      return 'Payment confirmed.';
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
      return 'Card';
    case 'SIMULATED_UPI':
      return 'UPI';
    case 'SIMULATED_WALLET':
      return 'Wallet';
  }
}

export function formatPaymentScenarioLabel(scenario: PaymentScenario): string {
  switch (scenario) {
    case 'APPROVE':
      return 'Approve';
    case 'DECLINE':
      return 'Decline';
    case 'CANCEL':
      return 'Cancel';
    case 'PROCESSING':
      return 'Processing';
    case 'TIMEOUT':
      return 'Timeout';
  }
}
