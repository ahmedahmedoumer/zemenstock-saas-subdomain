import { CreateStockForm } from "@/components/create-stock-form";
import { apexOrigin } from "@/lib/tenant";

const steps = [
  {
    title: "Name the business",
    text: "The name has to be unique. It is the address of that stock.",
  },
  {
    title: "We reserve the address",
    text: "Abebe Shop becomes abebe-shop on its own subdomain. Nobody else can take it.",
  },
  {
    title: "Sign in only there",
    text: "The password form opens on that subdomain. This site does not sign anyone in.",
  },
];

const features = [
  { title: "Products and warehouses", text: "Catalog, units, stock on hand, and transfers between warehouses." },
  { title: "Sales and purchases", text: "Invoices, drafts, returns, quotations, and the point of sale." },
  { title: "Money and people", text: "Payments, expenses, customers, suppliers, and the reports behind them." },
];

function exampleAddress() {
  const apex = apexOrigin();
  if (!apex) return "your-name.localhost:3000";
  try {
    return `your-name.${new URL(apex).host}`;
  } catch {
    return "your-name.localhost:3000";
  }
}

export function LandingSite() {
  const example = exampleAddress();
  return (
    <div className="min-h-screen bg-[#f4f6fb] text-zinc-800">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <a href="#top" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--theme)] text-white">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
              <path d="M12 3l2.2 6.2L21 12l-6.8 2.8L12 21l-2.2-6.2L3 12l6.8-2.8L12 3z" />
            </svg>
          </span>
          <span className="text-base font-semibold">Zemen Stock</span>
        </a>
        <a
          href="#create"
          className="rounded-full bg-[var(--theme)] px-4 py-2 text-sm font-semibold text-white hover:bg-[color-mix(in_srgb,var(--theme)_85%,black)]"
        >
          Create a stock
        </a>
      </header>

      <main id="top">
        <section className="mx-auto grid w-full max-w-6xl items-start gap-10 px-5 pb-16 pt-6 lg:grid-cols-[1.1fr_0.9fr] lg:pt-10">
          <div>
            <p className="text-sm font-semibold tracking-wide text-[var(--theme)]">One address per business</p>
            <h1 className="mt-3 max-w-xl text-4xl font-extrabold leading-tight text-zinc-900 sm:text-5xl">
              Start a stock with a name only your business can use
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-zinc-500">
              A new visitor can register a business here. After that, the books, the warehouse, and the sign-in page live on that business’s subdomain.
            </p>
            <ol className="mt-8 space-y-4">
              {steps.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm font-bold text-[var(--theme)] shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
                    {index + 1}
                  </span>
                  <span>
                    <span className="block font-semibold text-zinc-800">{step.title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-zinc-500">{step.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <section id="create" className="rounded-3xl border border-[#eef0f6] bg-white p-6 shadow-[0_16px_40px_rgba(15,23,42,0.06)] sm:p-8">
            <h2 className="text-xl font-semibold text-zinc-900">Create your stock</h2>
            <p className="mt-1 mb-6 text-sm text-zinc-400">The business name is the address. The owner email is the login, on that address only.</p>
            <CreateStockForm />
          </section>
        </section>

        <section className="border-t border-[#e7eaf3] bg-white">
          <div className="mx-auto grid w-full max-w-6xl gap-4 px-5 py-12 sm:grid-cols-3">
            {features.map((feature) => (
              <article key={feature.title} className="rounded-2xl bg-[#f4f6fb] px-5 py-5">
                <h2 className="font-semibold text-zinc-900">{feature.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-zinc-500">{feature.text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-5 py-8 text-sm text-zinc-400">
        Already registered? Open your business address, such as <span className="text-zinc-600">{example}</span>. Sign-in is not available on this host.{" "}
        <a href="/admin" className="text-zinc-500 hover:text-[var(--theme)] hover:underline">
          Admin
        </a>
      </footer>
    </div>
  );
}
