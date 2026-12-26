import { prisma } from '@mounve/db';
import { clearSettingsCacheForTests } from '../../lib/settings';

// Children before parents, because rows are deleted in this order.
const TABLES = [
  'Refund',
  'OrderItem',
  'Order',
  'CartItem',
  'Cart',
  'ProductImage',
  'ProductVariant',
  'Product',
  'Category',
  'Address',
  'AuditLog',
  'RefreshToken',
  'PasswordReset',
  'User',
  'StoreSetting',
];

// Every test file starts from a clean slate rather than tracking/deleting its
// own rows individually — simpler and immune to a forgotten cleanup leaking
// state into the next test.
export async function resetDb(): Promise<void> {
  // DELETE is far faster than TRUNCATE on tables this small.
  await prisma.$transaction(TABLES.map((t) => prisma.$executeRawUnsafe(`DELETE FROM "${t}"`)));
  // lib/settings.ts caches reads in-memory for 60s — a truncated DB doesn't
  // clear that cache, so without this a setting written by one test would
  // keep answering reads in the next one even though its row is gone.
  clearSettingsCacheForTests();
}
