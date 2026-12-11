"use client";

/**
 * A small modal built on the native <dialog> element, so focus trapping,
 * Escape-to-close and the backdrop come from the browser. Used for actions
 * that need a reason or a confirmation before they run.
 */
import { useRef, type ReactNode } from "react";
import { cx } from "@/lib/format";

export function DialogButton({
  label,
  title,
  children,
  variant = "secondary",
  size,
  className,
}: {
  label: ReactNode;
  title: string;
  children: ReactNode;
  variant?: "primary" | "lime" | "secondary" | "danger" | "quiet";
  size?: "sm";
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={cx("btn", `btn-${variant}`, size === "sm" && "btn-sm", className)} onClick={() => ref.current?.showModal()}>
        {label}
      </button>
      <dialog
        ref={ref}
        aria-label={title}
        className="m-auto w-[min(34rem,calc(100vw-2rem))] rounded-xl border-[1.5px] border-ink bg-white p-0 text-ink backdrop:bg-black/70"
        onClick={(event) => {
          // A click on the backdrop (the dialog element itself) closes it.
          if (event.target === ref.current) ref.current?.close();
        }}
      >
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 className="text-xl font-bold">{title}</h2>
            <button type="button" className="btn btn-quiet btn-sm -mr-2 -mt-1" onClick={() => ref.current?.close()} aria-label="Close">
              ✕
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  );
}
