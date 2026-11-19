import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ChemTrack | Lab Chemical Inventory",
  description: "Shared, searchable chemical inventory for research laboratories."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
