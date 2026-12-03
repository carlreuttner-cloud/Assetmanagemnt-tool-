import { redirect } from "next/navigation";
import { pruefeZugriff } from "@/lib/auth/kontext";
import { einParam } from "@/lib/filter";

/** Zusammengeführt in die Monatsende-Übersicht (Finanzierung); alte Links führen dorthin. */
export default async function Weiterleitung({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await pruefeZugriff("gesellschaften");
  const g = einParam((await searchParams).g);
  redirect(g ? `/monatsende?g=${encodeURIComponent(g)}#g-${encodeURIComponent(g)}` : "/monatsende");
}
