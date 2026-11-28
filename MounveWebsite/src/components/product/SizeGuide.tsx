"use client";

import { useRef } from "react";
import { Icon } from "@/components/Icon";
import { SizeGuideTable } from "./SizeGuideTable";

export function SizeGuideButton() {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="linklike" style={{ justifySelf: "start" }} onClick={() => ref.current?.showModal()} aria-haspopup="dialog">
        Size guide
      </button>
      <dialog
        ref={ref}
        className="modal"
        aria-labelledby="size-guide-title"
        onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      >
        <div className="drawer__head">
          <h2 id="size-guide-title" className="drawer__title">
            Size guide
          </h2>
          <button type="button" className="icon-btn" onClick={() => ref.current?.close()} aria-label="Close size guide">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer__body">
          <SizeGuideTable />
        </div>
      </dialog>
    </>
  );
}
