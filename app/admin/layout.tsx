import type { Metadata } from "next";
import "./admin.css";

export const metadata: Metadata = {
  title: "UnLost Admin — ABV-IIITM Lost & Found",
  description: "Restricted testing and configuration console for UnLost.",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
