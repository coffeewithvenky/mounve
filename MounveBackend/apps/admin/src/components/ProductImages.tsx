"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { ProductImage } from "@/lib/types";
import { Field, FormDialog, Notice, useToast } from "./ui";

export function ProductImages({ productPath, images, onChanged }: { productPath: string; images: ProductImage[]; onChanged: () => void }) {
  const toast = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState("");
  const [removing, setRemoving] = useState<ProductImage>();
  const upload = useAction();
  const change = useAction();

  return (
    <>
      <p className="muted">The shop currently shows its own photo set, so images added here are kept for later and don&apos;t appear to shoppers yet.</p>
      {images.length > 0 && (
        <ul className="images">
          {images.map((image, i) => (
            <li key={image.id}>
              {/* Uploads live on the API's own address, so next/image has nothing to add. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt={image.alt} loading="lazy" />
              <div className="actions">
                {i === 0 ? (
                  <span className="muted">Main image</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-quiet"
                    disabled={change.busy}
                    onClick={() =>
                      void change.run(async () => {
                        const order = [image, ...images.filter((x) => x.id !== image.id)].map((x, position) => ({ id: x.id, order: position }));
                        await api.patch(`${productPath}/images/reorder`, { order });
                        onChanged();
                      })
                    }
                  >
                    Make main
                  </button>
                )}
                <button type="button" className="btn btn-quiet" aria-label={`Delete image: ${image.alt}`} onClick={() => setRemoving(image)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {change.error && !removing && <Notice tone="error">{change.error}</Notice>}
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void upload.run(async () => {
            const file = fileInput.current?.files?.[0];
            if (!file) throw new Error("Choose an image.");
            if (file.size > 7.5 * 1024 * 1024) throw new Error("The image must be smaller than 7.5 MB.");
            const form = new FormData();
            form.append("file", file);
            form.append("alt", alt);
            await api.post(`${productPath}/images/upload`, form);
            setAlt("");
            if (fileInput.current) fileInput.current.value = "";
            toast("Image added");
            onChanged();
          });
        }}
      >
        <div className="field-row">
          <Field label="Image" hint="JPEG, PNG, WebP or GIF, up to 7.5 MB.">
            {(id, hintId) => <input id={id} aria-describedby={hintId} ref={fileInput} type="file" required accept="image/jpeg,image/png,image/webp,image/gif" />}
          </Field>
          <Field label="What it shows" hint="Read aloud to people who can't see it.">
            {(id, hintId) => <input id={id} aria-describedby={hintId} required minLength={2} maxLength={200} value={alt} onChange={(e) => setAlt(e.target.value)} />}
          </Field>
        </div>
        {upload.error && <Notice tone="error">{upload.error}</Notice>}
        <div className="actions">
          <button type="submit" className="btn" disabled={upload.busy}>
            {upload.busy ? "Uploading…" : "Add image"}
          </button>
        </div>
      </form>
      {removing && (
        <FormDialog
          title="Delete this image?"
          submitLabel="Delete image"
          danger
          busy={change.busy}
          error={change.error}
          onClose={() => setRemoving(undefined)}
          onSubmit={() =>
            void change.run(async () => {
              await api.delete(`${productPath}/images/${removing.id}`);
              setRemoving(undefined);
              toast("Image deleted");
              onChanged();
            })
          }
        >
          <p>{removing.alt}</p>
        </FormDialog>
      )}
    </>
  );
}
