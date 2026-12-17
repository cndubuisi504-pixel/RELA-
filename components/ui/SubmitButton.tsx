"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingLabel,
  className = "btn btn-primary btn-block",
  pending: explicitPending,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  pending?: boolean;
}) {
  const status = useFormStatus();
  const isPending = explicitPending ?? status.pending;

  return (
    <button type="submit" disabled={isPending} className={className} aria-busy={isPending}>
      {isPending ? (
        <span className="flex items-center justify-center gap-2">
          <span
            aria-hidden
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span>{pendingLabel ?? "Working…"}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}
