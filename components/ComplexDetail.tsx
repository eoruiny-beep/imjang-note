"use client";
import { useState } from "react";
import type { Complex, Photo, Unit } from "@/lib/types";
import { SCORE_CATS } from "@/lib/types";
import { avgScore, displayName, eok, jeonseRate, numOnly, today } from "@/lib/format";
import TradePanel from "./TradePanel";
import type { Summary } from "@/lib/molit";

type Props = {
  c: Complex;
  info?: Summary;
  photos: Photo[];
  save: string;
  onBack: () => void;
  onChange: (patch: Partial<Complex>) => void;
  onMove: () => void;
  onDelete: () => Promise<void>;
  onAddPhotos: (files: File[]) => Promise<void>;
  onRemovePhoto: (p: Photo) => Promise<void>;
  /** 친구 단지: 보기만 가능 */
  owner?: { name: string; color: string };
};

const saveLabel: Record<string, string> = { idle: "자동 저장", saving: "저장 중…", saved: "저장됨", error: "저장 실패 · 연결을 확인해 주세요" };

export default function ComplexDetail(props: Props) {
  if (props.owner) return <ReadOnlyDetail {...props} owner={props.owner} />;
  return <EditDetail {...props} />;
}

function EditDetail({ c, info, photos, save, onBack, onChange, onMove, onDelete, onAddPhotos, onRemovePhoto }: Props) {
  const [arm, setArm] = useState(false);
  const [uploading, setUploading] = useState("");
  const [big, setBig] = useState<string | null>(null);
  const a = avgScore(c);
  const units = c.units ?? [];

  const setUnit = (i: number, k: keyof Unit, v: string) => onChange({ units: units.map((u, j) => (j === i ? { ...u, [k]: numOnly(v) } : u)) });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(`사진 ${files.length}장 올리는 중…`);
    try {
      await onAddPhotos([...files]);
      setUploading("");
    } catch (e) {
      setUploading(`올리지 못했어요: ${(e as Error).message}`);
    }
  }

  const mapLink = `https://map.kakao.com/link/map/${encodeURIComponent(c.name)},${c.lat},${c.lng}`;
  const roadview = `https://map.kakao.com/link/roadview/${c.lat},${c.lng}`;

  return (
    <div className="dv">
      <div className="bk">
        <button className="lnk" onClick={onBack}>← 목록</button>
        <span className="st" role="status">{saveLabel[save] ?? ""}</span>
      </div>

      <section className="card">
        <input className="nmIn" id="nmIn" value={c.name} aria-label="단지명" onChange={(e) => onChange({ name: e.target.value })} />
        <p className="meta">{c.address || c.dong || "주소 없음"}{a ? ` · 평균 ${a.toFixed(1)}점` : ""}</p>
        <div className="tg">
          <button aria-pressed={c.fav} onClick={() => onChange({ fav: !c.fav })}>★ 관심단지</button>
          <button aria-pressed={c.visited} onClick={() => onChange({ visited: !c.visited, visit_date: !c.visited && !c.visit_date ? today() : c.visit_date })}>✓ 임장 완료</button>
          <button id="mv" onClick={onMove}>위치 다시 찍기</button>
        </div>
        <div className="links">
          <a href={mapLink} target="_blank" rel="noreferrer">카카오맵에서 보기</a>
          <a href={roadview} target="_blank" rel="noreferrer">로드뷰</a>
        </div>
      </section>

      <section className="card sec">
        <h2>단지 정보 <small>공공데이터 자동</small></h2>
        <Facts c={c} info={info} />
        <label className="f">방문일<input className="in" id="fDate" type="date" value={c.visit_date ?? ""} onChange={(e) => onChange({ visit_date: e.target.value || null, visited: e.target.value ? true : c.visited })} /></label>
      </section>

      <section className="card sec">
        <h2>실거래가 <small>국토부 신고 기준</small></h2>
        <TradePanel c={c} onPickName={(n) => onChange({ molit_name: n })} />
      </section>

      <section className="card sec">
        <h2>호가 기록 <small>현장·중개사무소에서 들은 값, 억 원</small></h2>
        <div className="ut h"><span>전용㎡</span><span className="s">매매</span><span className="j">전세</span><span>전세가율</span><span /></div>
        {units.map((u, i) => (
          <div className="ut" key={i}>
            <input className="in" id={`ua${i}`} inputMode="decimal" value={u.area} aria-label="전용면적" onChange={(e) => setUnit(i, "area", e.target.value)} />
            <input className="in" id={`us${i}`} inputMode="decimal" value={u.sale} aria-label="매매 호가" onChange={(e) => setUnit(i, "sale", e.target.value)} />
            <input className="in" id={`uj${i}`} inputMode="decimal" value={u.jeon} aria-label="전세 호가" onChange={(e) => setUnit(i, "jeon", e.target.value)} />
            <span className="rt">{jeonseRate(u) || "–"}</span>
            <button className="x" aria-label="평형 삭제" onClick={() => onChange({ units: units.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button className="add" onClick={() => onChange({ units: [...units, { area: "", sale: "", jeon: "" }] })}>+ 평형 추가</button>
      </section>

      <section className="card sec">
        <h2>체크리스트 <small>{a ? `평균 ${a.toFixed(1)} / 5` : "항목별 1~5점"}</small></h2>
        {SCORE_CATS.map((cat) => {
          const v = c.scores?.[cat] ?? 0;
          return (
            <div className="scr" key={cat}>
              <span>{cat}</span>
              <div className="stars" role="group" aria-label={`${cat} 점수`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} className={n <= v ? "f" : ""} aria-label={`${cat} ${n}점`} aria-pressed={n === v} onClick={() => onChange({ scores: { ...c.scores, [cat]: v === n ? 0 : n } })}>★</button>
                ))}
              </div>
              <em>{v || ""}</em>
            </div>
          );
        })}
      </section>

      <section className="card sec">
        <h2>메모</h2>
        <textarea className="in" id="fMemo" value={c.memo} placeholder="동선, 분위기, 중개사무소 이야기, 다음에 확인할 것" onChange={(e) => onChange({ memo: e.target.value })} />
      </section>

      <section className="card sec">
        <h2>현장 사진 <small>{photos.length}장</small></h2>
        <div className="pg">
          {photos.map((p, i) => (
            <figure key={p.id}>
              {p.url ? <img src={p.url} alt={`${c.name} 현장 사진 ${i + 1}`} onClick={() => setBig(p.url!)} /> : <span className="np">불러오는 중</span>}
              <button className="x" aria-label="사진 삭제" onClick={() => onRemovePhoto(p)}>✕</button>
            </figure>
          ))}
          <label className="up">
            + 촬영·추가
            <input type="file" accept="image/*" multiple onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </label>
        </div>
        {uploading && <p className="note">{uploading}</p>}
      </section>

      <div className="dz">
        <button className={`del${arm ? " arm" : ""}`} onClick={async () => { if (arm) await onDelete(); else { setArm(true); setTimeout(() => setArm(false), 4000); } }}>
          {arm ? "한 번 더 누르면 사진까지 삭제돼요" : "단지 삭제"}
        </button>
      </div>

      {big && (
        <div className="lb on" role="dialog" aria-label="사진 크게 보기" onClick={() => setBig(null)}>
          <img src={big} alt="" />
          <button aria-label="닫기">✕</button>
        </div>
      )}
    </div>
  );
}

function Facts({ c, info, extra }: { c: Complex; info?: Summary; extra?: React.ReactNode }) {
  return (
    <dl className="facts">
      <div><dt>준공</dt><dd>{info?.year || c.year ? `${info?.year || c.year}년` : info ? "정보 없음" : "불러오는 중…"}</dd></div>
      <div><dt>세대수</dt><dd>{info?.households ? `${info.households.toLocaleString("ko-KR")}세대` : c.households ? `${Number(c.households).toLocaleString("ko-KR")}세대` : info ? "정보 없음" : "불러오는 중…"}</dd></div>
      {extra}
    </dl>
  );
}

/** 친구 단지 보기: 입력칸 없이 기록만 보여 줌 */
function ReadOnlyDetail({ c, info, photos, onBack, owner }: Props & { owner: { name: string; color: string } }) {
  const [big, setBig] = useState<string | null>(null);
  const [molit, setMolit] = useState(c.molit_name);
  const a = avgScore(c);
  const units = (c.units ?? []).filter((u) => parseFloat(u.sale) > 0 || parseFloat(u.jeon) > 0);
  const mapLink = `https://map.kakao.com/link/map/${encodeURIComponent(c.name)},${c.lat},${c.lng}`;
  const roadview = `https://map.kakao.com/link/roadview/${c.lat},${c.lng}`;

  return (
    <div className="dv ro" style={{ "--fc": owner.color } as React.CSSProperties}>
      <div className="bk">
        <button className="lnk" onClick={onBack}>← 목록</button>
        <span className="who-tag"><i />{owner.name}의 기록 · 보기만</span>
      </div>

      <section className="card">
        <h2 className="nmRo">{displayName(c.name)}</h2>
        <p className="meta">{c.address || c.dong || "주소 없음"}{a ? ` · 평균 ${a.toFixed(1)}점` : ""}</p>
        <div className="bd">
          {c.visited ? <span className="b ok">임장 완료</span> : <span className="b todo">가볼 곳</span>}
          {c.fav && <span className="b fav">관심</span>}
        </div>
        <div className="links">
          <a href={mapLink} target="_blank" rel="noreferrer">카카오맵에서 보기</a>
          <a href={roadview} target="_blank" rel="noreferrer">로드뷰</a>
        </div>
      </section>

      <section className="card sec">
        <h2>단지 정보 <small>공공데이터 자동</small></h2>
        <Facts c={c} info={info} extra={<div><dt>방문일</dt><dd>{c.visit_date ? c.visit_date.replaceAll("-", ".") : "–"}</dd></div>} />
      </section>

      <section className="card sec">
        <h2>실거래가 <small>국토부 신고 기준</small></h2>
        <TradePanel c={{ ...c, molit_name: molit }} onPickName={setMolit} />
      </section>

      <section className="card sec">
        <h2>호가 기록 <small>{owner.name}이(가) 들은 값, 억 원</small></h2>
        {units.length ? (
          <>
            <div className="ut ro h"><span>전용㎡</span><span className="s">매매</span><span className="j">전세</span><span>전세가율</span></div>
            {units.map((u, i) => (
              <div className="ut ro" key={i}>
                <span>{u.area || "–"}</span>
                <span className="s">{eok(u.sale)}</span>
                <span className="j">{eok(u.jeon)}</span>
                <span className="rt">{jeonseRate(u) || "–"}</span>
              </div>
            ))}
          </>
        ) : (
          <p className="note">적은 호가가 없어요.</p>
        )}
      </section>

      <section className="card sec">
        <h2>체크리스트 <small>{a ? `평균 ${a.toFixed(1)} / 5` : "아직 점수 없음"}</small></h2>
        {SCORE_CATS.map((cat) => {
          const v = c.scores?.[cat] ?? 0;
          return (
            <div className="scr" key={cat}>
              <span>{cat}</span>
              <div className="stars" aria-label={`${cat} ${v ? `${v}점` : "점수 없음"}`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <b key={n} className={n <= v ? "f" : ""} aria-hidden="true">★</b>
                ))}
              </div>
              <em>{v || ""}</em>
            </div>
          );
        })}
      </section>

      <section className="card sec">
        <h2>메모</h2>
        {c.memo.trim() ? <p className="memo">{c.memo}</p> : <p className="note">메모가 없어요.</p>}
      </section>

      <section className="card sec">
        <h2>현장 사진 <small>{photos.length}장</small></h2>
        {photos.length ? (
          <div className="pg">
            {photos.map((p, i) => (
              <figure key={p.id}>
                {p.url ? <img src={p.url} alt={`${c.name} 현장 사진 ${i + 1}`} onClick={() => setBig(p.url!)} /> : <span className="np">불러오는 중</span>}
              </figure>
            ))}
          </div>
        ) : (
          <p className="note">사진이 없어요.</p>
        )}
      </section>

      {big && (
        <div className="lb on" role="dialog" aria-label="사진 크게 보기" onClick={() => setBig(null)}>
          <img src={big} alt="" />
          <button aria-label="닫기">✕</button>
        </div>
      )}
    </div>
  );
}
