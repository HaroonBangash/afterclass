import Link from "next/link";
import { Chat, Logo, Spark, Sticker, Together } from "@/components/brand/brand";

/** Shared frame for sign-in, registration and account recovery. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-grape p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo tone="white" />
        <div className="relative">
          <Spark className="float-slow absolute -top-24 right-6 h-16 w-16" />
          <h2 className="max-w-md font-display text-[2.5rem] font-bold leading-[1.05] tracking-tight">
            Student life is <span className="squiggle">better together.</span>
          </h2>
          <p className="mt-4 max-w-sm text-lg text-white/90">A place to find your people, learn from verified experts and get support that respects your own work.</p>
          <div className="mt-10 flex items-end gap-5">
            <Together className="h-20 w-auto" />
            <Chat className="h-20 w-auto" />
            <Sticker color="lime" tilt={6}>
              You&rsquo;ve got this
            </Sticker>
          </div>
        </div>
        <p className="text-sm text-white/80">For adults aged 18 and over. Learning support only — never assessed work done for you.</p>
      </aside>
      <div className="flex flex-col">
        <header className="flex items-center justify-between px-5 py-4 sm:px-8 lg:justify-end">
          <span className="lg:hidden">
            <Logo />
          </span>
          <Link href="/" className="link text-sm no-underline hover:underline">
            Back to afterclass
          </Link>
        </header>
        <main id="main" className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:px-8 sm:pt-10">
          <div className="w-full max-w-[28rem]">{children}</div>
        </main>
      </div>
    </div>
  );
}
