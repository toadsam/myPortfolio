/**
 * 닫아 둔 프로젝트의 상세 주소로 바로 들어왔을 때 (2026-12-07 본인 결정).
 *
 * `/resume` 의 회색 카드는 링크가 아니지만, 예전에 보낸 주소나 검색 결과로 들어오는 사람이 있다.
 * 그 사람에게 빈 404 대신 왜 닫았는지를 같은 문구(PAUSE_NOTE)로 말한다.
 * 본문 데이터(RICH_DATA)는 지우지 않았으므로 OPEN_IDS 에 id 를 더하면 그대로 다시 열린다.
 */

import Link from "next/link";
import {PAUSE_NOTE} from "../resumeV2Data";
import "./pausedDetail.css";

export function PausedDetail({title}: {title: string}) {
  return (
    <main className="pzd">
      <div className="pzd-card">
        <Link className="pzd-back" href="/resume#projects">
          ← 이력서
        </Link>
        <span className="pzd-tag">{PAUSE_NOTE.tag}</span>
        <h1>{title}</h1>
        <p className="pzd-lead">
          이 프로젝트의 상세 페이지는 잠시 닫아 두었습니다.
        </p>
        {PAUSE_NOTE.body.map(line => (
          <p key={line}>{line}</p>
        ))}
        <p className="pzd-promise">{PAUSE_NOTE.promise}</p>
        <p className="pzd-open">{PAUSE_NOTE.open}</p>
        <Link className="pzd-btn" href="/resume#projects">
          열어 둔 프로젝트 보기
        </Link>
      </div>
    </main>
  );
}
