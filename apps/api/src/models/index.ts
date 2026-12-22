import { CartModel } from './cart.model.js';
import { FoodModel } from './food.model.js';
import { OrderModel } from './order.model.js';
import { PaymentAttemptModel } from './payment-attempt.model.js';
import { PaymentSimulationEventModel } from './payment-simulation-event.model.js';
import { SessionModel } from './session.model.js';
import { UserModel } from './user.model.js';

export {
  CartModel,
  FoodModel,
  OrderModel,
  PaymentAttemptModel,
  PaymentSimulationEventModel,
  SessionModel,
  UserModel,
};

export async function ensureModelIndexes(): Promise<void> {
  await Promise.all([
    UserModel.createIndexes(),
    SessionModel.createIndexes(),
    FoodModel.createIndexes(),
    CartModel.createIndexes(),
    OrderModel.createIndexes(),
    PaymentAttemptModel.createIndexes(),
    PaymentSimulationEventModel.createIndexes(),
  ]);
}
