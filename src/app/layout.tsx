import type { ReactNode } from "react";
import "@/styles/main.scss";

export default function RootLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
