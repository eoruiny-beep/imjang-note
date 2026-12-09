"use client";
import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

/**
 * 이메일 6자리 코드 로그인.
 * 링크 대신 코드를 쓰는 이유: 홈 화면에 설치한 앱(PWA)은 메일 링크를 눌러도
 * 앱이 아닌 사파리/크롬에서 열려 로그인이 앱으로 넘어오지 않기 때문.
 * 초대된 사람만 로그인 가능 (shouldCreateUser: false).
 */
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const sb = supabaseBrowser();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false } });
    setBusy(false);
    if (error) {
      setMsg(/not allowed|not found|Signups/i.test(error.message) ? "초대된 이메일만 로그인할 수 있어요." : `보내지 못했어요: ${error.message}`);
      return;
    }
    setStep("code");
    setMsg("메일로 받은 6자리 코드를 입력해 주세요.");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) {
      setMsg("코드가 맞지 않거나 만료됐어요. 다시 받아 주세요.");
      return;
    }
    window.location.replace("/");
  }

  return (
    <main className="login">
      <div className="login-card gls">
        <div className="brand">
          <i aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 22s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" fill="#fff"/><path d="M8.6 10.4 12 7.6l3.4 2.8v3.6H8.6z" fill="#6361fc"/><path d="M11.1 11.8h1.8V14h-1.8z" fill="#fff"/></svg></i>
          <b>류리의 임장노트</b>
        </div>
        <h1>로그인</h1>
        <p className="sub">초대받은 이메일로 로그인 코드를 받아요.</p>
        {step === "email" ? (
          <form onSubmit={send}>
            <label className="f" htmlFor="email">
              이메일
              <input className="in" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <button className="btn pri wide" disabled={busy}>
              {busy ? "보내는 중…" : "로그인 코드 받기"}
            </button>
          </form>
        ) : (
          <form onSubmit={verify}>
            <label className="f" htmlFor="code">
              6자리 코드
              <input className="in code" id="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button className="btn pri wide" disabled={busy}>
              {busy ? "확인 중…" : "로그인"}
            </button>
            <button type="button" className="lnk" onClick={() => { setStep("email"); setCode(""); setMsg(""); }}>
              이메일 다시 입력
            </button>
          </form>
        )}
        {msg && <p className="msg" role="status">{msg}</p>}
      </div>
    </main>
  );
}
