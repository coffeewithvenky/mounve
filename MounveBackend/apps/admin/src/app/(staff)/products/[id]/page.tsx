"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AddVariants } from "@/components/AddVariants";
import { ProductForm } from "@/components/ProductForm";
import { ProductImages } from "@/components/ProductImages";
import { StockGrid } from "@/components/StockGrid";
import { FormDialog, LoadState, useToast } from "@/components/ui";
import { VariantList } from "@/components/VariantList";
import { api } from "@/lib/api";
import { useAction, useLoad } from "@/lib/hooks";
import type { Data, Product } from "@/lib/types";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const path = `/admin/products/${encodeURIComponent(id)}`;
  const { body, error, loading, reload } = useLoad<Data<Product>>(path);
  const [confirming, setConfirming] = useState<"hide" | "delete">();
  const action = useAction();
  if (!body) return <LoadState error={error} reload={reload} waiting={loading} />;

  const product = body.data;
  const setActive = (isActive: boolean) =>
    action.run(async () => {
      await api.patch(path, { isActive });
      setConfirming(undefined);
      toast(isActive ? "Now showing in the shop" : "Hidden from the shop");
      reload();
    });

  return (
    <>
      <p>
        <Link href="/products">All products</Link>
      </p>
      <div className="title-row">
        <h1>{product.name}</h1>
        <div className="actions">
          <span className="muted">{product.isActive ? "In the shop" : "Hidden from the shop"}</span>
          <button type="button" className="btn" disabled={action.busy} onClick={() => (product.isActive ? setConfirming("hide") : void setActive(true))}>
            {product.isActive ? "Hide from shop" : "Show in shop"}
          </button>
        </div>
      </div>
      <LoadState error={error} reload={reload} waiting={false} />

      <section>
        <h2>Stock</h2>
        {product.variants.length > 0 && <StockGrid productPath={path} variants={product.variants} onSaved={reload} />}
        <AddVariants productPath={path} product={product} onAdded={reload} />
      </section>
      {product.variants.length > 0 && (
        <section>
          <h2>Special prices and removal</h2>
          <VariantList productPath={path} variants={product.variants} price={product.price} onChanged={reload} />
        </section>
      )}
      <section>
        <h2>Details</h2>
        <ProductForm
          product={product}
          submitLabel="Save details"
          onSave={async ({ name, description, price, compareAtPrice, categoryId }) => {
            await api.patch(path, { name, description, price, compareAtPrice, categoryId });
            toast("Details saved. The shop updates within a minute.");
            reload();
          }}
        />
      </section>
      <section>
        <h2>Images</h2>
        <ProductImages productPath={path} images={product.images} onChanged={reload} />
      </section>
      <section>
        <h2>Delete product</h2>
        <p className="muted">Only a product nobody has ordered can be deleted. Hide the others instead, so past orders stay complete.</p>
        <button type="button" className="btn btn-danger-quiet" onClick={() => setConfirming("delete")}>
          Delete product
        </button>
      </section>

      {confirming === "hide" && (
        <FormDialog title={`Hide ${product.name}?`} submitLabel="Hide from shop" busy={action.busy} error={action.error} onClose={() => setConfirming(undefined)} onSubmit={() => void setActive(false)}>
          <p>Shoppers can&apos;t see or buy it, including anyone who already has it in their bag. Stock and past orders stay as they are.</p>
        </FormDialog>
      )}
      {confirming === "delete" && (
        <FormDialog
          title={`Delete ${product.name}?`}
          submitLabel="Delete product"
          danger
          busy={action.busy}
          error={action.error}
          onClose={() => setConfirming(undefined)}
          onSubmit={() =>
            void action.run(async () => {
              await api.delete(path);
              toast(`${product.name} deleted`);
              router.replace("/products");
            })
          }
        >
          <p>This removes its stock, prices and images for good.</p>
        </FormDialog>
      )}
    </>
  );
}
