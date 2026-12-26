import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from '@mounve/db';
import type { UserRole } from '@mounve/db';
import { signAccessToken } from '../../lib/jwt';
import { hashToken, newCartToken } from '../../lib/tokens';

export async function createUser(
  overrides: { email?: string; name?: string; role?: UserRole } = {}
) {
  const email = overrides.email ?? `user-${randomUUID()}@example.com`;
  const user = await prisma.user.create({
    data: {
      email,
      name: overrides.name ?? 'Test User',
      // Cost factor 4 (vs. the app's real 12) — these are throwaway
      // fixture passwords, and bcrypt at 12 rounds noticeably slows a suite
      // that creates dozens of users.
      passwordHash: await hash('fixture-password', 4),
      role: overrides.role ?? 'CUSTOMER',
    },
  });
  const session = await prisma.refreshToken.create({
    data: { userId: user.id, token: hashToken(newCartToken()), expiresAt: new Date(Date.now() + 3600000) },
  });
  const accessToken = await signAccessToken({ sid: session.id, sub: user.id, email: user.email, role: user.role });
  return { user, accessToken };
}

export async function createAddress() {
  return prisma.address.create({
    data: {
      name: 'Test Recipient',
      phone: '9999999999',
      line1: '123 Test Street',
      city: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560001',
      country: 'IN',
    },
  });
}

export async function createProductWithVariant(
  overrides: { price?: number; stock?: number } = {}
) {
  const suffix = randomUUID();
  const category = await prisma.category.create({
    data: { name: `Category ${suffix}`, slug: `category-${suffix}` },
  });
  const product = await prisma.product.create({
    data: {
      name: 'Test Tee',
      slug: `test-tee-${suffix}`,
      description: 'A test product',
      price: overrides.price ?? 499,
      categoryId: category.id,
      images: { create: [{ url: 'https://example.com/test.jpg', alt: 'Test Tee', order: 0 }] },
    },
  });
  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      size: 'M',
      color: 'Black',
      colorHex: '#000000',
      sku: `SKU-${suffix}`,
      stock: overrides.stock ?? 10,
    },
  });
  return { product, variant };
}

/** Returns the bag and the raw token a shopper's cookie would hold. */
export async function createCartWithItem(opts: {
  productId: string;
  variantId: string;
  quantity?: number;
}) {
  const token = newCartToken();
  const cart = await prisma.cart.create({
    data: {
      tokenHash: hashToken(token),
      items: {
        create: [
          { productId: opts.productId, variantId: opts.variantId, quantity: opts.quantity ?? 1 },
        ],
      },
    },
    include: { items: true },
  });
  return { cart, token };
}

export const CONTACT = { name: 'Asha Rao', email: 'asha@example.com', phone: '9999999999' };
export const ADDRESS = { line1: '123 Test Street', city: 'Bengaluru', state: 'Karnataka', postalCode: '560001' };

// A PENDING/CONFIRMED order with items already reserved against a variant —
// the state that a real checkout leaves behind before payment confirmation,
// used as the starting point for cancel/refund tests.
export async function createOrder(opts: {
  cartId?: string;
  createdAt?: Date;
  addressId: string;
  variantId: string;
  productId: string;
  productName: string;
  quantity?: number;
  unitPrice?: number;
  status?: 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'SHIPPED' | 'CANCELLED';
  paymentStatus?: 'PENDING' | 'PAID';
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
}) {
  const quantity = opts.quantity ?? 1;
  const unitPrice = opts.unitPrice ?? 499;
  const subtotal = unitPrice * quantity;
  const suffix = randomUUID();

  return prisma.order.create({
    data: {
      orderNumber: `MV-TEST-${suffix}`,
      cartId: opts.cartId,
      createdAt: opts.createdAt,
      contactName: CONTACT.name,
      contactEmail: CONTACT.email,
      contactPhone: CONTACT.phone,
      shippingAddressId: opts.addressId,
      status: opts.status ?? 'PENDING',
      paymentStatus: opts.paymentStatus ?? 'PENDING',
      subtotal,
      shippingCost: 0,
      tax: 0,
      total: subtotal,
      razorpayOrderId: opts.razorpayOrderId,
      razorpayPaymentId: opts.razorpayPaymentId,
      items: {
        create: [
          {
            productId: opts.productId,
            variantId: opts.variantId,
            productName: opts.productName,
            productImage: '',
            size: 'M',
            color: 'Black',
            quantity,
            unitPrice,
            total: subtotal,
          },
        ],
      },
    },
    include: { items: true },
  });
}
