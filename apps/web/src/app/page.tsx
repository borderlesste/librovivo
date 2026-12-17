import { redirect } from "next/navigation";
import { currentAccount } from "@/server/http";

export const dynamic = "force-dynamic";

export default async function Home() {
  const acc = await currentAccount().catch(() => null);
  redirect(acc ? "/biblioteca" : "/acceso");
}
