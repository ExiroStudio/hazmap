import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Hazmap — Peta Bengkel Hidup & Pelaporan K3",
    template: "%s | Hazmap K3",
  },
  description:
    "Sistem Pelaporan K3 Bengkel Mobil dengan denah bengkel interaktif hidup, batas waktu eskalasi otomatis, dan asisten pelaporan tanpa saling menyalahkan.",
  openGraph: {
    title: "Hazmap — Peta Bengkel Hidup K3",
    description:
      "Laporkan potensi bahaya dan insiden bengkel dengan cepat melalui denah interaktif dan kode QR zona.",
    type: "website",
    locale: "id_ID",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const workshopName = process.env.WORKSHOP_NAME || "Bengkel Contoh Nusantara";

  return (
    <html
      lang="id"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full">
        <AppShell workshopName={workshopName}>{children}</AppShell>
      </body>
    </html>
  );
}
