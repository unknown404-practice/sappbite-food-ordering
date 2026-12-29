import { FOOD_CATEGORIES, type FoodCategory, type FoodDto } from '@sappbite/contracts';
import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export interface FoodDocument {
  name: string;
  slug: string;
  description: string;
  pricePaise: number;
  category: FoodCategory;
  imageKey: string;
  isAvailable: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type HydratedFood = HydratedDocument<FoodDocument>;

const foodSchema = new Schema<FoodDocument>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 140,
    },
    description: { type: String, required: true, trim: true, minlength: 5, maxlength: 600 },
    pricePaise: {
      type: Number,
      required: true,
      min: 100,
      validate: {
        validator: Number.isInteger,
        message: 'pricePaise must be a positive integer.',
      },
    },
    category: { type: String, required: true, enum: FOOD_CATEGORIES, index: true },
    imageKey: { type: String, required: true, trim: true, minlength: 1, maxlength: 255 },
    isAvailable: { type: Boolean, required: true, default: true },
    isActive: { type: Boolean, required: true, default: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret['__v'];
        return ret;
      },
    },
  },
);

foodSchema.index({ isActive: 1, category: 1, isAvailable: 1, name: 1 });
foodSchema.index({ isActive: -1, createdAt: -1, _id: -1 });
foodSchema.index({ imageKey: 1 });
foodSchema.index({ name: 'text', description: 'text' });

export const FoodModel = model<FoodDocument>('Food', foodSchema);

export type FoodDtoSource = Pick<
  FoodDocument,
  | 'name'
  | 'slug'
  | 'description'
  | 'pricePaise'
  | 'category'
  | 'imageKey'
  | 'isAvailable'
  | 'isActive'
  | 'createdAt'
  | 'updatedAt'
> & {
  _id: Types.ObjectId;
};

export function toFoodDto(doc: FoodDtoSource): FoodDto {
  return {
    id: doc._id.toString(),
    name: doc.name,
    slug: doc.slug,
    description: doc.description,
    pricePaise: doc.pricePaise,
    category: doc.category,
    imageKey: doc.imageKey,
    isAvailable: doc.isAvailable,
    isActive: doc.isActive,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}
