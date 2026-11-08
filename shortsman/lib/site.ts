// Public site settings. NEXT_PUBLIC_* values are inlined at build time.
export const SITE = {
  name: "Shortsman",
  tagline: "Less blah. More aha.",
  description: "Turn overexplained AI responses into clear, concise answers in seconds.",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://shortsman.xyz",
  /** Shown on the privacy page; hidden when unset. */
  contactEmail: process.env.NEXT_PUBLIC_CONTACT_EMAIL || "",
  /** External feedback form (e.g. Tally); the footer link hides when unset. */
  feedbackUrl: process.env.NEXT_PUBLIC_FEEDBACK_URL || "",
  groqDataUrl: "https://console.groq.com/docs/your-data",
  groqPrivacyUrl: "https://groq.com/privacy-policy",
};
