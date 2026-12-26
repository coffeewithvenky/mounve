import type { OrderStatus, PaymentStatus, RefundStatus } from "@mounve/shared";

/** What /api/admin returns. Amounts are rupees. */
export interface OrderItem {
  id: string;
  productName: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  total: number;
  restockedAt: string | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  createdAt: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  refundNeeded: boolean;
  paymentIssue: string | null;
  subtotal: number;
  shippingCost: number;
  tax: number;
  total: number;
  shippingMethod: string;
  trackingNumber: string | null;
  shiprocketShipmentId: string | null;
  razorpayPaymentId: string | null;
  items: OrderItem[];
}

export interface Refund {
  id: string;
  amount: number;
  reason: string | null;
  status: RefundStatus;
  createdAt: string;
}

export interface OrderDetail extends Order {
  refunds: Refund[];
  shippingAddress: {
    name: string;
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postalCode: string;
  };
}

export interface TopProduct {
  id: string;
  name: string;
  revenue: number;
  unitsSold: number;
}

export interface Dashboard {
  toShip: number;
  refundNeeded: number;
  lowStock: { id: string; size: string; color: string; colorHex: string; stock: number; product: { id: string; name: string } }[];
  today: { revenue: number; orders: number };
  month: { revenue: number; orders: number };
  avgOrderValue: number;
  recentOrders: Order[];
  trends: { revenue: number | null };
}

export interface Sales {
  totalRevenue: number;
  totalOrders: number;
  avgOrderValue: number;
  revenueChangePct: number | null;
  revenueTrend: { date: string; revenue: number; orders: number }[];
  topProducts: TopProduct[];
}

export interface ProductRow {
  id: string;
  name: string;
  slug: string;
  category: string;
  price: number;
  compareAtPrice: number | null;
  stock: number;
  isActive: boolean;
}

export interface Variant {
  id: string;
  size: string;
  color: string;
  colorHex: string;
  sku: string;
  stock: number;
  price: number | null;
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string;
  order: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  compareAtPrice: number | null;
  categoryId: string;
  isActive: boolean;
  variants: Variant[];
  images: ProductImage[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  _count: { products: number };
}

export interface Settings {
  taxRate: number;
  shippingPrices: { STANDARD: number; EXPRESS: number };
  freeShippingThreshold: number;
}

export interface Me {
  id: string;
  name: string;
  email: string;
}

export interface Activity {
  id: string;
  action: string;
  createdAt: string;
  user: { name: string; email: string } | null;
}

export type Page<T> = { data: T[]; total: number; page: number; totalPages: number };
export type Data<T> = { data: T };
