'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { X, ImagePlus, Trash2, Loader2 } from 'lucide-react';
import type { Item, Category, ItemType, CreateItemDTO } from '../types/item.types';
import { Button } from '@/shared/ui/button';
import { parseStrictNumber, normalizeDigits } from '@/lib/number-input';
import { useEscapeClose } from '@/shared/hooks/useEscapeClose';
import { itemsApi } from '../api/items.api';

// Phone photos are 3-8 MB; the cashier card shows ~180px. Shrink on the device before upload.
const MAX_IMAGE_SIDE = 900;
async function shrinkImage(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size <= 1_000_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'item.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file; // not decodable here: let the server decide
  }
}

export const MAX_ITEM_PRICE = 99_999_999;

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(['product', 'service', 'custom', 'raw_material', 'semi_finished', 'finished_goods', 'asset', 'consumable']),
  operation_type: z.enum(['sell', 'book', 'repair', 'rent']),
  // Strict: a price is required (empty is rejected, not saved as 0), anything
  // non-numeric / negative / huge is rejected with a message key.
  price: z.string().transform((val, ctx) => {
    if (val.trim() === '') {
      ctx.addIssue({ code: 'custom', message: 'priceRequired' });
      return z.NEVER;
    }
    const n = parseStrictNumber(val);
    if (n === null) {
      ctx.addIssue({ code: 'custom', message: 'priceInvalid' });
      return z.NEVER;
    }
    if (n < 0) {
      ctx.addIssue({ code: 'custom', message: 'priceNegative' });
      return z.NEVER;
    }
    if (n > MAX_ITEM_PRICE) {
      ctx.addIssue({ code: 'custom', message: 'priceTooLarge' });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  }),
  category_id: z.string().optional(),
  has_inventory: z.boolean(),
  has_variants: z.boolean(),
  is_open_price: z.boolean(),
  sku: z.string().trim().max(64, 'skuTooLong').optional(),
  image_url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'imageUrlInvalid')
    .optional(),
});

// `price` is a zod `.transform()` — the form's actual input shape (what the
// `<input>` holds, a string) differs from the resolver's output shape (what
// `handleFormSubmit` receives, a number). react-hook-form's third generic is
// exactly for this split.
type FormInput = z.input<typeof schema>;
type FormOutput = z.output<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: CreateItemDTO) => void;
  item?: Item | null;
  /** Type pre-selected from the page's "New Item" dropdown (create mode only). */
  defaultType?: ItemType;
  categories: Category[];
  isLoading?: boolean;
  /** Server-side error from the last save attempt, shown inline. */
  serverError?: string | null;
}

const inputClass = "w-full px-3 py-2 text-sm bg-posCloud-background dark:bg-posCloudDark-background border border-posCloud-border dark:border-posCloudDark-border text-posCloud-text-primary dark:text-posCloudDark-text-primary rounded-lg focus:outline-none focus:border-posCloud-primary";
const labelClass = "block text-xs font-medium text-posCloud-text-secondary dark:text-posCloudDark-text-secondary mb-1";

