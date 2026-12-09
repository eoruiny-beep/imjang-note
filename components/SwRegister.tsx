"use client";
import { useEffect } from "react";

/** 홈 화면 설치·오프라인 첫 화면용 서비스워커 등록 */
export default function SwRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
