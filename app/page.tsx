import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import ImjangApp from "@/components/ImjangApp";

export default async function Home() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  return <ImjangApp userId={data.user.id} email={data.user.email ?? ""} />;
}
