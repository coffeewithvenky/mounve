import { log } from './logger';

const BASE_URL = 'https://apiv2.shiprocket.in/v1/external';

// Shiprocket tokens are valid ~10 days; refresh a day early to be safe.
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000;

// Without this, a hung Shiprocket API would hang the admin's status-update
// request indefinitely, since none of these calls previously had a timeout.
const REQUEST_TIMEOUT_MS = 15000;

function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  return fetch(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.value;
  }

  // These must be a dedicated API user's credentials (Settings > API > Add
  // New API User in the Shiprocket dashboard), not the main account login.
  const email = process.env.SHIPROCKET_EMAIL;
  const password = process.env.SHIPROCKET_PASSWORD;
  if (!email || !password) {
    throw new Error('SHIPROCKET_EMAIL/SHIPROCKET_PASSWORD not configured');
  }

  const res = await fetchWithTimeout(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    throw new Error(`Shiprocket auth failed: ${res.status}`);
  }

  const data = (await res.json()) as { token: string };
  cachedToken = { value: data.token, expiresAt: Date.now() + TOKEN_TTL_MS };
  return cachedToken.value;
}

interface ShipmentOrderInput {
  orderNumber: string;
  createdAt: Date;
  subtotal: number;
  customerName: string;
  customerEmail: string;
  shippingAddress: {
    phone: string;
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  items: {
    productName: string;
    sku: string;
    quantity: number;
    unitPrice: number;
  }[];
}

export interface ShiprocketShipmentResult {
  // The Shiprocket-side order/shipment id. Always present once this resolves
  // to a non-null result — the caller persists it immediately so a shipment
  // whose AWB step failed is still findable in the Shiprocket dashboard.
  shipmentId: number;
  // null when the order was created on Shiprocket but courier/AWB assignment
  // failed — the admin then has a real Shiprocket order to finish manually,
  // rather than a silent dead end.
  trackingNumber: string | null;
  courierName: string | null;
  // Whether the courier pickup request went through. Only ever true when
  // trackingNumber is also set (pickup can't be requested without an AWB).
  // false means the admin still needs to schedule the pickup in the
  // Shiprocket dashboard — the shipment and label are otherwise fine.
  pickupScheduled: boolean;
}

function formatOrderDate(d: Date): string {
  // Shiprocket wants "YYYY-MM-DD HH:mm"
  return d.toISOString().slice(0, 16).replace('T', ' ');
}

// Requests a courier pickup for a shipment that already has an AWB. Never
// throws. Returns false (and logs) on any failure — the shipment and label
// are still fine, the admin just schedules the pickup in the dashboard.
// Shiprocket answers "already queued" with a non-2xx that's actually a
// success, so that case is treated as scheduled.
async function requestPickup(token: string, shipmentId: number, orderNumber: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(`${BASE_URL}/courier/generate/pickup`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_id: [shipmentId] }),
    });
    const body = await res.text();
    if (res.ok || /already|queue/i.test(body)) return true;

    log.warn(
      { orderNumber, shipmentId, status: res.status, body: body.slice(0, 200) },
      'Shiprocket pickup request failed — shipment is fine, admin needs to schedule the pickup manually'
    );
    return false;
  } catch (err) {
    log.warn({ orderNumber, shipmentId, err }, 'Shiprocket pickup request threw — schedule the pickup manually');
    return false;
  }
}

