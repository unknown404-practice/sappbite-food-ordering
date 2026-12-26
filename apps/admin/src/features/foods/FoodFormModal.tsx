import {
  ALLOWED_FOOD_IMAGE_MIME_TYPES,
  FOOD_CATEGORIES,
  isSafeImageKey,
  SLUG_PATTERN,
  slugifyFoodName,
  type FoodCategory,
  type FoodDto,
} from '@sappbite/contracts';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { FoodImage } from '../../components/FoodImage';
import { ApiClientError } from '../../lib/api-client';
import {
  createAdminFood,
  parseRupeesToPaise,
  updateAdminFood,
  uploadAdminFoodImage,
} from './admin-foods.api';

const MAX_CLIENT_UPLOAD_BYTES = 5 * 1024 * 1024;

function formatPaiseForInput(pricePaise: number): string {
  const whole = Math.floor(pricePaise / 100);
  const frac = String(pricePaise % 100).padStart(2, '0');
  return `${whole}.${frac}`;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface FoodFormModalProps {
  editingFood: FoodDto | null;
  onClose: () => void;
  onSaved: (food: FoodDto, mode: 'created' | 'updated') => void;
}

export function FoodFormModal({ editingFood, onClose, onSaved }: FoodFormModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [name, setName] = useState(editingFood?.name ?? '');
  const [slug, setSlug] = useState(editingFood?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(editingFood));
  const [description, setDescription] = useState(editingFood?.description ?? '');
  const [priceRupees, setPriceRupees] = useState(
    editingFood ? formatPaiseForInput(editingFood.pricePaise) : '',
  );
  const [category, setCategory] = useState<FoodCategory>(editingFood?.category ?? 'Salad');
  const [imageKey, setImageKey] = useState(editingFood?.imageKey ?? '');
  const [isAvailable, setIsAvailable] = useState(editingFood?.isAvailable ?? true);
  const [isActive, setIsActive] = useState(editingFood?.isActive ?? true);

  const [uploading, setUploading] = useState(false);
  const [uploadMeta, setUploadMeta] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    nameInputRef.current?.focus();

    return () => {
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting && !uploading) {
        onClose();
        return;
      }

      if (event.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        );
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) {
          return;
        }
        const active = document.activeElement;
        if (!panelRef.current.contains(active) || active === panelRef.current) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }
        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submitting, uploading, onClose]);

  function handleNameChange(value: string) {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyFoodName(value));
    }
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const inputEl = event.currentTarget;
    const file = inputEl.files?.[0];
    if (!file) {
      return;
    }

    setUploadError(null);
    setUploadMeta(null);

    if (
      !ALLOWED_FOOD_IMAGE_MIME_TYPES.includes(
        file.type as (typeof ALLOWED_FOOD_IMAGE_MIME_TYPES)[number],
      )
    ) {
      setUploadError('Please select a JPEG, PNG, or WebP image.');
      inputEl.value = '';
      return;
    }

    if (file.size > MAX_CLIENT_UPLOAD_BYTES) {
      setUploadError('Image must be 5 MB or smaller.');
      inputEl.value = '';
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadAdminFoodImage(file);
      setImageKey(uploaded.imageKey);
      const sizeKb = Math.max(1, Math.round(uploaded.sizeBytes / 1024));
      setUploadMeta(
        `Uploaded ${uploaded.width}×${uploaded.height} WebP (${sizeKb} KB) — ${uploaded.imageKey}`,
      );
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next['imageKey'];
        return next;
      });
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      inputEl.value = '';
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextFieldErrors: Record<string, string[]> = {};
    const trimmedName = name.trim();
    const trimmedSlug = slug.trim().toLowerCase();
    const trimmedDesc = description.trim();
    const trimmedImageKey = imageKey.trim();
    const parsedPaise = parseRupeesToPaise(priceRupees);

    if (trimmedName.length < 2 || trimmedName.length > 120) {
      nextFieldErrors['name'] = ['Name must be between 2 and 120 characters.'];
    }
    if (trimmedSlug.length < 2 || trimmedSlug.length > 140 || !SLUG_PATTERN.test(trimmedSlug)) {
      nextFieldErrors['slug'] = ['Slug must use lowercase letters, numbers, and hyphens.'];
    }
    if (trimmedDesc.length < 5 || trimmedDesc.length > 600) {
      nextFieldErrors['description'] = ['Description must be between 5 and 600 characters.'];
    }
    if (parsedPaise === null) {
      nextFieldErrors['pricePaise'] = ['Enter a valid INR price (₹1.00 to ₹1,00,000.00).'];
    }
    if (!trimmedImageKey || !isSafeImageKey(trimmedImageKey)) {
      nextFieldErrors['imageKey'] = ['Please upload a food image or provide a valid image key.'];
    }

    if (parsedPaise === null || Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setFormError('Please fix the highlighted fields before saving.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      if (editingFood) {
        const updated = await updateAdminFood(editingFood.id, {
          name: trimmedName,
          slug: trimmedSlug,
          description: trimmedDesc,
          pricePaise: parsedPaise,
          category,
          imageKey: trimmedImageKey,
          isAvailable: isActive ? isAvailable : false,
          isActive,
        });
        onSaved(updated, 'updated');
      } else {
        const created = await createAdminFood({
          name: trimmedName,
          slug: trimmedSlug,
          description: trimmedDesc,
          pricePaise: parsedPaise,
          category,
          imageKey: trimmedImageKey,
          isAvailable,
        });
        onSaved(created, 'created');
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        if (err.fields) {
          setFieldErrors(err.fields);
        }
      } else {
        setFormError('Unable to save food item. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={panelRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-form-modal-title"
        tabIndex={-1}
      >
        <div className="modal-header">
          <h2 id="food-form-modal-title">{editingFood ? 'Edit food item' : 'Add new food item'}</h2>
          <button
            type="button"
            className="modal-close-btn"
            aria-label="Close dialog"
            disabled={submitting || uploading}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
          {formError ? (
            <div className="auth-error" role="alert">
              {formError}
            </div>
          ) : null}

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="food-name">Dish name</label>
              <input
                ref={nameInputRef}
                id="food-name"
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                required
              />
              {fieldErrors['name']?.[0] ? (
                <span className="field-error">{fieldErrors['name'][0]}</span>
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="food-slug">URL slug</label>
              <input
                id="food-slug"
                type="text"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                required
              />
              {fieldErrors['slug']?.[0] ? (
                <span className="field-error">{fieldErrors['slug'][0]}</span>
              ) : null}
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label htmlFor="food-category">Category</label>
              <select
                id="food-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodCategory)}
              >
                {FOOD_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              {fieldErrors['category']?.[0] ? (
                <span className="field-error">{fieldErrors['category'][0]}</span>
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="food-price">Price (INR ₹)</label>
              <input
                id="food-price"
                type="text"
                inputMode="decimal"
                placeholder="249.00"
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                required
              />
              {fieldErrors['pricePaise']?.[0] ? (
                <span className="field-error">{fieldErrors['pricePaise'][0]}</span>
              ) : null}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="food-description">Description</label>
            <textarea
              id="food-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
            {fieldErrors['description']?.[0] ? (
              <span className="field-error">{fieldErrors['description'][0]}</span>
            ) : null}
          </div>

          <div className="upload-box">
            <div className="upload-box-preview">
              <FoodImage
                imageKey={imageKey}
                alt={name || 'Food preview'}
                width={160}
                height={120}
              />
            </div>
            <div className="upload-box-controls">
              <div className="form-field">
                <label htmlFor="food-image-file">Upload image (JPEG, PNG, or WebP, max 5 MB)</label>
                <input
                  id="food-image-file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading || submitting}
                  onChange={(e) => void handleFileChange(e)}
                />
              </div>
              {uploading ? (
                <p className="upload-status" role="status">
                  Uploading &amp; optimizing image...
                </p>
              ) : null}
              {uploadMeta ? (
                <p className="upload-success" role="status">
                  {uploadMeta}
                </p>
              ) : null}
              {uploadError ? (
                <p className="field-error" role="alert">
                  {uploadError}
                </p>
              ) : null}
              <div className="form-field">
                <label htmlFor="food-image-key">Image key</label>
                <input
                  id="food-image-key"
                  type="text"
                  value={imageKey}
                  onChange={(e) => setImageKey(e.target.value)}
                  placeholder="Uploaded automatically or enter seeded key"
                  required
                />
                {fieldErrors['imageKey']?.[0] ? (
                  <span className="field-error">{fieldErrors['imageKey'][0]}</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="form-checkbox-row">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={isAvailable}
                disabled={!isActive}
                onChange={(e) => setIsAvailable(e.target.checked)}
              />
              <span>Available for ordering</span>
            </label>

            {editingFood ? (
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => {
                    const nextActive = e.target.checked;
                    setIsActive(nextActive);
                    if (!nextActive) {
                      setIsAvailable(false);
                    }
                  }}
                />
                <span>Active in catalog (uncheck to archive)</span>
              </label>
            ) : null}
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={submitting || uploading}
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="submit-btn" disabled={submitting || uploading}>
              {submitting ? 'Saving...' : editingFood ? 'Save changes' : 'Create food item'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
