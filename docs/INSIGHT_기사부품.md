# INSIGHT 기사 공통 부품 (ap-)

2026-12-30 대표 결정: 기사마다 따로 만들던 디자인을 사이트 공통 부품으로 맞춘다.
정의는 `src/styles/global.css` 끝의 「INSIGHT 기사 공통 부품」 블록 하나다.

## 규칙

1. 기사 md 안에 `<style>` 을 쓰지 않는다. 기사 전용 접두어(k01-, a01-, k28- …)도 만들지 않는다.
2. 글자 크기를 기사에서 정하지 않는다. 부품이 정한 4단만 쓴다: 본문 / 주석(13~14px) / 라벨(12px) / 부제·큰 숫자.
3. 색은 INK 와 회색. 러스트(#B5502E)는 한 기사에 한 곳, 「TAG EIGHT の視点」(`.ap-take`) 또는 맺음 질문(`.ap-ask`)에만.
   주황 숫자, 주황 굵은 글자는 쓰지 않는다. 굵은 글자(`**…**`)는 검정으로 나온다.
4. 네모 테두리 상자와 둥근 버튼은 쓰지 않는다. 묶음은 가는 줄로 나누고, 버튼은 사이트 공통 `.btn` 을 쓴다.
5. 새 모양이 필요하면 기사에 쓰지 말고 이 블록에 부품으로 추가한 뒤 이 문서에 적는다.

## 부품

| 쓰임 | 마크업 |
|---|---|
| 제목 아래 부제 | `<p class="ap-sub">…</p>` |
| 첫 문단(리드) | `<p class="ap-lead">…</p>` |
| 숫자 세 개 | `<div class="ap-stats"><div><b>2,423<small>億円</small></b><span class="l">설명</span></div>…</div>` |
| 출처 한 줄 / 문장 속 출처 링크 | `<p class="ap-src">…</p>` / `<a class="ap-src" href>…</a>` |
| 도표 설명 | `<p class="ap-cap">…</p>` (figure 안에서는 `<figcaption class="ap-cap">`) |
| 가로 막대 | `<div class="ap-chart"><div class="ap-bar"><span class="k">이름</span><span class="ap-track"><i class="ap-fill" style="width:55%"></i></span><span class="v">55％</span></div>…</div>` |
| 막대 + 금액 열 | 머리 `<div class="ap-barhead"><span>品目</span><span></span><span>購入率</span><span>平均購入額</span></div>`, 줄은 `class="ap-bar ap-bar--amt"` 에 `<span class="amt">` 추가 |
| 막대 + 아래 한 줄 설명 | `<div class="ap-prow"><div class="ap-bar">…</div><p class="note"><b>머리말</b> — 설명</p></div>` |
| 줄로 나눈 문단 묶음 | `<div class="ap-rows"><div class="cd"><p>…</p></div>…</div>` |
| 경우별 정리(2열) | `<div class="ap-cases"><div class="cd"><span class="ph">① …</span><dl><dt>…</dt><dd>…</dd></dl></div>…</div>` |
| 항목 : 값 목록 | `<div class="ap-data"><p class="h">DATA｜…</p><ul><li>항목 <b>56%</b></li></ul></div>` |
| 도표 묶음 | `<figure class="ap-figure"><p class="fh"><span>FIGURE 01</span>제목</p>…<figcaption class="ap-cap">…</figcaption></figure>` |
| 글머리 사진(테두리 없이 넓게) | `<figure class="ap-hero"><img … style="object-position:100% 60%"><figcaption>イメージ</figcaption></figure>` (초점만 img 의 style 로) |
| 글머리 사진(출처는 사진 안) | `<figure class="ap-hero ap-hero--in"><img …><figcaption>イメージ　写真：Adobe Stock</figcaption></figure>` (AI 생성이면 `ap-fig--mono` 를 더하고 `イメージ・AI生成`) |
| 사진(AI 생성 이미지는 흑백) | `<figure class="ap-fig ap-fig--mono"><img …><figcaption>…</figcaption></figure>` |
| 화면 캡처 | `<figure class="ap-shot">` (세로로 긴 캡처는 `ap-shot ap-shot--tall`) |
| 문장이 들어가는 표 | `<table class="ap-tbl">`, 모바일에서 행을 쌓으려면 `ap-tbl ap-tbl--stack` + 각 `td` 에 `data-l="열 이름"` |
| 달력 도표(기간에 날짜 겹쳐 보기) | `<figure class="ap-figure ap-cal" style="--from:42.11%;--to:52.63%"><p class="fh">제목</p><div class="ap-cal__hd"><span>連休<b>4/3–4/6</b></span></div><ul><li class="on"><b>仙台</b><span class="ap-cal__tr" aria-hidden="true"><i style="left:…%;width:…%"></i></span><span class="v">4/5</span></li>…</ul><figcaption class="ap-cap">…</figcaption></figure>` |
| 인용한 물음 | `<div class="ap-q"><p>…</p></div>` |
| 두 갈래 비교 | `<div class="ap-two"><div><p class="pl">Seoul</p><p>…</p></div><div>…</div></div>` |
| 단계 흐름 | `<figure class="ap-flow"><figcaption>…</figcaption><p class="ap-key"><span><i></i>確定前</span><span><i class="on"></i>確定後</span></p><div class="ap-lane"><p class="nm">ホテル</p><ol><li>…</li></ol></div></figure>` |
| 휴대폰 알림 | `<div class="ap-lock"><div class="ap-push"><span class="ap-ico">AI</span><b>…</b></div></div>`, 문안까지 보일 때는 `<figure class="ap-msg">` |
| 하루의 시간 띠(밤→낮) | `<figure class="ap-day"><figcaption>…</figcaption><div class="ap-sky"><div class="a"><span class="tm">06:25</span><span class="tx">…</span></div><div class="b"><span class="tm">到着後</span><span class="tx">…</span></div><div class="c"><span class="tm">15:00</span><span class="tx">…</span></div></div></figure>` |
| 문안 예시(현지어 + 일본어 풀이) | `<figure class="ap-copy"><figcaption>…</figcaption><div class="in"><div lang="zh-Hant"><span>첫 줄</span><span>둘째 줄</span></div><p class="ja">…</p></div></figure>` (한국어는 `lang="ko"`) |
| TAG EIGHT の視点 | `<div class="ap-take"><p class="h">TAG EIGHT の視点</p> … <ol><li>…</li></ol><p class="b">…</p></div>` |
| 맺음 질문 | `<p class="ap-ask">…</p>` |
| 참고 자료 | `<div class="ap-ref">…</div>` (위에 줄을 그으려면 `ap-ref ap-ref--rule`) |
| 버튼 | `<a class="btn btn--long" href="/contact/?s=…"><span>…</span></a>` |
| 줄바꿈 금지 | `<span class="nb">…</span>` |

## 제목 줄바꿈

좁은 화면에서 제목을 특정 자리에서 끊고 싶으면 기사에 style 을 쓰지 말고 front matter 에 `titleMax: 11em` 처럼 폭을 적는다(600px 이하에서만 적용).
