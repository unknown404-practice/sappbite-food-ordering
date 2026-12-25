import type {
  OrderDto,
  PaymentAttemptDto,
  PaymentMethod,
  PaymentResolveOutcome,
  PaymentScenario,
  PaymentSimulationEventDto,
  PaymentSimulationResultDto,
  PaymentStatus,
  SIMULATION_NOTICE,
  SIMULATION_PROVIDER,
} from '@sappbite/contracts';

export interface PaymentSimulatorConfig {
  enabled: boolean;
  allowScenarioSelection: boolean;
  defaultScenario: PaymentScenario;
}

export const DEFAULT_PAYMENT_SIMULATOR_CONFIG: PaymentSimulatorConfig = {
  enabled: true,
  allowScenarioSelection: true,
  defaultScenario: 'APPROVE',
};

export type ScenarioTransitionOutcome =
  | {
      scenario: 'APPROVE';
      nextStatus: 'SIMULATED_SUCCEEDED';
      isTerminal: true;
      confirmsOrder: true;
      eventType: 'SIMULATION_SUCCEEDED';
      resultCode: 'SUCCEEDED';
      diagnosticMessage: string;
    }
  | {
      scenario: 'DECLINE';
      nextStatus: 'SIMULATED_FAILED';
      isTerminal: true;
      confirmsOrder: false;
      eventType: 'SIMULATION_FAILED';
      resultCode: 'DECLINED';
      diagnosticMessage: string;
    }
  | {
      scenario: 'CANCEL';
      nextStatus: 'SIMULATED_CANCELLED';
      isTerminal: true;
      confirmsOrder: false;
      eventType: 'SIMULATION_CANCELLED';
      resultCode: 'CANCELLED';
      diagnosticMessage: string;
    }
  | {
      scenario: 'TIMEOUT';
      nextStatus: 'SIMULATED_TIMEOUT';
      isTerminal: true;
      confirmsOrder: false;
      eventType: 'SIMULATION_TIMEOUT';
      resultCode: 'TIMED_OUT';
      diagnosticMessage: string;
    }
  | {
      scenario: 'PROCESSING';
      nextStatus: 'SIMULATED_PROCESSING';
      isTerminal: false;
      confirmsOrder: false;
      eventType: 'SIMULATION_PROCESSING';
      resultCode: 'PROCESSING';
      diagnosticMessage: string;
    };

export const TERMINAL_PAYMENT_STATUSES: ReadonlySet<PaymentStatus> = new Set([
  'SIMULATED_SUCCEEDED',
  'SIMULATED_FAILED',
  'SIMULATED_CANCELLED',
  'SIMULATED_TIMEOUT',
]);

export function resolveScenarioTransition(
  scenario: PaymentScenario | PaymentResolveOutcome,
): ScenarioTransitionOutcome {
  switch (scenario) {
    case 'APPROVE':
      return {
        scenario: 'APPROVE',
        nextStatus: 'SIMULATED_SUCCEEDED',
        isTerminal: true,
        confirmsOrder: true,
        eventType: 'SIMULATION_SUCCEEDED',
        resultCode: 'SUCCEEDED',
        diagnosticMessage:
          'Internal simulator recorded a successful synthetic payment (no real money moved).',
      };
    case 'DECLINE':
      return {
        scenario: 'DECLINE',
        nextStatus: 'SIMULATED_FAILED',
        isTerminal: true,
        confirmsOrder: false,
        eventType: 'SIMULATION_FAILED',
        resultCode: 'DECLINED',
        diagnosticMessage:
          'Internal simulator recorded a declined synthetic payment. Order remains pending payment.',
      };
    case 'CANCEL':
      return {
        scenario: 'CANCEL',
        nextStatus: 'SIMULATED_CANCELLED',
        isTerminal: true,
        confirmsOrder: false,
        eventType: 'SIMULATION_CANCELLED',
        resultCode: 'CANCELLED',
        diagnosticMessage:
          'Internal simulator recorded a cancelled synthetic payment. Order remains pending payment.',
      };
    case 'TIMEOUT':
      return {
        scenario: 'TIMEOUT',
        nextStatus: 'SIMULATED_TIMEOUT',
        isTerminal: true,
        confirmsOrder: false,
        eventType: 'SIMULATION_TIMEOUT',
        resultCode: 'TIMED_OUT',
        diagnosticMessage:
          'Internal simulator recorded a timed-out synthetic payment. Order remains pending payment.',
      };
    case 'PROCESSING':
      return {
        scenario: 'PROCESSING',
        nextStatus: 'SIMULATED_PROCESSING',
        isTerminal: false,
        confirmsOrder: false,
        eventType: 'SIMULATION_PROCESSING',
        resultCode: 'PROCESSING',
        diagnosticMessage:
          'Internal simulator placed synthetic payment in processing state pending authorized resolution.',
      };
  }
}

export interface ExecuteSimulationInput {
  orderId: string;
  method: PaymentMethod;
  scenario?: PaymentScenario | undefined;
  idempotencyKey: string;
}

export interface ExecuteSimulationServiceResult {
  result: PaymentSimulationResultDto;
  created: boolean;
}

export interface SimulatorEnvelopeMeta {
  attempt: PaymentAttemptDto;
  order: OrderDto;
  events: PaymentSimulationEventDto[];
  isSimulated: true;
  provider: typeof SIMULATION_PROVIDER;
  paymentNotice: typeof SIMULATION_NOTICE;
}
