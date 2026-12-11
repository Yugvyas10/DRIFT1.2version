import { Skeleton } from "@/components/ui/misc";

/** What a signed-in page shows while its data loads: the spine, the title row and the page's panels, as shapes. */
export default function Loading() {
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_minmax(0,1fr)]" aria-busy="true">
      <div className="h-14 bg-stamp md:sticky md:top-0 md:h-screen" />
      <main className="mx-auto w-full max-w-6xl px-5 py-8 sm:px-8 lg:px-10">
        <p role="status" className="sr-only">
          Loading…
        </p>
        <Skeleton className="h-4 w-56" />
        <div className="mt-4 border-b-2 border-ink pb-4">
          <Skeleton className="h-8 w-80 max-w-full" />
        </div>
        <div className="mt-8 space-y-6">
          <Skeleton className="h-28 w-full" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-16" />
            ))}
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      </main>
    </div>
  );
}
