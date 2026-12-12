/**
 * 문의 폼 수신 — Cloudflare Pages Function
 * ----------------------------------------------------------------
 * POST /api/contact
 *
 * 2통을 보낸다.
 *   ① 담당자 통지  → info@tag-8.com
 *   ② 자동응답     → 문의자 (reply-to 는 info@tag-8.com)
 *
 * 자동응답이 핵심이다. 일본 B2B 에서는 폼 송신 후 확인 메일이 없으면
 * 담당자가 「보내진 건가?」로 남고, 稟議 회람용 기록도 남지 않는다.
 *
 * 발송 경로는 3가지를 지원한다. 아래 우선순위로 자동 선택된다.
 *
 *   ① Google Apps Script  GAS_URL + GAS_TOKEN   ← 현재 이쪽
 *   ② Brevo               BREVO_API_KEY
 *   ③ Resend              RESEND_API_KEY
 *
 * 왜 Apps Script 인가 (2026-08-21)
 * ----------------------------------------------------------------
 * tag-8.com 의 DNS 는 Cloudflare 가 아니라 eNom(Google Workspace 리셀러)에 있다.
 * eNom 의 Host Records 는 A / AAAA / CNAME / TXT 만 지원하고 **MX 를 만들 수 없다.**
 * Resend 는 Return-Path 용 MX(send.tag-8.com)를 필수로 요구하므로 인증이 불가능했다.
 * Brevo 는 TXT 만으로 되지만, 관리할 외부 업체가 하나 늘어난다.
 *
 * → 이미 쓰고 있는 Google Workspace 가 대신 보내게 한다.
 *   · DNS 작업 0줄 — eNom 을 아예 건드리지 않는다
 *   · 신규 가입 0건 — 계정·청구서·약관이 늘지 않는다
 *   · 도달률 최고 — Google 이 자기 인프라에서 서명해 보낸다
 *   · 발신 주소가 info@tag-8.com 그 자체가 된다
 *
 * 구조
 *   방문자 → Cloudflare Function → (HTTPS) → Apps Script → Gmail 발송
 *
 * ⚠ 이 사이트에는 script.google.com 에 배포된 부품이 하나 있다.
 *   소스는 docs/gas-mailer.gs, 설정 절차는 CONTACT_SETUP.md.
 *   Workspace 계정이 사라지면 폼도 멈춘다.
 *
 * 필요한 환경변수 (Cloudflare Pages → Settings → Environment variables)
 *   GAS_URL          Apps Script 웹앱 URL (https://script.google.com/macros/s/.../exec)
 *   GAS_TOKEN        임의의 긴 문자열. Apps Script 쪽과 같은 값이어야 한다
 *   MAIL_TO          통지 수신 주소       기본값 info@tag-8.com
 *   MAIL_FROM        표시용 발신자명       기본값 TAG EIGHT <no-reply@tag-8.com>
 *                    ※ Apps Script 경로에서는 이름만 쓰이고 주소는 Workspace 계정이 된다
 */

import { t as siteText } from '../../src/data/i18n';

interface Env {
  GAS_URL?: string;
  GAS_TOKEN?: string;
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  MAIL_TO?: string;
  MAIL_FROM?: string;
  TURNSTILE_SECRET?: string;
}

/** 발송사에 넘기기 전의 공통 형태 */
interface Mail {
  fromName: string;
  fromEmail: string;
  to: string;
  replyTo: string;
  subject: string;
  html: string;
}

type Lang = 'ja' | 'ko' | 'zh-TW';

const LIMITS = { company: 120, name: 80, email: 160, subject: 120, message: 4000 };

