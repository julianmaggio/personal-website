import type { ReactNode } from "react";
import type { Metadata } from "@core/client/meta";
import { RouteProgress } from "@core/client/RouteProgress";
import { useThemeShortcut } from "@core/client/theme";
import { VercelTelemetry } from "@core/client/VercelTelemetry";
import "@/styles/main.scss";

export const metadata: Metadata = {
  metadataBase: "https://www.julianmaggio.com",
  title: {
    default: "Julian Maggio",
    template: "%s — Julian Maggio",
  },
  description:
    "Building things for the web. Personal website and API of Julian Maggio.",
  authors: [{ name: "Julian Maggio", url: "https://www.julianmaggio.com" }],
  creator: "Julian Maggio",
  openGraph: {
    type: "website",
    siteName: "Julian Maggio",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
  },
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf8f5" },
    { media: "(prefers-color-scheme: dark)", color: "#161513" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  useThemeShortcut("d");

  return (
    <>
      <RouteProgress />
      {children}
      <VercelTelemetry />
    </>
  );
}
