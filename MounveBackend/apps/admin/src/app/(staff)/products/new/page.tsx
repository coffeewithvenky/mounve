"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ProductForm } from "@/components/ProductForm";
import { api } from "@/lib/api";
import type { Data, Product } from "@/lib/types";

export default function NewProductPage() {
  const router = useRouter();
  return (
    <>
      <p>
        <Link href="/products">All products</Link>
      </p>
      <h1>Add product</h1>
      <p className="muted">Save the details first. Then add colours, sizes and stock.</p>
      <ProductForm
        submitLabel="Add product"
        onSave={async (values) => {
          const { data } = await api.post<Data<Product>>("/admin/products", { ...values, compareAtPrice: values.compareAtPrice ?? undefined });
          router.replace(`/products/${data.id}`);
        }}
      />
    </>
  );
}
