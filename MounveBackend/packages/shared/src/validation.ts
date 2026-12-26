import { z } from 'zod';

// Lowercased everywhere, so sign-in works however the address is typed.
export const emailSchema = z.string().trim().toLowerCase().email('Invalid email address').max(255);
export const passwordSchema = z.string()
  .min(8, 'Password must be at least 8 characters')
  // bcrypt only uses the first 72 bytes, including for multi-byte characters.
  .refine((value) => new TextEncoder().encode(value).length <= 72, 'Password must be at most 72 UTF-8 bytes')
  .regex(/[A-Z]/, 'Password must contain an uppercase letter')
  .regex(/[a-z]/, 'Password must contain a lowercase letter')
  .regex(/[0-9]/, 'Password must contain a number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain a special character');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const sizeEnum = z.enum(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);

export const addToCartSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().min(0).max(10),
});

export const checkStockSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().min(1).max(10),
});

// A decimal fraction (0.05 = 5%), not a whole-number percentage — the admin
// UI converts what the admin types (e.g. "5") by dividing by 100 before this
// schema ever sees it. Capped at 0.5 (50%) as a sanity ceiling: India's
// highest GST slab is 28%, so anything past 50% is almost certainly a typo
// (entering "18" instead of "0.18"), not a real rate.
//
// Every field here is optional and each admin Settings card (Tax Rate,
// Shipping) saves independently — the refine() below just rejects an empty
// PATCH body rather than silently no-op'ing. Shipping prices are capped at
// ₹5,000 and the free-shipping threshold at ₹1,00,000 for the same reason
// the tax rate is capped: implausible values are almost always a typo, not
// a real business decision, and this catches it before it reaches checkout.
export const updateSettingsSchema = z
  .object({
    taxRate: z.number().min(0, 'Tax rate cannot be negative').max(0.5, 'Tax rate looks too high — enter it as a fraction, e.g. 0.05 for 5%').optional(),
    shippingPrices: z
      .object({
        STANDARD: z.number().min(0, 'Price cannot be negative').max(5000, 'That price looks too high'),
        EXPRESS: z.number().min(0, 'Price cannot be negative').max(5000, 'That price looks too high'),
      })
      .optional(),
    freeShippingThreshold: z.number().min(0, 'Threshold cannot be negative').max(100000, 'That threshold looks too high').optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'Provide at least one setting to update' });

// Mounve delivers within India only, so there is no country field.
export const checkoutSchema = z.object({
  contact: z.object({
    name: z.string().trim().min(2).max(100),
    email: emailSchema,
    phone: z
      .string()
      .trim()
      .regex(/^\+?[\d\s-]+$/, 'Invalid phone number')
      .refine((v) => /^\d{10,13}$/.test(v.replace(/\D/g, '')), 'Enter a phone number with at least 10 digits'),
  }),
  address: z.object({
    line1: z.string().trim().min(5).max(200),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    postalCode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
  }),
  shippingMethod: z.enum(['STANDARD', 'EXPRESS']),
  /** Total the shopper was shown, in paise. Checkout stops if it no longer matches. */
  expectedTotal: z.number().int().positive(),
});

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(200),
});

export const categorySchema = z.object({
  name: z.string().min(2).max(50).trim(),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase with hyphens'),
  description: z.string().max(500).trim().optional(),
});

export const createProductSchema = z.object({
  name: z.string().min(2).max(200).trim(),
  slug: z.string().min(2).max(200).regex(/^[a-z0-9-]+$/, 'Slug must be lowercase with hyphens'),
  description: z.string().min(10).max(5000).trim(),
  price: z.number().positive().max(100000),
  compareAtPrice: z.number().positive().max(100000).optional(),
  categoryId: z.string().uuid(),
  isFeatured: z.boolean().optional(),
});

export const updateProductSchema = createProductSchema
  .extend({
    /** null ends the sale. */
    compareAtPrice: z.number().positive().max(100000).nullable(),
    isActive: z.boolean(),
  })
  .partial();

export const createVariantSchema = z.object({
  size: sizeEnum,
  color: z.string().min(2).max(50).trim(),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid hex color'),
  sku: z.string().min(3).max(50),
  stock: z.number().int().min(0).max(99999),
  price: z.number().positive().optional(),
});

export const updateVariantSchema = createVariantSchema
  .extend({
    /** null goes back to the product's price. */
    price: z.number().positive().nullable(),
    /** The stock the form was showing. Stops an old form undoing sales made since. */
    expectedStock: z.number().int().min(0),
  })
  .partial()
  .refine((v) => v.stock === undefined || v.expectedStock !== undefined, {
    message: 'Send expectedStock when changing stock',
    path: ['expectedStock'],
  });

export const createImageSchema = z.object({
  url: z.string().url().max(2000),
  alt: z.string().min(2).max(200).trim(),
  order: z.number().int().min(0).max(999).optional(),
});

export const updateImageSchema = createImageSchema.partial();

export const refundSchema = z.object({
  // Omitted amount means "refund whatever is still refundable" — resolved
  // server-side since the client does not necessarily know the running
  // total already refunded on this order.
  amount: z.number().positive().optional(),
  reason: z.string().max(500).trim().optional(),
  /** Order items whose units go back on sale. */
  restockItemIds: z.array(z.string().uuid()).max(50).optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().max(500).trim().optional(),
  /** Both are required for a paid order; ignored for an unpaid one. */
  confirmRefund: z.boolean().optional(),
  restock: z.boolean().optional(),
});

export const resolvePaymentIssueSchema = z.object({
  /** What was done, e.g. the Razorpay refund ID. */
  note: z.string().trim().min(3).max(500),
});

export const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  category: z.string().optional(),
  size: sizeEnum.optional(),
  color: z.string().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc', 'popular']).default('newest'),
  search: z.string().max(200).optional(),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token is required'),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const updateProfileSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100).trim().optional(),
  avatar: z.string().url('Invalid avatar URL').max(500).optional(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AddToCartInput = z.infer<typeof addToCartSchema>;
export type CheckStockInput = z.infer<typeof checkStockSchema>;
export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type CreateVariantInput = z.infer<typeof createVariantSchema>;
export type UpdateVariantInput = z.infer<typeof updateVariantSchema>;
export type CreateImageInput = z.infer<typeof createImageSchema>;
export type UpdateImageInput = z.infer<typeof updateImageSchema>;
export type RefundInput = z.infer<typeof refundSchema>;
export type ProductQuery = z.infer<typeof productQuerySchema>;
