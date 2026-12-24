import { CreateStockForm } from "@/components/create-stock-form";

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f6fb] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-[#eef0f6] bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-8">
        <div className="mb-6">
          <h1 className="text-xl font-semibold text-zinc-800">Register a stock</h1>
          <p className="mt-1 text-sm text-zinc-400">The business name becomes the subdomain. Sign-in opens there, not on this host.</p>
        </div>
        <CreateStockForm />
        <a href="/" className="mt-4 inline-block text-sm text-[var(--theme)] hover:underline">
          Back to the landing page
        </a>
      </section>
    </main>
  );
}
