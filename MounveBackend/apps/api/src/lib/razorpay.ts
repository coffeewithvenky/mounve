import Razorpay from 'razorpay';

if (process.env.NODE_ENV === 'production' && process.env.MOUNVE_CATALOG_ONLY !== 'true' && !process.env.RAZORPAY_KEY_ID) {
  throw new Error('RAZORPAY_KEY_ID must be set in production');
}
if (process.env.NODE_ENV === 'production' && process.env.MOUNVE_CATALOG_ONLY !== 'true' && !process.env.RAZORPAY_KEY_SECRET) {
  throw new Error('RAZORPAY_KEY_SECRET must be set in production');
}

export const razorpay = new Razorpay({
  // The SDK refuses to start without keys. In development only payments should fail.
  key_id: process.env.RAZORPAY_KEY_ID || 'rzp_test_missing',
  key_secret: process.env.RAZORPAY_KEY_SECRET || 'missing',
});

// The SDK's constructor never sets a timeout on the axios instance it builds
// internally (node_modules/razorpay/dist/api.js's _createConfig), so a stuck
// TCP connection to Razorpay would otherwise hang the request indefinitely —
// holding the checkout/refund handler (and, for checkout, its DB connection)
// open with it. Same reach-into-axios approach as the hostUrl override below,
// since the public constructor has no option for this either.
const api = razorpay.api as unknown as { rq: { defaults: { baseURL?: string; timeout?: number } } };
api.rq.defaults.timeout = 10000;

// The SDK's constructor hardcodes https://api.razorpay.com into the request
// client it builds (node_modules/razorpay/dist/razorpay.js) — `hostUrl` is
// accepted by the underlying API class but the public Razorpay constructor
// never forwards it, so there's no supported way to redirect it. Reaching
// into the axios instance it creates internally is the only way to point
// this at something else, which is only ever needed for the e2e test run
// (see apps/admin/e2e/backend.ts), where RAZORPAY_HOST_URL points it at a local fake
// Razorpay server instead of the real API.
if (process.env.RAZORPAY_HOST_URL) {
  api.rq.defaults.baseURL = process.env.RAZORPAY_HOST_URL;
}
