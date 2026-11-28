import "server-only";
import {
  CommerceError,
  type Cart,
  type CommerceProvider,
  type Image,
  type Money,
  type Product,
  type ProductVariant,
} from "./types";

/**
 * Shopify Storefront API adapter. Enabled when SHOPIFY_STORE_DOMAIN and
 * SHOPIFY_STOREFRONT_ACCESS_TOKEN are set. Checkout is Shopify-hosted via
 * cart.checkoutUrl, so no payment data ever touches this app.
 *
 * Optional product metafields (namespace "mounve"): fabric, care, fit —
 * shown on product pages only when present.
 */

const domain = process.env.SHOPIFY_STORE_DOMAIN;
const token = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN;
const version = process.env.SHOPIFY_API_VERSION || "2025-07";

export const shopifyConfigured = Boolean(domain && token);

type GqlResponse<T> = { data?: T; errors?: { message: string }[] };

async function shopifyFetch<T>(query: string, variables: Record<string, unknown> = {}, cache?: "no-store"): Promise<T> {
  if (!domain || !token) throw new CommerceError("Shopify is not configured");
  const res = await fetch(`https://${domain}/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Storefront-Access-Token": token },
    body: JSON.stringify({ query, variables }),
    ...(cache ? { cache } : { next: { revalidate: 300, tags: ["shopify"] } }),
  });
  if (!res.ok) throw new CommerceError(`Shopify HTTP ${res.status}`);
  const json = (await res.json()) as GqlResponse<T>;
  if (json.errors?.length) throw new CommerceError(json.errors.map((e) => e.message).join("; "));
  if (!json.data) throw new CommerceError("Shopify returned no data");
  return json.data;
}

/* ---------- GraphQL ---------- */

const IMAGE = `url altText width height`;
const MONEY = `amount currencyCode`;

const PRODUCT_FRAGMENT = `
fragment ProductFields on Product {
  id handle title description availableForSale updatedAt tags
  options { name optionValues { name swatch { color } } }
  priceRange { minVariantPrice { ${MONEY} } maxVariantPrice { ${MONEY} } }
  images(first: 20) { nodes { ${IMAGE} } }
  variants(first: 100) {
    nodes {
      id title availableForSale quantityAvailable
      selectedOptions { name value }
      price { ${MONEY} }
      compareAtPrice { ${MONEY} }
      image { ${IMAGE} }
    }
  }
  fabric: metafield(namespace: "mounve", key: "fabric") { value }
  care: metafield(namespace: "mounve", key: "care") { value }
  fit: metafield(namespace: "mounve", key: "fit") { value }
}`;

const CART_FRAGMENT = `
fragment CartFields on Cart {
  id checkoutUrl totalQuantity
  cost { subtotalAmount { ${MONEY} } }
  lines(first: 100) {
    nodes {
      id quantity
      cost { totalAmount { ${MONEY} } }
      merchandise {
        ... on ProductVariant {
          id title quantityAvailable
          selectedOptions { name value }
          price { ${MONEY} }
          image { ${IMAGE} }
          product { handle title }
        }
      }
    }
  }
}`;

/* ---------- Mapping ---------- */

type ShopifyImage = { url: string; altText: string | null; width: number; height: number } | null;
type ShopifyProduct = {
  id: string;
  handle: string;
  title: string;
  description: string;
  availableForSale: boolean;
  updatedAt: string;
  tags: string[];
  options: { name: string; optionValues: { name: string; swatch: { color: string | null } | null }[] }[];
  priceRange: { minVariantPrice: Money; maxVariantPrice: Money };
  images: { nodes: NonNullable<ShopifyImage>[] };
  variants: {
    nodes: {
      id: string;
      title: string;
      availableForSale: boolean;
      quantityAvailable: number | null;
      selectedOptions: { name: string; value: string }[];
      price: Money;
      compareAtPrice: Money | null;
      image: ShopifyImage;
    }[];
  };
  fabric: { value: string } | null;
  care: { value: string } | null;
  fit: { value: string } | null;
};

/** Normalise "Color" → "Colour" and "Neck" → "Neck type" so the UI handles one spelling. */
const optionName = (n: string) => (/^colou?r$/i.test(n) ? "Colour" : /^neck(\s*type)?$/i.test(n) ? "Neck type" : n);

function mapImage(img: ShopifyImage, fallbackAlt: string): Image | null {
  if (!img) return null;
  return { url: img.url, alt: img.altText || fallbackAlt, width: img.width, height: img.height };
}

function mapProduct(p: ShopifyProduct): Product {
  const variants: ProductVariant[] = p.variants.nodes.map((v) => ({
    id: v.id,
    title: v.title,
    availableForSale: v.availableForSale,
    quantityAvailable: v.quantityAvailable,
    selectedOptions: v.selectedOptions.map((o) => ({ name: optionName(o.name), value: o.value })),
    price: v.price,
    compareAtPrice: v.compareAtPrice,
    image: mapImage(v.image, p.title),
  }));
  // Tag images with the colour of the first variant that uses them.
  const colourByUrl = new Map<string, string>();
  for (const v of variants) {
    const colour = v.selectedOptions.find((o) => o.name === "Colour")?.value;
    if (v.image && colour && !colourByUrl.has(v.image.url)) colourByUrl.set(v.image.url, colour);
  }
  return {
    id: p.id,
    handle: p.handle,
    title: p.title,
    description: p.description,
    availableForSale: p.availableForSale,
    updatedAt: p.updatedAt,
    tags: p.tags,
    options: p.options.map((o) => ({
      name: optionName(o.name),
      values: o.optionValues.map((v) => ({ name: v.name, swatch: v.swatch?.color ?? undefined })),
    })),
    priceRange: { min: p.priceRange.minVariantPrice, max: p.priceRange.maxVariantPrice },
    images: p.images.nodes.map((img) => ({
      ...mapImage(img, p.title)!,
      colour: colourByUrl.get(img.url),
    })),
    variants,
    details: { fabric: p.fabric?.value ?? null, care: p.care?.value ?? null, fit: p.fit?.value ?? null },
  };
}

type ShopifyCart = {
  id: string;
  checkoutUrl: string;
  totalQuantity: number;
  cost: { subtotalAmount: Money };
  lines: {
    nodes: {
      id: string;
      quantity: number;
      cost: { totalAmount: Money };
      merchandise: {
        id: string;
        title: string;
        quantityAvailable: number | null;
        selectedOptions: { name: string; value: string }[];
        price: Money;
        image: ShopifyImage;
        product: { handle: string; title: string };
      };
    }[];
  };
};

function mapCart(c: ShopifyCart): Cart {
  return {
    id: c.id,
    checkoutUrl: c.checkoutUrl,
    totalQuantity: c.totalQuantity,
    subtotal: c.cost.subtotalAmount,
    lines: c.lines.nodes.map((l) => ({
      id: l.id,
      quantity: l.quantity,
      cost: l.cost.totalAmount,
      merchandise: {
        variantId: l.merchandise.id,
        variantTitle: l.merchandise.title,
        selectedOptions: l.merchandise.selectedOptions.map((o) => ({ name: optionName(o.name), value: o.value })),
        productHandle: l.merchandise.product.handle,
        productTitle: l.merchandise.product.title,
        image: mapImage(l.merchandise.image, l.merchandise.product.title),
        price: l.merchandise.price,
        quantityAvailable: l.merchandise.quantityAvailable,
      },
    })),
  };
}

type UserErrors = { userErrors: { message: string }[] };
function assertNoUserErrors(r: UserErrors) {
  if (r.userErrors.length) {
    const msg = r.userErrors.map((e) => e.message).join("; ");
    throw new CommerceError(msg, msg);
  }
}

/* ---------- Provider ---------- */

export const shopifyProvider: CommerceProvider = {
  mode: "shopify",

  async getProducts({ collection, query, limit = 48 } = {}) {
    if (collection && collection !== "all") {
      const sortKey = collection === "new-in" ? "CREATED" : "COLLECTION_DEFAULT";
      const data = await shopifyFetch<{ collection: { products: { nodes: ShopifyProduct[] } } | null }>(
        `${PRODUCT_FRAGMENT}
        query($handle: String!, $first: Int!, $sortKey: ProductCollectionSortKeys!, $reverse: Boolean!) {
          collection(handle: $handle) { products(first: $first, sortKey: $sortKey, reverse: $reverse) { nodes { ...ProductFields } } }
        }`,
        { handle: collection, first: limit, sortKey, reverse: collection === "new-in" },
      );
      return (data.collection?.products.nodes ?? []).map(mapProduct);
    }
    const data = await shopifyFetch<{ products: { nodes: ShopifyProduct[] } }>(
      `${PRODUCT_FRAGMENT}
      query($first: Int!, $query: String) { products(first: $first, query: $query) { nodes { ...ProductFields } } }`,
      { first: limit, query: query ?? null },
    );
    return data.products.nodes.map(mapProduct);
  },

  async getProduct(handle) {
    const data = await shopifyFetch<{ product: ShopifyProduct | null }>(
      `${PRODUCT_FRAGMENT} query($handle: String!) { product(handle: $handle) { ...ProductFields } }`,
      { handle },
    );
    return data.product ? mapProduct(data.product) : null;
  },

  async getCollection(handle) {
    if (handle === "all") return { handle: "all", title: "Shop all", description: "" };
    const data = await shopifyFetch<{ collection: { handle: string; title: string; description: string } | null }>(
      `query($handle: String!) { collection(handle: $handle) { handle title description } }`,
      { handle },
    );
    return data.collection;
  },

  async getCollections() {
    const data = await shopifyFetch<{ collections: { nodes: { handle: string; title: string; description: string }[] } }>(
      `query { collections(first: 50) { nodes { handle title description } } }`,
    );
    return data.collections.nodes;
  },

  async getRelatedProducts(product, limit = 4) {
    const data = await shopifyFetch<{ productRecommendations: ShopifyProduct[] | null }>(
      `${PRODUCT_FRAGMENT} query($id: ID!) { productRecommendations(productId: $id) { ...ProductFields } }`,
      { id: product.id },
    );
    return (data.productRecommendations ?? []).slice(0, limit).map(mapProduct);
  },

  async getCart(cartId) {
    const data = await shopifyFetch<{ cart: ShopifyCart | null }>(
      `${CART_FRAGMENT} query($id: ID!) { cart(id: $id) { ...CartFields } }`,
      { id: cartId },
      "no-store",
    );
    return data.cart ? mapCart(data.cart) : null;
  },

  async createCart() {
    const data = await shopifyFetch<{ cartCreate: UserErrors & { cart: ShopifyCart } }>(
      `${CART_FRAGMENT} mutation { cartCreate { cart { ...CartFields } userErrors { message } } }`,
      {},
      "no-store",
    );
    assertNoUserErrors(data.cartCreate);
    return mapCart(data.cartCreate.cart);
  },

  async addToCart(cartId, lines) {
    const data = await shopifyFetch<{ cartLinesAdd: UserErrors & { cart: ShopifyCart } }>(
      `${CART_FRAGMENT} mutation($cartId: ID!, $lines: [CartLineInput!]!) {
        cartLinesAdd(cartId: $cartId, lines: $lines) { cart { ...CartFields } userErrors { message } }
      }`,
      { cartId, lines: lines.map((l) => ({ merchandiseId: l.variantId, quantity: l.quantity })) },
      "no-store",
    );
    assertNoUserErrors(data.cartLinesAdd);
    return mapCart(data.cartLinesAdd.cart);
  },

  async updateCartLine(cartId, lineId, quantity) {
    const data = await shopifyFetch<{ cartLinesUpdate: UserErrors & { cart: ShopifyCart } }>(
      `${CART_FRAGMENT} mutation($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
        cartLinesUpdate(cartId: $cartId, lines: $lines) { cart { ...CartFields } userErrors { message } }
      }`,
      { cartId, lines: [{ id: lineId, quantity }] },
      "no-store",
    );
    assertNoUserErrors(data.cartLinesUpdate);
    return mapCart(data.cartLinesUpdate.cart);
  },

  async removeCartLine(cartId, lineId) {
    const data = await shopifyFetch<{ cartLinesRemove: UserErrors & { cart: ShopifyCart } }>(
      `${CART_FRAGMENT} mutation($cartId: ID!, $lineIds: [ID!]!) {
        cartLinesRemove(cartId: $cartId, lineIds: $lineIds) { cart { ...CartFields } userErrors { message } }
      }`,
      { cartId, lineIds: [lineId] },
      "no-store",
    );
    assertNoUserErrors(data.cartLinesRemove);
    return mapCart(data.cartLinesRemove.cart);
  },
};
