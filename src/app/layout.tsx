import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "梦色列车 · Little trip around the world",
  description: "搭乘梦色列车（Yumeiro Train），收藏世界各地的心动风景，开启属于你的 Little trip around the world。",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
