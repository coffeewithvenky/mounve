import { commerce } from "@/lib/commerce";
import { catalogueColours, colourCards } from "@/lib/product-card";
import { HeroCampaign } from "@/components/home/HeroCampaign";
import { CategoryCards } from "@/components/home/CategoryCards";
import { FitStory } from "@/components/home/FitStory";
import { ColourFabric } from "@/components/home/ColourFabric";
import { ProductGrid } from "@/components/home/ProductGrid";
import { Lifestyle } from "@/components/home/Lifestyle";

export const metadata = { alternates: { canonical: "/" } };

export const revalidate = 300;

/** Section order follows the section map in Ref/SectionBoard.png (01–10). */
export default async function HomePage() {
  const products = await commerce.getProducts({ limit: 48 });
  const available = catalogueColours(products).map((c) => c.name);

  return (
    <>
      <HeroCampaign />
      <CategoryCards />
      <FitStory />
      <ColourFabric available={available} />
      <ProductGrid products={products.flatMap(colourCards).slice(0, 5)} />
      <Lifestyle />
    </>
  );
}
