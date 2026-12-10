"use client";
import { useEffect, useRef, useState } from "react";
import { friendName, type FriendsApi } from "@/lib/useFriends";

type Props = { f: FriendsApi; onClose: () => void; onShow: (userId: string) => void; flash: (t: string) => void };

/** 친구 지도: 내 공유 코드, 친구 코드로 연결, 친구 목록 */
export default function FriendsSheet({ f, onClose, onShow, flash }: Props) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [name, setName] = useState(f.me?.nickname ?? "");
  const [arm, setArm] = useState<string | null>(null);
  const [armCode, setArmCode] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setName(f.me?.nickname ?? ""), [f.me?.nickname]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const myCode = f.me?.share_code ?? "";
  const shareText = `류리의 임장노트에서 서로 임장지도를 같이 봐요.\n내 공유 코드: ${myCode}\n${typeof location !== "undefined" ? location.origin : ""}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(myCode);
      flash("공유 코드를 복사했어요");
    } catch {
      flash("복사하지 못했어요. 코드를 길게 눌러 복사해 주세요");
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "류리의 임장노트", text: shareText });
      } catch {}
    } else {
      try {
        await navigator.clipboard.writeText(shareText);
        flash("초대 문구를 복사했어요. 메신저에 붙여 넣어 보내세요");
      } catch {}
    }
  }

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    const c = code.replace(/[^0-9a-z]/gi, "");
    if (c.length < 6) return setErr("코드 6자리를 넣어 주세요");
    setBusy(true);
    setErr("");
    try {
      const p = await f.add(c);
      setCode("");
      flash(`${friendName(p)}님과 연결했어요`);
      onShow(p.user_id);
    } catch (e) {
      setErr((e as Error).message);
      input.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function saveName() {
    const n = name.trim().slice(0, 20);
    if (!f.me || n === f.me.nickname) return;
    try {
      await f.rename(n);
      flash("이름을 바꿨어요");
    } catch (e) {
      flash((e as Error).message);
    }
  }

  if (f.error === "setup") {
    return (
      <Shell onClose={onClose}>
        <p className="note">
          친구 기능을 쓰려면 데이터베이스 설정이 한 번 더 필요해요. Supabase 대시보드 → SQL Editor 에서 저장소의 <b>supabase/friends.sql</b> 을 실행한 뒤 이 화면을 다시 열어 주세요.
        </p>
      </Shell>
    );
  }

  return (
    <Shell onClose={onClose}>
      <p className="note lead">코드로 연결한 친구와 서로의 단지 위치·호가·점수·메모·사진을 볼 수 있어요. 수정은 각자 자기 기록만 할 수 있어요.</p>

      <section className="fs-card">
        <h3>내 공유 코드</h3>
        {f.me ? (
          <>
            <div className="code-row">
              <output className="share-code" aria-label="내 공유 코드">{myCode}</output>
              <button className="btn" onClick={copy}>복사</button>
              <button className="btn pri" onClick={share}>보내기</button>
            </div>
            <label className="f">
              친구에게 보일 내 이름
              <input className="in" id="myName" value={name} maxLength={20} placeholder="예: 류리" onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()} />
            </label>
            <button
              className={`lnk sm${armCode ? " warn" : ""}`}
              onClick={async () => {
                if (!armCode) {
                  setArmCode(true);
                  setTimeout(() => setArmCode(false), 4000);
                  return;
                }
                setArmCode(false);
                try {
                  await f.resetCode();
                  flash("새 코드를 받았어요. 이미 연결된 친구는 그대로예요");
                } catch (e) {
                  flash((e as Error).message);
                }
              }}
            >
              {armCode ? "한 번 더 누르면 예전 코드는 못 써요" : "코드 새로 받기"}
            </button>
          </>
        ) : (
          <p className="note">{f.loading ? "불러오는 중…" : f.error || "불러오지 못했어요"}</p>
        )}
      </section>

      <section className="fs-card">
        <h3>친구 코드로 연결</h3>
        <form className="code-row" onSubmit={connect}>
          <input ref={input} className="in code-in" id="frCode" value={code} maxLength={8} autoCapitalize="characters" autoComplete="off" placeholder="친구의 6자리 코드" aria-label="친구 공유 코드" onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="btn pri" disabled={busy}>{busy ? "연결 중…" : "연결"}</button>
        </form>
        {err && <p className="note err" role="alert">{err}</p>}
      </section>

      <section className="fs-card">
        <h3>연결된 친구 <small>{f.friends.length}명</small></h3>
        {!f.friends.length && <p className="note">아직 연결된 친구가 없어요. 내 코드를 보내거나 친구 코드를 넣어 보세요.</p>}
        <ul className="fr-list">
          {f.friends.map((fr) => (
            <li key={fr.user_id} style={{ "--fc": fr.color } as React.CSSProperties}>
              <i className="dot" aria-hidden="true" />
              <div>
                <b>{friendName(fr)}</b>
                <small>단지 {fr.count}곳</small>
              </div>
              <label className="sw">
                <input type="checkbox" checked={fr.visible} onChange={(e) => f.toggle(fr.user_id, e.target.checked)} />
                <span>지도에 표시</span>
              </label>
              <button
                className={`lnk sm${arm === fr.user_id ? " warn" : ""}`}
                onClick={async () => {
                  if (arm !== fr.user_id) {
                    setArm(fr.user_id);
                    setTimeout(() => setArm((a) => (a === fr.user_id ? null : a)), 4000);
                    return;
                  }
                  try {
                    await f.remove(fr.user_id);
                    flash(`${friendName(fr)}님과 연결을 끊었어요`);
                  } catch (e) {
                    flash((e as Error).message);
                  }
                }}
              >
                {arm === fr.user_id ? "한 번 더" : "끊기"}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}

function Shell({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-dim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet gls" role="dialog" aria-modal="true" aria-label="친구 지도">
        <div className="sheet-hd">
          <h2>친구 지도</h2>
          <button className="x" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}