/** 자동응답 문면. 사이트와 같은 3개 언어 */
const REPLY: Record<Lang, { subject: string; greet: (n: string) => string; body: string[]; sign: string[] }> = {
  ja: {
    subject: 'お問い合わせありがとうございます｜TAG EIGHT',
    greet: (n) => `${n} 様`,
    body: [
      'このたびは TAG EIGHT へお問い合わせいただき、誠にありがとうございます。',
      '以下の内容で承りました。担当者より2営業日以内にご連絡いたします。',
      '※ 本メールは自動送信です。ご返信いただいてもお受けできません。',
    ],
    sign: ['TAG EIGHT合同会社', '〒102-0083 東京都千代田区麹町1-6-30 VORT半蔵門PLUS 13階', 'TEL 03-6272-6190 / https://tag-8.com'],
  },
  ko: {
    subject: '문의해 주셔서 감사합니다｜TAG EIGHT',
    greet: (n) => `${n} 님`,
    body: [
      'TAG EIGHT에 문의해 주셔서 감사합니다.',
      '아래 내용으로 접수되었습니다. 담당자가 2영업일 이내에 연락드리겠습니다.',
      '※ 본 메일은 자동 발송입니다. 회신은 받지 않습니다.',
    ],
    sign: ['TAG EIGHT合同会社', '〒102-0083 도쿄도 지요다구 고지마치 1-6-30 VORT半蔵門PLUS 13층', 'TEL 03-6272-6190 / https://tag-8.com'],
  },
  'zh-TW': {
    subject: '感謝您的來信｜TAG EIGHT',
    greet: (n) => `${n} 先生／女士`,
    body: [
      '感謝您與 TAG EIGHT 聯繫。',
      '我們已收到以下內容，將由專人於兩個工作天內與您聯繫。',
      '※ 本信件為系統自動發送，恕不受理回覆。',
    ],
    sign: ['TAG EIGHT合同会社', '〒102-0083 東京都千代田區麹町1-6-30 VORT半蔵門PLUS 13樓', 'TEL 03-6272-6190 / https://tag-8.com'],
  },
};

const FIELD: Record<Lang, Record<string, string>> = {
  ja: { company: '会社名・団体名', name: 'お名前', email: 'メールアドレス', subject: 'ご相談内容', message: 'メッセージ' },
  ko: { company: '회사명·단체명', name: '성함', email: '이메일', subject: '문의 유형', message: '메시지' },
  'zh-TW': { company: '公司／團體名稱', name: '姓名', email: '電子郵件', subject: '諮詢類型', message: '訊息' },
};

/**
 * 営業・スパム判定 (2026-12-11)
 * ----------------------------------------------------------------
 * Turnstile は「ボットかどうか」しか見ない。2026-10〜12 に届いた不要な問い合わせの大半は
 * 人間(またはフォーム営業代行)が手で送った営業文で、Turnstile を正規に通過している。
 * → ここでは捨てずに「印を付ける」だけにする。誤判定で本物の相談を失うほうが高くつく。
 *   印が付いた通知は件名に【要確認】が付き、自動応答は送らない(営業リストへの「生存確認」を返さない)。
 */
const SALES_PATTERNS: [RegExp, string][] = [
  [/配信停止|配信不要|配信を?希望されない|案内停止|停止をご希望|unsubscribe|opt[- ]?out/i, '配信停止文言'],
  [/突然のご連絡(を)?失礼|突然のメール失礼|突然のご連絡(を)?お許し/, '営業定型文'],
  [/弊社(サービス|では).{0,40}(ご提案|ご紹介|ご案内)/, '営業定型文'],
];

/**
 * 用件 select の選択肢。サイトの文言(src/data/i18n.ts)から直接読むので、選択肢を変えてもずれない。
 * これ以外の値はフォームを経由していない証拠 → 2026-12-12 から通知せず破棄する(下記 onRequestPost)。
 */
const SUBJECTS = new Set(Object.values(siteText).flatMap((d) => d.contact.f.subjects));

