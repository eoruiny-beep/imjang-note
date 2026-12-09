import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

/** 이메일 로그인 링크를 눌렀을 때 들어오는 곳 (코드로 로그인하는 경우에는 쓰이지 않음) */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  if (code) {
    const sb = await supabaseServer();
    await sb.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(new URL("/", url.origin));
}
