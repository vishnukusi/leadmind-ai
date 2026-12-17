import { LoadingSkeleton } from "@/components/ui/core";

export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-content p-4 sm:p-6">
      <LoadingSkeleton rows={6} />
    </div>
  );
}
