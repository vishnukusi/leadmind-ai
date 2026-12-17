"use client";

import { ErrorState } from "@/components/ui/core";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-xl items-center justify-center p-6">
      <ErrorState
        message={error.message || "Something went wrong while rendering this view."}
        retry={reset}
      />
    </div>
  );
}
