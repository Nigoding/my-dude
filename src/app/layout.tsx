import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agent Platform MVP",
  description: "A Claw-like chat workspace powered by Craft Agent and PI runtime."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
