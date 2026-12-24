export function PlaceholderPage({ title }: { title: string }) {
  return (
    <section className="rounded-2xl bg-white p-8 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
      <h1 className="text-xl font-semibold text-zinc-800">{title}</h1>
      <p className="mt-2 text-sm text-zinc-500">
        Open Products to manage the catalog.
      </p>
    </section>
  );
}
