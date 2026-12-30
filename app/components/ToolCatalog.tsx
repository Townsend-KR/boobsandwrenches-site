import Image from "next/image";
import Link from "next/link";
import type { SitePage } from "../projectData";

const inquiry = (product: string) =>
  "mailto:kara@boobsandwrenches.com?subject=" +
  encodeURIComponent("Tool inquiry: " + product) +
  "&body=" + encodeURIComponent("Hello, I am interested in " + product + ". Please confirm availability, the final price, and pickup or shipping options.\n\n");

export default function ToolCatalog({ page }: { page: SitePage }) {
  return (
    <main className="min-h-screen bg-[#050607] px-5 py-10 text-[#E5E7EB] md:py-14">
      <div className="mx-auto max-w-6xl">
        <header className="mb-9 rounded-2xl border border-[#9C7730] bg-[#151012] p-6 md:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#E0C26B]">The Great Biscuit Bailout of 2026</p>
          <h1 className="mt-3 text-4xl font-bold text-[#F9EBD0] md:text-6xl">Tools for sale</h1>
          <p className="mt-3 text-xl font-semibold">Buy a tool. Support a hound.</p>
          <p className="mt-4 max-w-3xl leading-7 text-[#D4D4D8]">{page.intro}</p>
        </header>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {page.prices.map((item) => (
            <article key={item.name} className="flex flex-col overflow-hidden rounded-xl border border-[#353535] bg-[#141619]">
              {item.images?.[0] && (
                <div className="relative aspect-[4/3] bg-[#0c0c0c]">
                  <Image src={item.images[0].src} alt={item.images[0].alt} fill sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 33vw" className="object-contain" />
                </div>
              )}
              <div className="flex flex-1 flex-col p-5">
                <h2 className="text-xl font-bold text-[#F9EBD0]">{item.name}</h2>
                <p className="mt-3 text-lg font-semibold text-[#E0C26B]">{item.price}</p>
                <p className="mt-3 whitespace-pre-line text-sm leading-6 text-[#D4D4D8]">{item.description}</p>
                <p className="mt-4 text-xs text-[#A1A1AA]">Confirm availability and exact configuration before purchasing.</p>
                <a href={inquiry(item.name)} className="mt-5 inline-flex min-h-12 items-center justify-center rounded-lg bg-[#991B1B] px-4 py-3 text-center font-semibold text-white hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0C26B]">Check availability / request invoice</a>
              </div>
            </article>
          ))}
        </div>
        <section aria-labelledby="payment-heading" className="mt-10 rounded-2xl border border-[#353535] bg-[#141619] p-6 md:p-8">
          <h2 id="payment-heading" className="text-2xl font-bold text-[#E0C26B]">How purchases work</h2>
          <ol className="mt-5 list-decimal space-y-3 pl-6 text-[#D4D4D8]">
            <li>Contact us about the specific tool and confirm the exact package.</li>
            <li>We confirm availability, pickup or shipping, and the complete price before payment.</li>
            <li>When payment is arranged, online card payments use a Square-hosted invoice or checkout link. Do not send card details by email or message.</li>
            <li>Pickup or shipment is arranged after the payment status is verified.</li>
          </ol>
          <p className="mt-5 text-sm leading-6 text-[#A1A1AA]">Online self-service checkout is not enabled on this site. No card details are requested or collected here.</p>
        </section>
        <Link href="/" className="mt-8 inline-flex text-[#E0C26B] underline underline-offset-4">Back to Boobs &amp; Wrenches</Link>
      </div>
    </main>
  );
}
