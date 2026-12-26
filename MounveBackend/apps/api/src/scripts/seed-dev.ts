import { prisma } from '@mounve/db';

// Placeholder catalogue for development. Prices and stock are not real.
if (process.env.NODE_ENV === 'production') throw new Error('seed-dev must not run in production');

const COLOURS = { Black: '#1F1C1B', White: '#F4F1EA', Brown: '#4B3026', 'Rose Pink': '#D9B0B1', Beige: '#D6C2A6' };
const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const NECKS = [
  { slug: 'move-v-neck', name: 'MOVE V-Neck', code: 'V' },
  { slug: 'move-round-neck', name: 'MOVE Round Neck', code: 'R' },
];

async function main() {
  const category = await prisma.category.upsert({
    where: { slug: 'tees' },
    update: {},
    create: { slug: 'tees', name: 'Tees' },
  });
  for (const { slug, name, code } of NECKS) {
    await prisma.product.upsert({
      where: { slug },
      update: {},
      create: {
        slug,
        name,
        description: "MOVE is Mounve's fitted tee for women.",
        price: 1490,
        categoryId: category.id,
        variants: {
          create: Object.entries(COLOURS).flatMap(([color, colorHex]) =>
            SIZES.map((size) => ({
              size,
              color,
              colorHex,
              sku: `MOVE-${code}-${color.replace(/\s/g, '').toUpperCase()}-${size}`,
              stock: 10,
            })),
          ),
        },
      },
    });
  }
  console.log(`Catalogue ready: ${NECKS.map((n) => n.slug).join(', ')}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
