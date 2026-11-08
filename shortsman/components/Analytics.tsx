import Script from "next/script";
import { UMAMI_ID, UMAMI_SRC } from "@/lib/analytics";

/** Umami tracker; renders nothing unless NEXT_PUBLIC_UMAMI_ID is set. */
export function Analytics() {
  if (!UMAMI_ID) return null;
  return <Script src={UMAMI_SRC} data-website-id={UMAMI_ID} strategy="afterInteractive" />;
}
