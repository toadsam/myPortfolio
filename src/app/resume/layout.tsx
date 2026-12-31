/**
 * /resume 과 /resume/<id> 공통 틀.
 *
 * 경력 안내 캐릭터(두꺼비)를 여기에 둔다. 레이아웃은 이력서와 상세 사이를 오가도 다시
 * 마운트되지 않아서, 답 아래 근거 링크를 눌러 상세로 넘어가도 대화가 남는다.
 *
 * 방문 신호(`VisitBeacon`)도 여기 둔다. 이력서를 열거나 상세로 넘어갈 때, PDF 를 받을 때
 * 한 건씩 보낸다. 화면에는 아무것도 그리지 않는다.
 */

import type {ReactNode} from "react";
import {CareerGuide} from "@/components/resumeV2/CareerGuide";
import {VisitBeacon} from "@/components/VisitBeacon";

export default function ResumeLayout({children}: {children: ReactNode}) {
  return (
    <>
      {children}
      <CareerGuide />
      <VisitBeacon />
    </>
  );
}
