import type { Metadata } from "next";
import Link from "next/link";
import { Cinzel, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Boobs & Wrenches",
  description: "Art. Tools. Woodworking. 3D Printing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${cinzel.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#050607] text-[#E5E7EB]">
        <header className="sticky top-0 z-50 border-b border-[#2A2F35] bg-[#050607]/95 px-5 py-4 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 md:flex-row md:justify-between">
            <Link
              href="/"
              className="font-[family-name:var(--font-cinzel)] text-xl font-bold tracking-wide text-[#C9A24A]"
            >
              Boobs & Wrenches
            </Link>

            <nav
              aria-label="Main navigation"
              className="flex flex-wrap justify-center gap-x-5 gap-y-3 text-xs font-semibold uppercase tracking-[0.18em] sm:text-sm"
            >
              <Link
                href="/"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Home
              </Link>
              <Link
                href="/#tech"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                 Tech
              </Link>
              <Link
                href="/woodworking"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Woodworking
              </Link>

              <Link
                href="/3d-printing"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                3D Printing
              </Link>

              <Link
                href="/design"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Design
              </Link>

              <Link
                href="/writing"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Writing
              </Link>

              <Link
                href="/tools-for-sale"
                className="rounded-md bg-[#991B1B] px-3 py-1 text-white transition hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0C26B]"
              >
                Shop Tools
              </Link>
              <Link
                href="/notes"
                 className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Notes
              </Link>
               <Link
                href="/the-bench"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                The Bench &amp; Bytes
              </Link>

              <Link
                href="/#contact"
                className="text-[#A1A1AA] transition hover:text-[#E0C26B]"
              >
                Contact
              </Link>
            </nav>
          </div>
        </header>

        {children}

        <footer className="border-t border-[#2A2F35] bg-[#0B0D10] px-5 py-9 text-center">
          <div className="mx-auto max-w-6xl">
            <Link
              href="/"
              className="inline-block font-[family-name:var(--font-cinzel)] text-xl font-bold tracking-wide text-[#C9A24A] transition hover:text-[#E0C26B] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E0C26B] sm:text-2xl"
            >
              Boobs &amp; Wrenches
            </Link>
            <p className="mt-2 text-sm text-[#A1A1AA]">Art. Tools. Chaos.</p>
            <div className="mx-auto mt-6 w-full max-w-sm border-t border-[#393125] pt-5">
              <p className="text-sm font-medium leading-6 text-[#C9A24A]">
                Designed, engineered &amp; operated by Radix Veri.
              </p>
              <p className="mt-1 text-xs leading-5 text-[#A1A1AA]">
                Built with purpose. Secured by design.
              </p>
              <p className="mt-4 text-xs text-[#A1A1AA]">
                &copy; 2027 Boobs &amp; Wrenches
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}