export function ItemFormModal({ open, onClose, onSubmit, item, defaultType = 'product', categories, isLoading, serverError }: Props) {
  const t = useTranslations('items');

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const { register, handleSubmit, reset, control, setValue, watch, formState: { errors } } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(schema),
    defaultValues: {
      has_inventory: false,
      has_variants: false,
      is_open_price: false,
      type: 'product' as const,
      operation_type: 'sell' as const,
      price: '',
    },
  });

  useEffect(() => {
    if (item) {
      reset({
        name: item.name,
        type: item.type,
        operation_type: item.operation_type,
        price: String(item.price),
        category_id: item.category_id ?? undefined,
        has_inventory: item.has_inventory,
        has_variants: item.has_variants,
        is_open_price: item.is_open_price ?? false,
        sku: item.sku ?? '',
        image_url: item.image_url ?? '',
      });
    } else {
      reset({ name: '', category_id: '', has_inventory: false, has_variants: false, is_open_price: false, type: defaultType, operation_type: 'sell', price: '', sku: '', image_url: '' });
    }
    // `open` is a dependency so re-opening the create dialog always starts from an empty form.
  }, [item, defaultType, reset, open]);

  useEscapeClose(open, onClose);

  const imageUrl = watch('image_url') ?? '';
  const isOpenPrice = watch('is_open_price');
  const onPickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setUploadError(null);
    setUploading(true);
    try {
      const url = await itemsApi.uploadImage(await shrinkImage(f));
      setValue('image_url', url, { shouldDirty: true, shouldValidate: true });
    } catch {
      setUploadError(t('imageUploadFailed'));
    } finally {
      setUploading(false);
    }
  };

  if (!open) return null;

  const handleFormSubmit = (data: FormOutput) => {
    const { sku, image_url, ...rest } = data;
    const payload: CreateItemDTO = { ...rest, category_id: data.category_id || undefined };
    // Sent only when it matters (turned on, or an existing open item turned off).
    if (!rest.is_open_price && !item?.is_open_price) delete payload.is_open_price;
    const originalImage = item?.image_url ?? '';
    if ((image_url ?? '') !== originalImage) payload.image_url = image_url || undefined;
    // Only include sku in the request if the user actually changed it —
    // resubmitting the same value on every edit must never flip an 'auto'
    // sku to 'manual', and creating with an empty field means "auto-generate".
    const originalSku = item?.sku ?? '';
    if (sku !== originalSku) {
      payload.sku = sku || undefined;
    }
    onSubmit(payload);
  };

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-posCloud-surface dark:bg-posCloudDark-surface border border-posCloud-border dark:border-posCloudDark-border rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-posCloud-border dark:border-posCloudDark-border sticky top-0 bg-posCloud-surface dark:bg-posCloudDark-surface z-10">
          <h2 className="text-base font-semibold text-posCloud-text-primary dark:text-posCloudDark-text-primary">
            {item ? t('editItem') : t('addItem')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('close')} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary hover:text-posCloud-text-primary dark:hover:text-posCloudDark-text-primary">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit(handleFormSubmit)} className="p-5 space-y-4">
          <div>
            <label className={labelClass}>{t('name')}</label>
            <input {...register('name')} maxLength={200} className={inputClass} />
            {errors.name && <p className="text-xs text-posCloud-danger mt-1">{t('required')}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>{t('type')}</label>
              <select {...register('type')} className={inputClass}>
                <option value="product">{t('product')}</option>
                <option value="service">{t('service')}</option>
                <option value="custom">{t('custom')}</option>
                <option value="raw_material">{t('raw_material')}</option>
                <option value="semi_finished">{t('semi_finished')}</option>
                <option value="finished_goods">{t('finished_goods')}</option>
                <option value="asset">{t('asset')}</option>
                <option value="consumable">{t('consumable')}</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>{t('operationType')}</label>
              <select {...register('operation_type')} className={inputClass}>
                <option value="sell">{t('sell')}</option>
                <option value="book">{t('book')}</option>
                <option value="repair">{t('repair')}</option>
                <option value="rent">{t('rent')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>{t('price')}</label>
              <Controller
                control={control}
                name="price"
                render={({ field }) => (
                  <input
                    type="text"
                    inputMode="decimal"
                    lang="en"
                    dir="ltr"
                    value={field.value ?? ''}
                    // Arabic-Indic digits are converted to 0-9 as they are typed.
                    onChange={(e) => field.onChange(normalizeDigits(e.target.value))}
                    onBlur={field.onBlur}
                    placeholder="0.00"
                    disabled={isOpenPrice}
                    className={`${inputClass} ${isOpenPrice ? 'opacity-50' : ''}`}
                  />
                )}
              />
              {errors.price && <p className="text-xs text-posCloud-danger mt-1">{t(String(errors.price.message))}</p>}
            </div>
            <div>
              <label className={labelClass}>{t('category')}</label>
              <select {...register('category_id')} className={inputClass}>
                <option value="">{t('noCategory')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>{t('sku')}</label>
            <input placeholder={t('autoGenerated')} maxLength={64} {...register('sku')} className={inputClass} />
            {item?.sku_source === 'manual' && (
              <p className="text-xs text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary mt-1">{t('skuManualHint')}</p>
            )}
          </div>

          <div>
            <label className={labelClass}>{t('itemImage')}</label>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-16 h-16 rounded-lg border border-posCloud-border dark:border-posCloudDark-border bg-posCloud-background dark:bg-posCloudDark-background overflow-hidden flex items-center justify-center shrink-0">
                {imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  <ImagePlus className="w-6 h-6 text-posCloud-text-tertiary dark:text-posCloudDark-text-tertiary" aria-hidden />
                )}
              </div>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPickImage} />
              <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ImagePlus className="w-4 h-4" aria-hidden />}
                <span className="ms-1.5">{uploading ? t('uploadingImage') : imageUrl ? t('changeImage') : t('uploadImage')}</span>
              </Button>
              {imageUrl && !uploading && (
                <button type="button" aria-label={t('removeImage')} onClick={() => setValue('image_url', '', { shouldDirty: true, shouldValidate: true })} className="p-2 rounded-lg text-posCloud-danger hover:bg-posCloud-danger/10">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              )}
            </div>
            {uploadError && <p className="text-xs text-posCloud-danger mb-1">{uploadError}</p>}
            <label className={labelClass}>{t('imageUrl')}</label>
            <input type="url" dir="ltr" placeholder="https://" {...register('image_url')} className={inputClass} />
            {errors.image_url && <p className="text-xs text-posCloud-danger mt-1">{t('imageUrlInvalid')}</p>}
          </div>

          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm text-posCloud-text-secondary dark:text-posCloudDark-text-secondary cursor-pointer">
              <input type="checkbox" {...register('has_inventory')} className="w-4 h-4 accent-posCloud-primary" />
              {t('hasInventory')}
            </label>
            <label className="flex items-center gap-2 text-sm text-posCloud-text-secondary dark:text-posCloudDark-text-secondary cursor-pointer">
              <input type="checkbox" {...register('has_variants')} className="w-4 h-4 accent-posCloud-primary" />
              {t('hasVariants')}
            </label>
            <label className="flex items-center gap-2 text-sm text-posCloud-text-secondary dark:text-posCloudDark-text-secondary cursor-pointer">
              <input
                type="checkbox"
                {...register('is_open_price', {
                  // An open-price item has no fixed price: keep the stored price at 0.
                  onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                    if (e.target.checked) setValue('price', '0', { shouldValidate: true });
                  },
                })}
                className="w-4 h-4 accent-posCloud-primary"
              />
              {t('openPrice')}
            </label>
          </div>

          {/* Stock is never entered here — it's always derived from
              stock_levels via Goods Receipts / Stock Adjustments / Counts. */}
          {item && !item.has_variants && (
            <div>
              <label className={labelClass}>{t('stock')}</label>
              <div className={`${inputClass} bg-slate-50 dark:bg-white/5 cursor-not-allowed`}>
                {item.stock_quantity ?? 0}
              </div>
            </div>
          )}

          {serverError && (
            <p role="alert" className="text-sm text-posCloud-danger">{serverError}</p>
          )}

          <div className="flex gap-3 pt-2">
            <Button type="submit" disabled={isLoading} className="flex-1">
              {isLoading ? t('saving') : t('save')}
            </Button>
            <Button type="button" variant="outline" onClick={onClose} className="flex-1">
              {t('cancel')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}