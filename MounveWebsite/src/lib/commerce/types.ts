/**
 * Provider-neutral commerce contracts. Every adapter (Shopify, demo) maps its
 * data into these shapes so UI components never depend on a specific backend.
 */

export type Money = {
  /** Decimal string as returned by commerce APIs, e.g. "39.00". */
  amount: string;
  currencyCode: string;
};

export type Image = {
  url: string;
  alt: string;
  width: number;
  height: number;
};

export type SelectedOption = { name: string; value: string };

export type ProductOption = {
  /** Normalised option name: "Colour" and "Size" are recognised by the UI. */
  name: string;
  values: { name: string; swatch?: string }[];
};

export type ProductVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  /** Null when the provider does not expose inventory counts. */
  quantityAvailable: number | null;
  selectedOptions: SelectedOption[];
  price: Money;
  compareAtPrice: Money | null;
  image: Image | null;
};

/** Facts that must come from verified product data — never filled with guesses. */
export type ProductDetails = {
  fabric: string | null;
  care: string | null;
  fit: string | null;
};

export type Product = {
  id: string;
  handle: string;
  title: string;
  description: string;
  options: ProductOption[];
  variants: ProductVariant[];
  images: (Image & { colour?: string })[];
  priceRange: { min: Money; max: Money };
  availableForSale: boolean;
  details: ProductDetails;
  tags: string[];
  updatedAt: string;
};

export type Collection = {
  handle: string;
  title: string;
  description: string;
};

export type CartLine = {
  id: string;
  quantity: number;
  merchandise: {
    variantId: string;
    variantTitle: string;
    selectedOptions: SelectedOption[];
    productHandle: string;
    productTitle: string;
    image: Image | null;
    price: Money;
    /** Null when unknown; used to cap the quantity stepper. */
    quantityAvailable: number | null;
  };
  cost: Money;
};

export type Cart = {
  id: string;
  lines: CartLine[];
  totalQuantity: number;
  subtotal: Money;
  /** Null when checkout is not configured (demo mode). */
  checkoutUrl: string | null;
};

export type CommerceMode = "shopify" | "demo";

export interface CommerceProvider {
  mode: CommerceMode;
  getProducts(opts?: { collection?: string; query?: string; limit?: number }): Promise<Product[]>;
  getProduct(handle: string): Promise<Product | null>;
  getCollection(handle: string): Promise<Collection | null>;
  getCollections(): Promise<Collection[]>;
  getRelatedProducts(product: Product, limit?: number): Promise<Product[]>;

  getCart(cartId: string): Promise<Cart | null>;
  createCart(): Promise<Cart>;
  addToCart(cartId: string, lines: { variantId: string; quantity: number }[]): Promise<Cart>;
  updateCartLine(cartId: string, lineId: string, quantity: number): Promise<Cart>;
  removeCartLine(cartId: string, lineId: string): Promise<Cart>;
}

export class CommerceError extends Error {
  constructor(
    message: string,
    /** Safe to show to shoppers. */
    public readonly userMessage = "Something went wrong. Please try again.",
  ) {
    super(message);
    this.name = "CommerceError";
  }
}
