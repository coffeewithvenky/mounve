"use client";

import Link from "next/link";
import { useState } from "react";
import { Field, FormDialog, LoadState, Notice, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { plural, slugify } from "@/lib/format";
import { useAction, useLoad } from "@/lib/hooks";
import type { Category, Data } from "@/lib/types";

export default function CategoriesPage() {
  const toast = useToast();
  const { body, error, loading, reload } = useLoad<Data<Category[]>>("/admin/categories");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ category: Category; name: string; mode: "rename" | "delete" }>();
  const adding = useAction();
  const changing = useAction();

  return (
    <>
      <p>
        <Link href="/products">All products</Link>
      </p>
      <h1>Categories</h1>
      <LoadState error={error} reload={reload} waiting={loading && !body} />
      {body && (
        <table>
          <tbody>
            {body.data.map((category) => (
              <tr key={category.id}>
                <td>{category.name}</td>
                <td className="muted">{plural(category._count.products, "product")}</td>
                <td className="num">
                  <button type="button" className="btn btn-quiet" aria-label={`Rename ${category.name}`} onClick={() => setEditing({ category, name: category.name, mode: "rename" })}>
                    Rename
                  </button>
                  {category._count.products === 0 && (
                    <button type="button" className="btn btn-quiet" aria-label={`Delete ${category.name}`} onClick={() => setEditing({ category, name: category.name, mode: "delete" })}>
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void adding.run(async () => {
            await api.post("/admin/categories", { name, slug: slugify(name) });
            setName("");
            toast("Category added");
            reload();
          });
        }}
      >
        <Field label="New category">{(id) => <input id={id} required minLength={2} maxLength={50} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {adding.error && <Notice tone="error">{adding.error}</Notice>}
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={adding.busy}>
            Add category
          </button>
        </div>
      </form>
      {editing && (
        <FormDialog
          title={editing.mode === "delete" ? `Delete ${editing.category.name}?` : "Rename category"}
          submitLabel={editing.mode === "delete" ? "Delete category" : "Save name"}
          danger={editing.mode === "delete"}
          busy={changing.busy}
          error={changing.error}
          onClose={() => {
            setEditing(undefined);
            changing.setError(undefined);
          }}
          onSubmit={() =>
            void changing.run(async () => {
              const path = `/admin/categories/${editing.category.id}`;
              if (editing.mode === "delete") await api.delete(path);
              else await api.patch(path, { name: editing.name });
              toast(editing.mode === "delete" ? "Category deleted" : "Category renamed");
              setEditing(undefined);
              reload();
            })
          }
        >
          {editing.mode === "rename" && (
            <Field label="Name">
              {(id) => <input id={id} required minLength={2} maxLength={50} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />}
            </Field>
          )}
        </FormDialog>
      )}
    </>
  );
}
