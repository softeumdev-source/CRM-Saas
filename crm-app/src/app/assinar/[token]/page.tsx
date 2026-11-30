import type { Metadata } from "next";
import { AssinarDocumento } from "@/components/assinar/AssinarDocumento";

export const metadata: Metadata = {
  title: "Revisar e assinar",
  robots: { index: false, follow: false },
};

export default async function Assinar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <AssinarDocumento token={token} />;
}
