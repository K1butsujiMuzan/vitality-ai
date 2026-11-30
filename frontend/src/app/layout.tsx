import type { Metadata } from "next";
import '../styles/styles.scss'

export const metadata: Metadata = {
  title: "Vitality Ai",
  description: "Vitality Ai app",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
