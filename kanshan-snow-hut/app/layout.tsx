import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "看山雪屋",
  description: "看山雪屋知乎黑客松项目开发起点",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
