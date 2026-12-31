"use client";

/**
 * 방문 신호를 보내는 보이지 않는 조각. 착륙장(`/`)과 이력서 틀(`/resume*`)에 하나씩 둔다.
 *
 * - `/` → 첫 화면, `/resume` → 이력서, `/resume/<id>` → 프로젝트 상세(제목은 화면의 h1 에서 읽는다).
 * - 문서 어디서든 PDF 내려받기 링크를 누르면 한 건 더 보낸다.
 *
 * 관리자 앱이 이 기록을 읽고, 이력서와 PDF 는 본인 휴대폰으로 알림이 간다
 * (`backend/app/services/visit_service.py`).
 */

import {usePathname} from "next/navigation";
import {useEffect} from "react";
import {sendVisit} from "@/lib/visitBeacon";

export function VisitBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/") sendVisit("landing_view");
    else if (pathname === "/resume") sendVisit("resume_view");
    else if (pathname?.startsWith("/resume/")) {
      const id = pathname.split("/")[2] ?? "";
      const title =
        document.querySelector(".pd4 h1, .mu4 h1")?.textContent?.trim() ?? "";
      sendVisit("project_detail", id, title.slice(0, 60) || id);
    }
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      if (href.toLowerCase().endsWith(".pdf")) sendVisit("resume_pdf");
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
