import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/** 메일의 로그인·가입 확인 링크를 눌렀을 때 들어오는 곳. 같은 브라우저에서 눌러야 함 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (code) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?e=link", url.origin));
  }
  return NextResponse.redirect(new URL("/", url.origin));
}