// Creates the order in Shiprocket, assigns a courier/AWB, then requests the
// pickup — the whole "mark Shipped" side in one call. Never throws.
//   - null                                          → nothing was created on
//                                                     Shiprocket's side (auth
//                                                     failed, order rejected)
//   - { trackingNumber: string, pickupScheduled }   → AWB assigned; pickup
//                                                     may or may not have gone
//                                                     through (see the flag)
//   - { trackingNumber: null }                      → order created but AWB
//                                                     assignment failed; the
//                                                     caller persists
//                                                     shipmentId so the
//                                                     half-done shipment is
//                                                     findable
// The status update itself is never blocked — a failure just means the admin
// finishes the shipment / schedules the pickup in the Shiprocket dashboard.
export async function createShipment(order: ShipmentOrderInput): Promise<ShiprocketShipmentResult | null> {
  const pickupLocation = process.env.SHIPROCKET_PICKUP_LOCATION;
  if (!pickupLocation) {
    log.warn('SHIPROCKET_PICKUP_LOCATION not configured, skipping auto-shipment');
    return null;
  }

  try {
    const token = await getToken();
    const totalUnits = order.items.reduce((sum, i) => sum + i.quantity, 0);

    const createRes = await fetchWithTimeout(`${BASE_URL}/orders/create/adhoc`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: order.orderNumber,
        order_date: formatOrderDate(order.createdAt),
        pickup_location: pickupLocation,
        billing_customer_name: order.customerName,
        billing_last_name: '',
        billing_address: order.shippingAddress.line1,
        billing_address_2: order.shippingAddress.line2 || '',
        billing_city: order.shippingAddress.city,
        billing_pincode: order.shippingAddress.postalCode,
        billing_state: order.shippingAddress.state,
        billing_country: order.shippingAddress.country === 'IN' ? 'India' : order.shippingAddress.country,
        billing_email: order.customerEmail,
        billing_phone: order.shippingAddress.phone,
        shipping_is_billing: true,
        order_items: order.items.map((item) => ({
          name: item.productName,
          sku: item.sku,
          units: item.quantity,
          selling_price: item.unitPrice,
        })),
        payment_method: 'Prepaid', // checkout only supports paid-upfront Razorpay orders
        sub_total: order.subtotal,
        // No per-product weight/dimensions are tracked in the catalog — these
        // are reasonable flat defaults for a t-shirt order, not measured.
        length: 25,
        breadth: 20,
        height: 3,
        weight: Math.max(0.3 * totalUnits, 0.3),
      }),
    });

    if (!createRes.ok) {
      log.error(
        { orderNumber: order.orderNumber, status: createRes.status, body: await createRes.text() },
        'Shiprocket order creation failed'
      );
      return null;
    }

    const createData = (await createRes.json()) as { shipment_id?: number };
    if (!createData.shipment_id) {
      log.error({ orderNumber: order.orderNumber, createData }, 'Shiprocket order creation returned no shipment_id');
      return null;
    }
    const shipmentId = createData.shipment_id;

    // From here on a Shiprocket order genuinely exists on their side. Every
    // failure path below returns { shipmentId, trackingNumber: null } rather
    // than null, so the caller persists shipmentId to the order and the
    // half-done shipment stays findable (and finishable) in the Shiprocket
    // dashboard instead of surviving only as a log line.
    const awbRes = await fetchWithTimeout(`${BASE_URL}/courier/assign/awb`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipment_id: shipmentId }),
    });

    if (!awbRes.ok) {
      log.error(
        { orderNumber: order.orderNumber, shipmentId, status: awbRes.status, body: await awbRes.text() },
        'Shiprocket AWB assignment failed — order created with no AWB, needs manual follow-up'
      );
      return { shipmentId, trackingNumber: null, courierName: null, pickupScheduled: false };
    }

    const awbData = (await awbRes.json()) as {
      response?: { data?: { awb_code?: string; courier_name?: string } };
    };
    const awbCode = awbData.response?.data?.awb_code;
    if (!awbCode) {
      log.error(
        { orderNumber: order.orderNumber, shipmentId, awbData },
        'Shiprocket AWB assignment returned no awb_code — order created with no AWB, needs manual follow-up'
      );
      return { shipmentId, trackingNumber: null, courierName: null, pickupScheduled: false };
    }

    const pickupScheduled = await requestPickup(token, shipmentId, order.orderNumber);

    return {
      shipmentId,
      trackingNumber: awbCode,
      courierName: awbData.response?.data?.courier_name || null,
      pickupScheduled,
    };
  } catch (err) {
    log.error({ orderNumber: order.orderNumber, err }, 'Shiprocket shipment creation threw');
    return null;
  }
}
