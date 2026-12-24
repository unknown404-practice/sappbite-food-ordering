import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface CartItemDocument {
  foodId: Types.ObjectId;
  quantity: number;
}

export interface CartDocument {
  userId: Types.ObjectId;
  items: CartItemDocument[];
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedCart = HydratedDocument<CartDocument>;

const cartItemSchema = new Schema<CartItemDocument>(
  {
    foodId: { type: Schema.Types.ObjectId, ref: 'Food', required: true },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: 50,
      validate: {
        validator: Number.isInteger,
        message: 'Cart item quantity must be an integer.',
      },
    },
  },
  { _id: false },
);

const cartSchema = new Schema<CartDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: {
      type: [cartItemSchema],
      default: [],
      validate: {
        validator: (items: CartItemDocument[]) => items.length <= 50,
        message: 'Cart cannot exceed 50 distinct items.',
      },
    },
  },
  { timestamps: true, optimisticConcurrency: true },
);

export const CartModel = model<CartDocument>('Cart', cartSchema);
