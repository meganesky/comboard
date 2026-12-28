import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "ComBoard" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
