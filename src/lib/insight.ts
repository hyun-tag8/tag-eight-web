import { getCollection, type CollectionEntry } from 'astro:content';
import { LANGS, type Lang } from '../data/i18n';

export type Post = CollectionEntry<'insight'>;
export type Category = 'guide' | 'korea' | 'taiwan' | 'notice';

/** 하단 3행에 서는 분류. 순서가 곧 행 순서다 */
export const STREAM: Category[] = ['korea', 'taiwan', 'notice'];

/**
 * 분류별 목록 페이지의 URL 조각. /insight/korea 처럼 쓴다.
 *
 * ⚠ 기사 URL(/insight/<postId>)과 같은 층이다.
 *   postId 로 korea / taiwan / notice 를 쓰면 라우트가 충돌하므로,
 *   아래 isReservedSlug 로 막는다.
 */
export const CAT_SLUG: Record<'korea' | 'taiwan' | 'notice', string> = {
  korea: 'korea',
  taiwan: 'taiwan',
  notice: 'notice',
};

/** 분류 목록 URL 과 겹치는 postId 인지. 겹치면 기사 쪽 라우트를 만들지 않는다 */
export const isReservedSlug = (id: string) => Object.values(CAT_SLUG).includes(id);

const byDate = (a: Post, b: Post) => {
  if (a.data.featured !== b.data.featured) return a.data.featured ? -1 : 1;
  return b.data.date.getTime() - a.data.date.getTime();
};

/**
 * 이 postId 의 번역이 실제로 존재하는 언어 목록.
 * hreflang 과 푸터 언어 스위처가 쓴다 — langsFor(cases.ts)는 /works/ 만 알고
 * 기사 경로는 3언어 전부를 돌려주므로, ja 전용 기사가 404 를 가리키게 된다. (2026-09-04 실측)
 */
export async function langsForPost(postId: string): Promise<Lang[]> {
  const all = await getCollection('insight', (e) => !e.data.draft && e.data.postId === postId);
  return LANGS.filter((l) => all.some((e) => e.data.lang === l));
}

/** 공개된 글만. draft 는 빌드에서 제외한다 */
export async function getPosts(lang: Lang): Promise<Post[]> {
  const all = await getCollection('insight', (e) => !e.data.draft && e.data.lang === lang);
  return all.sort(byDate);
}

/**
 * 常設 해설 기사.
 * 검색·생성형 엔진에서 들어오는 착지점이라 목록 위쪽에 고정된다.
 */
export async function getGuides(lang: Lang): Promise<Post[]> {
  const all = await getPosts(lang);
  return all.filter((e) => e.data.category === 'guide');
}

/**
 * 3열 박스용. 열이 비어도 키는 남긴다 —
 * 台湾 열이 사라지면 「대만은 안 한다」로 읽히므로, 비어 있으면 준비중을 띄운다.
 */
export async function getStream(lang: Lang): Promise<Record<Category, Post[]>> {
  const all = await getPosts(lang);
  const out = { guide: [], korea: [], taiwan: [], notice: [] } as Record<Category, Post[]>;
  for (const e of all) out[e.data.category as Category].push(e);
  return out;
}

/**
 * 홈에 띄울 3건 — 분류마다 최신 1건씩.
 * 「최신 3건」으로 뽑으면 한국 글만 3개 뜨는 날이 생기고,
 * 그날은 대만을 다룬다는 신호가 사라진다.
 */
export async function getHomePicks(lang: Lang): Promise<{ cat: Category; post: Post }[]> {
  const s = await getStream(lang);
  return STREAM.map((c) => ({ cat: c, post: s[c][0] })).filter((x): x is { cat: Category; post: Post } => !!x.post);
}

/**
 * 홈의 3열 — 분류마다 최신 n건.
 * ⚠ 비어 있는 분류도 키를 남긴다. 열이 사라지면 「그 시장은 안 한다」로 읽힌다. (2026-08-27)
 */
export async function getHomeStream(lang: Lang, n = 3): Promise<{ cat: Category; posts: Post[] }[]> {
  const s = await getStream(lang);
  return STREAM.map((c) => ({ cat: c, posts: s[c].slice(0, n) }));
}

/**
 * 홈의 한 목록 — INSIGHT 페이지와 같은 줄 구성으로 n건.
 * 분류마다 최신 1건은 반드시 넣고, 남는 자리를 전체 최신순으로 채운 뒤 날짜순으로 세운다.
 * ⚠ 단순히 「최신 n건」으로 뽑으면 한국 글만 뜨는 날이 생기고, 그날은 대만을 다룬다는 신호가 사라진다.
 */