function suspicion(message: string, company: string, name: string): string[] {
  const why: string[] = [];
  // 名前・会社名に URL = 自動応答を踏み台にして第三者へ宣伝文を送らせる手口
  if (/https?:|www\.|\.(com|net|xyz|top|ru|de)\b/i.test(company + ' ' + name)) why.push('名前/会社名にURL');
  for (const [re, label] of SALES_PATTERNS) if (re.test(message) && !why.includes(label)) why.push(label);
  const urls = message.match(/https?:\/\/\S+/gi) ?? [];
  if (urls.length >= 3) why.push(`URL${urls.length}件`);
  // 日本語・韓国語・中国語が一文字もない本文に URL = 海外スパムの典型(12-10 dsas/renta)
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
  if (urls.length && !cjk.test(message + company + name)) why.push('CJKなし+URL');
  return why;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** 헤더 인젝션 방지 — 개행이 들어간 값은 잘라낸다 */
const clean = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);

const pickLang = (v: string): Lang =>
  v === 'ko' ? 'ko' : v === 'zh-TW' || v === 'zh-Hant' ? 'zh-TW' : 'ja';

/**
 * "TAG EIGHT <no-reply@tag-8.com>" → { name, email }
 * Brevo 는 이름과 주소를 분리해서 받는다. 꺾쇠가 없으면 전체를 주소로 본다.
 */
function parseFrom(v: string): { name: string; email: string } {
  const m = v.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  return m ? { name: m[1] || 'TAG EIGHT', email: m[2].trim() } : { name: 'TAG EIGHT', email: v.trim() };
}

/**
 * Google Apps Script 웹앱으로 넘긴다.
 *
 * Apps Script 는 리다이렉트(302)로 응답하는 경우가 있어 redirect:'follow' 가 필요하다.
 * 또한 성공/실패를 HTTP 상태가 아니라 본문 JSON 으로 돌려주므로 본문까지 확인한다.
 */
async function sendViaGas(url: string, token: string, m: Mail) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    redirect: 'follow',
    body: JSON.stringify({ token, ...m }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`gas ${r.status}: ${text.slice(0, 300)}`);
  // 본문이 JSON 이면 ok 를 확인한다. HTML(로그인 페이지 등)이면 배포 설정이 잘못된 것이다.
  let body: { ok?: boolean; error?: string };
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`gas 응답이 JSON 이 아니다. 웹앱 접근 권한을 "全員" 으로 배포했는지 확인: ${text.slice(0, 200)}`);
  }
  if (!body.ok) throw new Error(`gas: ${body.error || '원인 불명'}`);
}

async function sendViaBrevo(key: string, m: Mail) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: m.fromName, email: m.fromEmail },
      to: [{ email: m.to }],
      replyTo: { email: m.replyTo },
      subject: m.subject,
      htmlContent: m.html,
    }),
  });
  if (!r.ok) throw new Error(`brevo ${r.status}: ${await r.text()}`);
}

async function sendViaResend(key: string, m: Mail) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `${m.fromName} <${m.fromEmail}>`,
      to: [m.to],
      reply_to: m.replyTo,
      subject: m.subject,
      html: m.html,
    }),
  });
  if (!r.ok) throw new Error(`resend ${r.status}: ${await r.text()}`);
}

