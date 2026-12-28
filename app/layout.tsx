import type { Metadata } from "next";
import "./style.css";
export const metadata: Metadata = {
  title: "Quote Desk | Request board",
  description: "Post and browse local service requests across the UAE.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