export async function getHomeList(lang: Lang, n = 5): Promise<{ cat: 'korea' | 'taiwan' | 'notice'; post: Post }[]> {
  const s = await getStream(lang);
  type Row = { cat: 'korea' | 'taiwan' | 'notice'; post: Post };
  const all: Row[] = STREAM.flatMap((c) => s[c].map((post) => ({ cat: c as Row['cat'], post })));
  const byNew = (a: Row, b: Row) => +b.post.data.date - +a.post.data.date;
  const heads = STREAM.map((c) => all.find((r) => r.cat === c)).filter((r): r is Row => !!r);
  const rest = all.filter((r) => !heads.includes(r)).sort(byNew);
  return [...heads, ...rest.slice(0, Math.max(0, n - heads.length))].sort(byNew);
}

/** NEW 배지가 붙는 기간(일). 판정은 브라우저에서 한다 — 아래 isFresh 주석 참조 */
export const NEW_DAYS = 7;

/**
 * INSIGHT 첫 화면의 대형 카드. 분류마다 최신 1건씩 — 최대 3장.
 *
 * 왜 「최신 3건」이 아니라 「분류마다 1건」인가 —
 *   최신순으로 뽑으면 한국 글만 3장이 되는 날이 생기고,
 *   그날 이 큰 자리에서 台湾을 다룬다는 신호가 사라진다.
 *   대만은 경쟁사가 다루지 않는 축이라, 여기서 빠지면 잃는 것이 크다.
 *
 * ⚠ guide 는 제외한다. 그쪽은 아래 블록에 상설되므로 여기서 또 나오면 중복이다.
 * ⚠ 순서는 STREAM(한국 → 대만 → お知らせ) 고정이다. 날짜순으로 섞으면
 *   넘길 때마다 순서가 바뀌어 「어디까지 봤는지」를 잃는다.
 */
export async function getLeads(lang: Lang): Promise<{ cat: Category; post: Post }[]> {
  const s = await getStream(lang);
  return STREAM.map((c) => ({ cat: c, post: s[c][0] }))
    .filter((x): x is { cat: Category; post: Post } => !!x.post);
}

/** 한 분류의 글 전체. 분류별 목록 페이지가 쓴다 */
export async function getByCategory(lang: Lang, cat: Category): Promise<Post[]> {
  const all = await getPosts(lang);
  return all.filter((e) => e.data.category === cat);
}

/** 그 글이 실제로 번역돼 있는 언어만. 없는 언어로 전환하면 404 가 된다 */
export async function langsOfPost(postId: string): Promise<Lang[]> {
  const all = await getCollection('insight', (e) => !e.data.draft && e.data.postId === postId);
  return all.map((e) => e.data.lang);
}

/** ISO 날짜(YYYY-MM-DD). NEW 판정을 브라우저에 넘길 때 쓴다 */
export function isoDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 2026.08.25 형식. 언어와 무관하게 같은 표기를 쓴다 */
export function fmtDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
}

/**
 * 공유 카드(og:image·twitter:image)와 구조화 데이터에 쓰는 기사 대표 사진. (2026-12-31)
 *   1. cover
 *   2. 없으면 본문에 처음 나오는 사진(<img> 또는 마크다운 이미지)
 *   3. 그것도 없으면 undefined → 부르는 쪽이 공통 /og.jpg 를 쓴다
 *
 * ⚠ 화면 캡처(.ap-shot)는 건너뛴다. 남의 서비스 화면과 상호명이 기사의 얼굴이 되면 안 된다.
 * ⚠ 이것 때문에 cover 를 채우지 말 것. cover 는 INSIGHT 첫 화면의 배경까지 바꾼다.
 * ⚠ SVG 는 SNS 카드가 읽지 못하므로 제외한다.
 */
export function shareImage(post: Post): string | undefined {
  if (post.data.cover) return post.data.cover;
  const body = (post.body ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<figure\b[^>]*\bap-shot\b[^>]*>[\s\S]*?<\/figure>/g, '');
  const found = body.matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']|!\[[^\]]*\]\(\s*([^\s)]+)/g);
  for (const m of found) {
    const src = m[1] ?? m[2];
    if (/\.(webp|jpe?g|png)$/i.test(src)) return src;
  }
  return undefined;
}