/** 설정된 경로 중 우선순위가 높은 쪽으로 보낸다. Apps Script → Brevo → Resend. */
function makeSender(env: Env): (m: Mail) => Promise<void> {
  if (env.GAS_URL && env.GAS_TOKEN) return (m) => sendViaGas(env.GAS_URL!, env.GAS_TOKEN!, m);
  if (env.BREVO_API_KEY) return (m) => sendViaBrevo(env.BREVO_API_KEY!, m);
  if (env.RESEND_API_KEY) return (m) => sendViaResend(env.RESEND_API_KEY!, m);
  throw new Error('GAS_URL+GAS_TOKEN / BREVO_API_KEY / RESEND_API_KEY 중 아무것도 설정되지 않았다');
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const back = (path: string) => Response.redirect(new URL(path, request.url).toString(), 303);

  try {
    const form = await request.formData();

    // 봇 트랩. 사람에게는 보이지 않는 항목이라 값이 있으면 봇이다.
    // 봇에게는 성공한 것처럼 보여주고 실제로는 보내지 않는다.
    if (clean(form.get('_gotcha'), 50)) return back('/contact/thanks/');

    // 入力時間チェック — ページ表示(_t)から3秒未満の送信は人間には無理。ボットとして黙って捨てる。
    // _t が無い(古いキャッシュのページ等)ときは判定しない。
    const t0 = parseInt(clean(form.get('_t'), 20), 36);
    if (Number.isFinite(t0) && t0 > 0 && Date.now() - t0 < 3000) return back('/contact/thanks/');

    let ts = 'skipped';

    // ⚠ Cloudflare Turnstile 검증 — 허니팟을 통과하는 봇을 여기서 막는다.
    //   SECRET 이 설정돼 있을 때만 검사한다. 미설정이면 종전대로 통과(폼이 죽지 않게).
    if (!env.TURNSTILE_SECRET) {
      // ⚠ 秘密鍵が消えると Turnstile 検証が丸ごと無効になる(フォームを止めないための fail-open)。
      //   黙って緩まないよう、ログと通知メールの両方に残す。
      console.error('[contact] TURNSTILE_SECRET 未設定 — Turnstile 検証をスキップしている');
    } else {
      const token = clean(form.get('cf-turnstile-response'), 2048);
      // 토큰이 아예 없는 요청 = 폼을 거치지 않은 직접 POST. 그 자리에서 끝낸다.
      // (2026-09-02 스팸: ご相談内容「???」— select 로는 나올 수 없는 값 = 직접 POST 의 증거)
      if (!token) return back('/contact/?e=1');
      const ip = request.headers.get('CF-Connecting-IP') || '';
      const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
      if (ip) body.set('remoteip', ip);
      try {
        const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST', body,
        });
        const out = (await r.json()) as { success?: boolean };
        // ⚠ 09-01 판의 버그: out 을 받아놓고 success 를 확인하지 않아 검증이 무효였다.
        if (!out.success) return back('/contact/?e=1');
        ts = 'ok';
      } catch {
        return back('/contact/?e=1');
      }
    }

    const lang = pickLang(clean(form.get('_lang'), 10));
    const company = clean(form.get('company'), LIMITS.company);
    const name = clean(form.get('name'), LIMITS.name);
    const email = clean(form.get('email'), LIMITS.email);
    const subject = clean(form.get('subject'), LIMITS.subject);
    // 동의 체크 — 개인정보보호법 21조. 클라이언트 required 만으로는 우회된다 */
    const consent = clean(form.get('consent'), 16);
    const message = String(form.get('message') ?? '').trim().slice(0, LIMITS.message);
    // 유입 출처(?s= / 직전 페이지 / 최초 외부 referrer). 부가 정보라 검증하지 않고 표시만 한다
    const src = clean(form.get('_src'), 500);

    if (!company || !name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return back('/contact/?e=1');
    if (consent !== 'agree') return back('/contact/?e=1');
    // 용건은 담당 배정의 기준이다. 비어 있으면 어느 나라 안건인지 알 수 없다.
    // 클라이언트 required 는 우회되므로 서버에서도 막는다.
    if (!subject) return back('/contact/?e=1');

    // 用件が選択肢外(「??????」等) = select を通っていない送信。通知も自動応答も送らず破棄する。
    // 送信者には通常の完了画面を返し、弾かれたことを悟らせない。
    // 監査用に Pages Functions のログ(Cloudflare ダッシュボード → Functions → Real-time Logs)へ残す。
    if (!SUBJECTS.has(subject)) {
      console.warn(
        '[contact] dropped: subject not in options',
        JSON.stringify({
          at: new Date().toISOString(),
          ip: request.headers.get('CF-Connecting-IP') || '',
          country: request.headers.get('CF-IPCountry') || '',
          subject: subject.slice(0, 40),
          company: company.slice(0, 40),
          emailDomain: email.split('@')[1] || '',
          turnstile: ts,
        })
      );
      return back('/contact/thanks/');
    }

    const flags = suspicion(message, company, name);

    const send = makeSender(env);
    const to = env.MAIL_TO || 'info@tag-8.com';
    const { name: fromName, email: fromEmail } = parseFrom(env.MAIL_FROM || 'TAG EIGHT <no-reply@tag-8.com>');

    const L = FIELD[lang];
    const rows = [
      [L.company, company],
      [L.name, name],
      [L.email, email],
      [L.subject, subject || '—'],
      [L.message, message || '—'],
    ];
    const cell = ([k, v]: string[]) =>
      `<tr><th align="left" style="padding:8px 16px 8px 0;vertical-align:top;color:#6b6b6a;font-weight:400;white-space:nowrap">${esc(
        k
      )}</th><td style="padding:8px 0;color:#0b0b0a">${esc(v).replace(/\n/g, '<br>')}</td></tr>`;
    // 自動応答には自由記述(メッセージ)を載せない。載せると、他人のアドレスを入れて送信するだけで
    // 当社の Workspace から任意の宣伝文を第三者へ送らせることができてしまう(踏み台化)。
    const replyTable = rows.slice(0, 4).map(cell).join('');
    const table = rows
      .map(
        ([k, v]) =>
          `<tr><th align="left" style="padding:8px 16px 8px 0;vertical-align:top;color:#6b6b6a;font-weight:400;white-space:nowrap">${esc(
            k
          )}</th><td style="padding:8px 0;color:#0b0b0a">${esc(v).replace(/\n/g, '<br>')}</td></tr>`
      )
      .join('');

    // ① 담당자 통지 — 답장하면 문의자에게 바로 가도록 reply_to 지정
    await send({
      fromName,
      fromEmail,
      to,
      replyTo: email,
      subject: `${flags.length ? '【要確認】' : ''}【サイト問い合わせ】${subject}｜${company} / ${name}`,
      html: `<div style="font-family:sans-serif;font-size:14px;line-height:1.8"><table>${table}</table>
        <p style="margin-top:24px;color:#adadad;font-size:12px">lang: ${lang} / ${new Date().toISOString()}${src ? `<br>流入: ${esc(src)}` : ''}<br>Turnstile: ${ts === 'ok' ? 'ok' : '⚠ 未検証(TURNSTILE_SECRET 未設定)'}${flags.length ? `<br>判定: ${esc(flags.join(' / '))}(自動応答は送信していません)` : ''}</p></div>`,
    });

    // ② 자동응답 — 営業・スパム判定に掛かったものには返さない
    const R = REPLY[lang];
    if (!flags.length) await send({
      fromName,
      fromEmail,
      to: email,
      replyTo: to,
      subject: R.subject,
      html: `<div style="font-family:sans-serif;font-size:14px;line-height:1.9;color:#333">
        <p>${esc(R.greet(name))}</p>
        ${R.body.map((p) => `<p>${esc(p)}</p>`).join('')}
        <table style="margin:24px 0;border-top:1px solid #e6e6e6;padding-top:16px">${replyTable}</table>
        <p style="color:#6b6b6a;font-size:12px;line-height:1.8;border-top:1px solid #e6e6e6;padding-top:16px">
          ${R.sign.map(esc).join('<br>')}
        </p></div>`,
    });

    return back('/contact/thanks/');
  } catch (err) {
    console.error('[contact]', err);
    return back('/contact/?e=2');
  }
};

/** POST 외에는 받지 않는다 */
export const onRequest: PagesFunction<Env> = async ({ request, next }) =>
  request.method === 'POST' ? next() : new Response('Method Not Allowed', { status: 405 });
