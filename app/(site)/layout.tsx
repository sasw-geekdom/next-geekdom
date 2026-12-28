import { SiteNavbar } from "@/components/site/site-navbar";
import { SiteFooter } from "@/components/site/site-footer";
import { UtmCapture } from "@/components/site/utm-capture";
import { SmoothScroll } from "@/components/site/smooth-scroll";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-60 focus:rounded-lg focus:bg-graphite focus:px-4 focus:py-2 focus:text-bone"
      >
        Skip to content
      </a>
      <SmoothScroll />
      <UtmCapture />
      <SiteNavbar />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
