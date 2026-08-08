import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ARF-OS",
  description: "AI Research Hedge Fund Operating System",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="app-header">
          <a href="/strategies" className="app-header__brand">
            ARF-OS
          </a>
          <a href="/practice">Practice Arena</a>
          <a href="/portfolio">Portfolio Research</a>
        </header>
        <main className="app-main">{children}</main>
      </body>
    </html>
  );
}
