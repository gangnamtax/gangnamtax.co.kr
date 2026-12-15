// 세무사 칼럼 페이지 만들기: column-src/*.md → column/글번호.html, column/index.html, sitemap.xml, 홈 화면(index.html) '세무사 칼럼'
// GitHub Actions(.github/workflows/update-blog-posts.yml)가 3시간마다 실행. 직접 실행: node scripts/build-columns.js
//
// 순서
// 1) 블로그 글을 쓸 때 칼럼용으로 다시 쓴 글을 column-src/아무이름.md 로 저장 (형식은 column-src/README.md)
// 2) 맨 위 blog: 칸에 블로그 글 제목(또는 글 번호)을 적어 두면, 블로그 발행 다음 날 오전 8시(한국 시간)
//    정기 실행에서 칼럼 페이지가 만들어집니다. (블로그가 원본으로 먼저 수집되도록, 칼럼은 매일 아침 한 번에)
//    GitHub 정기 실행은 몇 시간씩 늦거나 빠지는 일이 많아서, 특정 실행을 기다리지 않고
//    그 시각이 지난 뒤(한국 시간 오전 8시~밤 12시 사이) 처음 도는 실행에서 올립니다. 오전 8시 전 실행은 '대기'.
//    원고에 publish: 시각을 적으면 그 시각을 따릅니다. 새 칼럼은 column/rss.xml(네이버 RSS 제출용)에도 들어갑니다.
// 3) 한 번 올라간 칼럼은 column/columns.json 에 기록되어 계속 유지됩니다.
const fs = require('fs');
const path = require('path');
const { makeThumbs } = require('./column-thumbs');

const SITE = 'https://gangnamtax.co.kr';
const BLOG_ID = 'gangnamcta';
const RSS_URL = `https://rss.blog.naver.com/${BLOG_ID}.xml`;
const PUBLISH_HOUR = 8; // 블로그 발행 다음 날 몇 시(한국 시간)부터 칼럼을 올릴지
const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'column-src');
const OUT = path.join(ROOT, 'column');
const MANIFEST = path.join(OUT, 'columns.json');
const SITEMAP = path.join(ROOT, 'sitemap.xml');

// ---------- 공통 ----------
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const p2 = n => String(n).padStart(2, '0');
const kst = d => new Date(new Date(d).getTime() + 9 * 3600 * 1000);
const dotDate = d => { const k = kst(d); return `${k.getUTCFullYear()}.${p2(k.getUTCMonth() + 1)}.${p2(k.getUTCDate())}`; };
const isoDate = dot => dot.replace(/\./g, '-');
const cleanTitle = t => t.replace(/_[^_]*세무사\s*$/, '').trim();
const norm = t => cleanTitle(t).replace(/\s+/g, ' ').trim();

function writeIfChanged(file, text) {
    const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (before === text) return false;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    return true;
}

// ---------- 네이버 블로그 RSS ----------
const decode = s => s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tag = (item, name) => { const m = item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1]).trim() : ''; };

async function readRss() {
    try {
        const res = await fetch(RSS_URL, { headers: { 'User-Agent': 'Mozilla/5.0 (column builder)' } });
        if (!res.ok) throw new Error(res.status);
        const items = (await res.text()).match(/<item>[\s\S]*?<\/item>/g) || [];
        return items.map(item => {
            const url = tag(item, 'link').split('?')[0];
            return { id: url.split('/').pop(), url, title: norm(tag(item, 'title')), pub: new Date(tag(item, 'pubDate')) };
        });
    } catch (e) {
        console.warn(`RSS를 읽지 못해 새 칼럼은 다음 실행 때 확인합니다 (${e.message})`);
        return null;
    }
}

// ---------- 칼럼 원고(.md) 읽기 ----------
function readSource(file) {
    const raw = fs.readFileSync(path.join(SRC, file), 'utf8').replace(/^﻿/, '').replace(/\r\n/g, '\n');
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) throw new Error(`${file}: 맨 위 --- 사이에 제목 등 정보가 없습니다`);
    const meta = {};
    for (const line of m[1].split('\n')) {
        const kv = line.match(/^(\w+)\s*:\s*(.*)$/);
        if (kv) meta[kv[1]] = kv[2].trim().replace(/^["'](.*)["']$/, '$1');
    }
    for (const k of ['blog', 'title', 'description', 'cat']) if (!meta[k]) throw new Error(`${file}: '${k}:' 칸이 비어 있습니다`);
    return { file, meta, body: m[2] };
}

// ---------- 마크다운 → HTML (칼럼에 쓰는 만큼만) ----------
function inline(s) {
    return esc(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
            const outside = /^https?:/.test(url) && !url.startsWith(SITE);
            return `<a href="${url}"${outside ? ' target="_blank" rel="noopener"' : ''}>${text}</a>`;
        });
}

function markdown(md) {
    const lines = md.split('\n');
    const html = [], toc = [];
    let para = [];
    const flush = () => { if (para.length) { html.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trimEnd();
        let m;
        if (!line.trim()) { flush(); continue; }
        if ((m = line.match(/^(#{2,3})\s+(.*)$/))) {
            flush();
            if (m[1] === '##') { const id = `s${toc.length + 1}`; toc.push({ id, text: m[2] }); html.push(`<h2 id="${id}">${inline(m[2])}</h2>`); }
            else html.push(`<h3>${inline(m[2])}</h3>`);
            continue;
        }
        if (line.startsWith('>')) {
            flush();
            const block = [];
            while (i < lines.length && lines[i].startsWith('>')) block.push(lines[i++].replace(/^>\s?/, ''));
            i--;
            html.push(`<aside class="callout">${markdown(block.join('\n')).html}</aside>`);
            continue;
        }
        if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
            flush();
            const ordered = /^\s*\d+\./.test(line);
            const items = [];
            while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
            i--;
            const t = ordered ? 'ol' : 'ul';
            html.push(`<${t}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${t}>`);
            continue;
        }
        if (line.startsWith('|')) {
            flush();
            const rows = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(lines[i++].trim());
            i--;
            const cells = r => r.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
            const body = rows.slice(1).filter(r => !/^\|[\s:|-]+\|$/.test(r));
            html.push(`<div class="table-wrap"><table><thead><tr>${cells(rows[0]).map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead>` +
                `<tbody>${body.map(r => `<tr>${cells(r).map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
            continue;
        }
        para.push(line.trim());
    }
    flush();
    return { html: html.join('\n'), toc };
}

// ---------- 검색 결과 설명(meta description): 본문 첫 문단을 120자 안팎으로 ----------
// 원고에 summary: 칸이 있으면 그대로 쓰고, 없으면 본문 첫 문단(따옴표 질문만 있으면 다음 문단까지)에서
// 문장 단위로 120자 안팎을 잘라 씀. 분류명·날짜·제목은 넣지 않음.
const META_TARGET = 120, META_MIN = 90, META_MAX = 150;
const plain = s => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();

function introText(body) {
    const paras = [];
    for (const block of body.trim().split(/\n\s*\n/)) {
        const b = block.trim();
        if (/^(#|>|\||\s*([-*]|\d+\.)\s)/.test(b)) break; // 소제목·강조 상자·표·목록이 나오면 첫 문단 끝
        paras.push(plain(b));
        if (paras.join(' ').length >= META_MIN) break;
    }
    return paras.join(' ');
}

function autoSummary(body) {
    const text = introText(body);
    if (text.length <= META_MAX) return text;
    const sentences = text.split(/(?<=[.?!]["'’”]?)\s+/); // 띄어쓰기 앞에서만 나눔 (3.75억 같은 숫자는 그대로)
    let out = '';
    for (const s of sentences) {
        const next = out ? `${out} ${s.trim()}` : s.trim();
        if (out.length >= META_MIN && next.length > META_MAX) break;
        out = next;
        if (out.length >= META_TARGET - 10) break;
    }
    // 문장이 길어 150자를 넘으면 120자 근처 띄어쓰기에서 자름
    if (out.length > META_MAX) out = out.slice(0, META_TARGET + 5).replace(/[\s,·]+\S*$/, '') + '…';
    return out;
}

function metaDescription(src) {
    const d = plain(src.meta.summary || autoSummary(src.body));
    const t = src.meta.title;
    if (t && d.includes(t)) console.warn(`${src.file}: 설명에 제목이 그대로 들어 있습니다 → summary: 칸을 고쳐 주세요`);
    if (/\d{4}[.-]\d{1,2}[.-]\d{1,2}/.test(d)) console.warn(`${src.file}: 설명에 날짜가 들어 있습니다 → summary: 칸을 고쳐 주세요`);
    if (d.length < 60 || d.length > 160) console.warn(`${src.file}: 설명이 ${d.length}자입니다 (120자 안팎 권장)`);
    return d;
}

// 칼럼 글 대표 사진: 네이버 검색 썸네일이 얼굴 중심으로 나오도록 정사각형 사진 사용
const THUMB = '/images/강동구-세무사-김하원-썸네일.jpg';
const THUMB_VER = '?v=2'; // 사진을 바꾸면 숫자를 올려 브라우저·검색엔진이 새 사진을 받게 함 (v=2: 원본에서 다시 만든 선명한 사진)
const THUMB_ALT = '강동구 세무사 김하원 — 천호역 세무회계강남 대표세무사';
const OG_MAIN = `
    <meta property="og:image" content="${SITE}/images/og-main.jpg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">`;
// 칼럼마다 만든 썸네일(scripts/column-thumbs.js, images/column/글번호.jpg)이 있으면 그것을, 없으면 얼굴 사진을 대표 이미지로.
// 썸네일은 검색 결과·공유 미리보기에만 쓰이고 칼럼 화면에는 나오지 않음.
let THUMBS = {};
const thumbOf = col => THUMBS[col.id]
    ? { url: `${SITE}/images/column/${col.id}.jpg?v=${THUMBS[col.id]}`, alt: `${col.title} — 김하원 세무사 칼럼` }
    : { url: `${SITE}${encodeURI(THUMB)}${THUMB_VER}`, alt: THUMB_ALT };
const ogThumb = t => `
    <meta property="og:image" content="${t.url}">
    <meta property="og:image:width" content="800">
    <meta property="og:image:height" content="800">
    <meta property="og:image:alt" content="${esc(t.alt)}">
    <meta name="twitter:card" content="summary">
    <meta name="twitter:image:alt" content="${esc(t.alt)}">
    <meta name="robots" content="max-image-preview:large">`;

// ---------- 주제(탭)별 칼럼 페이지: column/<slug>/ ----------
// 칼럼은 cats(원고의 cat: 칸)나 words(제목에 든 말)가 맞으면 그 주제에 들어감 (여러 주제에 들어갈 수 있음).
// 원고에 topics: 칸(쉼표로 구분한 주제 이름)을 적으면 그 주제에도 넣음.
// 칼럼이 하나도 없는 주제는 탭·페이지를 만들지 않고, 칼럼이 생기면 자동으로 나타남.
const TOPICS = [
    { group: 'tax', slug: 'yangdo', name: '양도소득세', cats: ['양도소득세'],
      desc: '주택·토지·상가를 팔 때 내는 양도소득세의 비과세·감면 요건과 절세 방법을 실제 상담 사례로 정리했습니다.' },
    { group: 'tax', slug: 'sangsok', name: '상속세', cats: ['상속세'],
      desc: '상속세 신고 범위와 공제, 생전에 준비할 것, 신고 후 세무조사 대응까지 실제 상담 사례로 정리했습니다.' },
    { group: 'tax', slug: 'jeungyeo', name: '증여세', cats: ['증여세'],
      desc: '가족 간 부동산·현금 증여의 평가 기준과 증여세·취득세, 자금출처 소명을 실제 상담 사례로 정리했습니다.' },
    { group: 'tax', slug: 'jongbu', name: '종합부동산세', cats: ['종합부동산세'], words: /종부세|종합부동산세/,
      desc: '종합부동산세 고지서 확인, 1세대 1주택 특례와 부부 공동명의 선택, 12월 신고로 바로잡는 방법을 정리했습니다.' },
    { group: 'tax', slug: 'sodeuk', name: '종소세·법인세', cats: ['소득세', '종합소득세', '법인세'],
      desc: '개인사업자 종합소득세와 법인세, 중간예납과 소득공제까지 사업자가 챙길 세금을 정리했습니다.' },
    { group: 'tax', slug: 'jaegaebal', name: '재개발·재건축', cats: ['재개발·재건축'], words: /재개발|재건축/, guide: '/jaegaebal/',
      desc: '재개발·재건축 조합원 입주권과 분양권, 단계별 증여·양도 세금을 강남구청 재개발·재건축 상담위원 경험으로 정리했습니다.' },
    { group: 'biz', slug: 'geonseol', name: '건설업', cats: ['건설업'],
      desc: '건설업 기장과 실질자본금 관리, 현장별 원가와 노무비 처리를 정리했습니다.' },
    { group: 'biz', slug: 'imdae', name: '부동산 임대업', cats: ['부동산임대업', '부동산매매업', '부동산매매·임대업'],
      desc: '상가·주택 임대사업자의 장부 신고와 추계 신고, 임대 결손금 처리를 정리했습니다.' },
    { group: 'biz', slug: 'jejo-domae', name: '제조업·도소매업', cats: ['제조업', '도소매업'], words: /제조업|도소매/,
      desc: '제조업 원가명세서와 재고 평가, 수입 도소매업 회계처리, 놓치기 쉬운 세액공제를 정리했습니다.' },
    { group: 'biz', slug: 'byeongwon', name: '병의원·보건업', cats: ['병의원', '보건업', '병의원·보건업'],
      desc: '병의원·약국 등 보건업 사업자의 세무를 정리했습니다.' },
    { group: 'biz', slug: 'singyu', name: '신규사업자', cats: ['신규사업자'],
      desc: '처음 사업을 시작할 때 사업자등록과 장부, 세금 신고 일정을 정리했습니다.' }
];
const GROUPS = { tax: '세목별', biz: '업종별' };
// 위 목록에 없는 새 분류(cat:)는 칼럼이 AUTO_MIN편 이상 모이면 그 이름으로 탭·페이지를 자동으로 만듦
// (이름이 '~세'로 끝나면 세목별, 그 밖에는 업종별). 특정 주제가 아닌 분류는 탭으로 만들지 않음.
const AUTO_MIN = 2;
const NOT_TOPIC = ['세무사 이야기', '세법', '업종별세법', '세무', '기타', '공지'];
const slugOf = name => name.trim().replace(/[\/·\s]+/g, '-').replace(/[?#%&]/g, '');

function topicCols(topic, all) {
    return all.filter(c => topic.cats.includes(c.cat) || (topic.words && topic.words.test(c.title)) ||
        (c.topics || []).includes(topic.name) || (c.topics || []).includes(topic.slug));
}
// 칼럼이 있는 주제만 [{...topic, cols}] 로
function liveTopics(all) {
    const known = new Set(TOPICS.flatMap(t => t.cats));
    const count = {};
    for (const c of all) if (!known.has(c.cat) && !NOT_TOPIC.includes(c.cat)) count[c.cat] = (count[c.cat] || 0) + 1;
    const auto = Object.keys(count).filter(cat => count[cat] >= AUTO_MIN).sort((a, b) => a.localeCompare(b, 'ko')).map(cat => ({
        group: /세$/.test(cat) ? 'tax' : 'biz', slug: slugOf(cat), name: cat, cats: [cat], auto: true,
        desc: `${cat} 관련 세금 문제를 김하원 세무사가 실제 상담 사례로 풀어 정리했습니다.`
    }));
    if (auto.length) console.log(`자동으로 만든 주제 탭: ${auto.map(t => t.name).join(', ')}`);
    const used = new Set(TOPICS.map(t => t.slug));
    return [...TOPICS, ...auto.filter(t => !used.has(t.slug))].map(t => ({ ...t, cols: topicCols(t, all) })).filter(t => t.cols.length);
}
const topicUrl = t => `/column/${encodeURIComponent(t.slug)}/`;
// 칼럼의 대표 주제(경로 표시용): cat: 칸과 같은 주제, 없으면 처음 맞는 주제 (topics = liveTopics 결과)
const mainTopic = (col, topics) => topics.find(t => t.cats.includes(col.cat)) || topics.find(t => topicCols(t, [col]).length);

// 칼럼 목록·주제 페이지 위의 주제 버튼
function topicBar(topics, current, total) {
    const row = g => {
        const ts = topics.filter(t => t.group === g);
        return ts.length ? `<div class="topic-row"><span class="topic-label">${GROUPS[g]}</span>${ts.map(t =>
            `<a href="${topicUrl(t)}"${t.slug === current ? ' class="on" aria-current="page"' : ''}>${esc(t.name)}</a>`).join('')}</div>` : '';
    };
    return `<nav class="topic-bar" aria-label="주제별 칼럼"><div class="topic-row"><span class="topic-label">전체</span><a href="/column/"${current ? '' : ' class="on" aria-current="page"'}>전체 칼럼</a></div>${row('tax')}${row('biz')}</nav>`;
}

function topicPage(topic, topics, total) {
    const url = `${SITE}${topicUrl(topic)}`;
    const title = `${topic.name} 칼럼 | 세무회계강남 김하원 세무사`;
    const ld = [
        {
            '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${topic.name} 칼럼`, description: topic.desc, url, inLanguage: 'ko', publisher: PUBLISHER,
            mainEntity: { '@type': 'ItemList', itemListElement: topic.cols.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/column/${c.id}.html`, name: c.title })) }
        },
        {
            '@context': 'https://schema.org', '@type': 'BreadcrumbList',
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: '홈', item: `${SITE}/` },
                { '@type': 'ListItem', position: 2, name: '세무사 칼럼', item: `${SITE}/column/` },
                { '@type': 'ListItem', position: 3, name: topic.name, item: url }
            ]
        }
    ];
    return `<!DOCTYPE html>
<html lang="ko">
<head>${HEAD_COMMON}${OG_MAIN}
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(topic.desc)}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(topic.desc)}">
    <meta property="og:url" content="${url}">
    ${jsonLd(ld)}
</head>
<body>
${NAV}

    <main class="inner article-wrap">
        <nav class="crumbs" aria-label="현재 위치"><a href="/">홈</a> › <a href="/column/">세무사 칼럼</a> › <span>${esc(topic.name)}</span></nav>
        <header class="list-head">
            <h1>${esc(topic.name)} 칼럼</h1>
            <p>${esc(topic.desc)}</p>
        </header>
        ${topicBar(topics, topic.slug, total)}
        ${topic.guide ? `<a class="topic-guide" href="${topic.guide}">${esc(topic.name)} 세금 상담 안내 페이지 보기 →</a>` : ''}
        <ul class="col-list big">${topic.cols.map(listItem).join('')}</ul>
        <a class="col-all" href="/contact/">${esc(topic.name)} 상담 신청하기 →</a>
    </main>
${FOOTER}
</body>
</html>
`;
}

// ---------- 페이지 틀 ----------
const HEAD_COMMON = `
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link rel="icon" href="/favicon.ico" sizes="any">
    <link rel="icon" type="image/png" sizes="48x48" href="/images/icon-48.png">
    <link rel="icon" type="image/png" sizes="192x192" href="/images/icon-192.png">
    <link rel="apple-touch-icon" href="/images/icon-180.png">
    <meta property="og:site_name" content="세무회계강남 김하원세무사">
    <meta property="og:locale" content="ko_KR">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="/column/column.css">
    <link rel="alternate" type="application/rss+xml" title="세무회계강남 세무사 칼럼" href="${SITE}/column/rss.xml">
    <script src="/visit.js?v=3" defer></script>`;

const NAV = `
    <nav class="nav">
        <div class="inner">
            <a href="/" class="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><g fill="#8fb4e8"><circle cx="20" cy="11" r="8"/><circle cx="11" cy="20" r="8"/><circle cx="29" cy="20" r="8"/><circle cx="20" cy="29" r="8"/></g><circle cx="20" cy="20" r="3" fill="#fff"/></svg>세무회계강남</a>
            <div class="nav-links">
                <a href="/column/">세무사 칼럼</a>
                <a href="/calculators/">세금 계산기</a>
                <a href="https://blog.naver.com/${BLOG_ID}" target="_blank" rel="noopener">블로그</a>
                <a href="/contact/" class="highlight">상담신청</a>
            </div>
        </div>
    </nav>`;

const FOOTER = `
    <footer>
        <div class="inner">
            세무회계강남 · 대표세무사 김하원 · 서울특별시 강동구 천호대로 1024, B동 상가 432호 · <a href="tel:010-4454-2429">010-4454-2429</a><br>
            © ${new Date().getFullYear()} 세무회계강남. All rights reserved.
        </div>
    </footer>`;

const AUTHOR = { '@type': 'Person', name: '김하원', jobTitle: '세무사', worksFor: { '@type': 'Organization', name: '세무회계강남' }, url: `${SITE}/about/` };
const PUBLISHER = { '@type': 'Organization', name: '세무회계강남', url: `${SITE}/`, logo: { '@type': 'ImageObject', url: `${SITE}/images/icon-512.png` } };
const jsonLd = obj => `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2)}\n    </script>`;

function articlePage(col, src, all, topics) {
    const url = `${SITE}/column/${col.id}.html`;
    const { html, toc } = markdown(src.body);
    const metaDesc = metaDescription(src);
    const related = all.filter(c => c.id !== col.id).slice(0, 4);
    const thumb = thumbOf(col);
    const ld = [
        {
            '@context': 'https://schema.org', '@type': 'Article',
            headline: col.title, description: metaDesc,
            datePublished: isoDate(col.date), dateModified: isoDate(col.updated || col.date),
            author: AUTHOR, publisher: PUBLISHER,
            image: { '@type': 'ImageObject', url: thumb.url, width: 800, height: 800, caption: thumb.alt }, mainEntityOfPage: url, inLanguage: 'ko',
            articleSection: col.cat, ...(col.keywords ? { keywords: col.keywords } : {})
        },
        {
            '@context': 'https://schema.org', '@type': 'BreadcrumbList',
            itemListElement: [
                { '@type': 'ListItem', position: 1, name: '홈', item: `${SITE}/` },
                { '@type': 'ListItem', position: 2, name: '세무사 칼럼', item: `${SITE}/column/` },
                { '@type': 'ListItem', position: 3, name: col.title, item: url }
            ]
        }
    ];
    return `<!DOCTYPE html>
<html lang="ko">
<head>${HEAD_COMMON}${ogThumb(thumb)}
    <title>${esc(col.title)} | 세무회계강남 김하원 세무사</title>
    <meta name="description" content="${esc(metaDesc)}">
    ${col.keywords ? `<meta name="keywords" content="${esc(col.keywords)}">` : ''}
    <meta name="author" content="김하원 세무사">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="article">
    <meta property="og:title" content="${esc(col.title)}">
    <meta property="og:description" content="${esc(metaDesc)}">
    <meta property="og:url" content="${url}">
    <meta property="article:published_time" content="${isoDate(col.date)}">
    <meta property="article:section" content="${esc(col.cat)}">
    ${jsonLd(ld)}
</head>
<body>
${NAV}

    <main class="inner article-wrap">
        <nav class="crumbs" aria-label="현재 위치"><a href="/">홈</a> › <a href="/column/">세무사 칼럼</a> › ${(t => t ? `<a href="${topicUrl(t)}">${esc(t.name)}</a>` : `<span>${esc(col.cat)}</span>`)(mainTopic(col, topics))}</nav>
        <article class="article">
            <header class="article-head">
                <div class="col-meta"><span class="col-cat">${esc(col.cat)}</span><time datetime="${isoDate(col.date)}">${esc(col.date)}</time></div>
                <h1>${esc(col.title)}</h1>
                <p class="lead">${esc(col.description)}</p>
                <div class="byline"><img src="${THUMB}${THUMB_VER}" alt="${THUMB_ALT}" width="44" height="44"><div><strong>김하원 세무사</strong><span>세무회계강남 대표세무사</span></div></div>
            </header>
            ${toc.length >= 3 ? `<nav class="toc" aria-label="목차"><strong>목차</strong><ol>${toc.map(t => `<li><a href="#${t.id}">${inline(t.text)}</a></li>`).join('')}</ol></nav>` : ''}
            <div class="article-body">
${html}
            </div>
            <p class="disclaimer">※본 글은 일반적인 정보 제공용으로 작성되었으며 개별 상황에 따라 적용 요건이 다를 수 있습니다.<br>구체적인 세법 적용 및 절세 전략은 반드시 세무 전문가와 상의하시기 바랍니다. (무단 복제 및 도용 금지)</p>
            <section class="cta">
                <h2>내 상황에도 적용되는지 궁금하다면</h2>
                <p>대표세무사가 처음부터 끝까지 직접 상담해 드립니다.</p>
                <div class="cta-btns">
                    <a class="btn btn-green" href="/contact/">상담 신청하기</a>
                    <a class="btn btn-line" href="tel:010-4454-2429">전화 010-4454-2429</a>
                </div>
                <p class="blog-link">같은 주제의 상담 사례는 <a href="${esc(col.blogUrl)}" target="_blank" rel="noopener">네이버 블로그</a>에서도 보실 수 있습니다.</p>
            </section>
        </article>
        ${related.length ? `<section class="related"><h2>다른 칼럼</h2><ul class="col-list">${related.map(listItem).join('')}</ul><a class="col-all" href="/column/">칼럼 전체 보기 →</a></section>` : ''}
    </main>
${FOOTER}
</body>
</html>
`;
}

const listItem = c => `<li><a href="/column/${c.id}.html"><div class="col-meta"><span class="col-cat">${esc(c.cat)}</span><time datetime="${isoDate(c.date)}">${esc(c.date)}</time></div><span class="col-title">${esc(c.title)}</span><span class="col-desc">${esc(c.description)}</span></a></li>`;

function indexPage(all, topics) {
    const url = `${SITE}/column/`;
    const desc = '김하원 세무사가 실제 상담 사례로 풀어 쓴 세금 이야기를 만나 보세요.';
    const ld = {
        '@context': 'https://schema.org', '@type': 'CollectionPage', name: '세무사 칼럼', description: desc, url, inLanguage: 'ko', publisher: PUBLISHER,
        mainEntity: { '@type': 'ItemList', itemListElement: all.map((c, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/column/${c.id}.html`, name: c.title })) }
    };
    return `<!DOCTYPE html>
<html lang="ko">
<head>${HEAD_COMMON}${OG_MAIN}
    <title>세무사 칼럼 | 세무회계강남 김하원 세무사</title>
    <meta name="description" content="${esc(desc)}">
    <link rel="canonical" href="${url}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="세무사 칼럼 | 세무회계강남 김하원 세무사">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:url" content="${url}">
    ${jsonLd(ld)}
</head>
<body>
${NAV}

    <main class="inner article-wrap">
        <nav class="crumbs" aria-label="현재 위치"><a href="/">홈</a> › <span>세무사 칼럼</span></nav>
        <header class="list-head">
            <h1>세무사 칼럼</h1>
            <p>${esc(desc)}</p>
        </header>
        ${topics.length ? topicBar(topics, '', all.length) : ''}
        ${all.length ? `<ul class="col-list big">${all.map(listItem).join('')}</ul>` : '<p class="empty">첫 칼럼을 준비하고 있습니다.</p>'}
        <a class="col-all" href="https://blog.naver.com/${BLOG_ID}" target="_blank" rel="noopener">네이버 블로그 상담 사례 보기 →</a>
    </main>
${FOOTER}
</body>
</html>
`;
}

// ---------- 홈 화면(index.html) '세무사 칼럼': [최신 칼럼 | 세목별 | 업종별] 탭 ----------
// 원고의 '> **이 칼럼의 핵심**' 상자에 있는 목록을 홈 화면 핵심 내용으로 씀
function corePoints(body) {
    const m = body.match(/^>\s*\*\*이 칼럼의 핵심\*\*\s*\n((?:>.*\n?)+)/m);
    return m ? m[1].split('\n').map(l => l.replace(/^>\s*/, '')).filter(l => /^[-*]\s+/.test(l)).map(l => l.replace(/^[-*]\s+/, '').replace(/\*\*/g, '')) : [];
}

function updateHome(list, topics) {
    const file = path.join(ROOT, 'index.html');
    let html = fs.readFileSync(file, 'utf8');
    const nl = html.includes('\r\n') ? '\r\n' : '\n';
    const re = /( *)<!-- columns:home:start -->[\s\S]*?<!-- columns:home:end -->/;
    const m = html.match(re);
    if (!m) { console.warn('index.html에 <!-- columns:home:start --> 자리가 없어 홈 화면은 건너뜀'); return false; }
    const pad = m[1];
    const meta = c => `<span class="col-cat">${esc(c.cat)}</span><span>${esc(c.date)}</span>`;
    const [top, ...rest] = list;
    // 최신 칼럼: 최신 1개(요약·핵심) + 다음 5개 목록
    const latest = top ? [
        `<article class="col-feature">`,
        `    <div class="col-meta"><span class="col-new">NEW</span>${meta(top)}</div>`,
        `    <h3><a href="/column/${top.id}.html">${esc(top.title)}</a></h3>`,
        `    <p class="col-lead">${esc(top.description)}</p>`,
        ...(top.points && top.points.length ? [`    <ul class="col-points">${top.points.map(p => `<li><span class="ok">✓</span>${esc(p)}</li>`).join('')}</ul>`] : []),
        `    <a class="col-more" href="/column/${top.id}.html">칼럼 전체 읽기 →</a>`,
        `</article>`,
        `<ul class="col-list">`,
        ...rest.slice(0, 5).map(c => `    <li><a href="/column/${c.id}.html"><div class="col-meta">${meta(c)}</div><span class="col-title">${esc(c.title)}</span></a></li>`),
        `    <li><a class="col-all" href="/column/">세무사 칼럼 전체 보기 →</a></li>`,
        `</ul>`
    ] : [`<a class="col-more" href="/column/">세무사 칼럼 보기 →</a>`];
    // 세목별·업종별: 주제 버튼 + (왼쪽) 그 주제 최신 칼럼 요약 + (오른쪽) 다음 3개와 주제 페이지 링크
    const topicPane = t => {
        const [f, ...more] = t.cols;
        return [
            `    <div class="ct-topic" data-topic="${t.slug}">`,
            `        <article class="ct-feat">`,
            `            <div class="col-meta">${meta(f)}</div>`,
            `            <h3><a href="/column/${f.id}.html">${esc(f.title)}</a></h3>`,
            `            <p>${esc(f.description)}</p>`,
            `            <a class="col-more" href="/column/${f.id}.html">칼럼 읽기 →</a>`,
            `        </article>`,
            `        <ul class="col-list">`,
            ...more.slice(0, 3).map(c => `            <li><a href="/column/${c.id}.html"><div class="col-meta">${meta(c)}</div><span class="col-title">${esc(c.title)}</span></a></li>`),
            ...(t.guide ? [`            <li><a class="col-all" href="${t.guide}">${esc(t.name)} 세금 상담 안내 →</a></li>`] : []),
            `            <li><a class="col-all" href="${topicUrl(t)}">${esc(t.name)} 칼럼 전체 보기 →</a></li>`,
            `        </ul>`,
            `    </div>`
        ];
    };
    const groupPane = g => {
        const ts = topics.filter(t => t.group === g);
        return ts.length ? [
            `<div class="ct-pane" id="ct-${g}" role="tabpanel" hidden>`,
            `    <div class="ct-sub">${ts.map(t => `<a href="${topicUrl(t)}" data-topic="${t.slug}">${esc(t.name)}</a>`).join('')}</div>`,
            ...ts.flatMap(topicPane),
            `</div>`
        ] : [];
    };
    const groups = Object.keys(GROUPS).filter(g => topics.some(t => t.group === g));
    const body = [
        `<div class="ct-tabs" role="tablist">`,
        `    <button type="button" role="tab" aria-selected="true" aria-controls="ct-latest">최신 칼럼</button>`,
        ...groups.map(g => `    <button type="button" role="tab" aria-selected="false" aria-controls="ct-${g}">${GROUPS[g]}</button>`),
        `</div>`,
        `<div class="ct-pane" id="ct-latest" role="tabpanel">`,
        ...latest.map(l => '    ' + l),
        `</div>`,
        ...groups.flatMap(groupPane)
    ];
    const block = [`${pad}<!-- columns:home:start -->`, ...body.map(l => pad + l), `${pad}<!-- columns:home:end -->`].join(nl);
    return writeIfChanged(file, html.replace(re, block));
}

// ---------- column/rss.xml: 네이버 서치어드바이저 'RSS 제출'·구글이 새 칼럼을 빨리 찾도록 ----------
function rssFeed(all) {
    const x = s => esc(s).replace(/'/g, '&apos;');
    // 칼럼 날짜(한국 시간 오전 8시) → RSS 날짜 형식
    const pub = dot => { const [y, m, d] = dot.split('.').map(Number); return new Date(Date.UTC(y, m - 1, d, -1)).toUTCString(); };
    const items = all.slice(0, 50).map(c => [
        '    <item>',
        `      <title>${x(c.title)}</title>`,
        `      <link>${SITE}/column/${c.id}.html</link>`,
        `      <guid isPermaLink="true">${SITE}/column/${c.id}.html</guid>`,
        `      <description>${x(c.description)}</description>`,
        `      <category>${x(c.cat)}</category>`,
        `      <pubDate>${pub(c.date)}</pubDate>`,
        '    </item>'].join('\n'));
    return ['<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        '  <channel>',
        '    <title>세무사 칼럼 | 세무회계강남 김하원 세무사</title>',
        `    <link>${SITE}/column/</link>`,
        `    <atom:link href="${SITE}/column/rss.xml" rel="self" type="application/rss+xml"/>`,
        '    <description>강동구·천호역 김하원 세무사가 양도세·상속세·증여세·사업자 세금을 판례와 실제 상담 경험으로 풀어 쓴 세무사 칼럼입니다.</description>',
        '    <language>ko</language>',
        ...items,
        '  </channel>',
        '</rss>', ''].join('\n');
}

// ---------- sitemap.xml: <!-- columns:start --> ~ <!-- columns:end --> 사이를 칼럼 주소로 채움 ----------
function updateSitemap(all, topics) {
    let xml = fs.readFileSync(SITEMAP, 'utf8');
    const entry = (loc, lastmod, priority) => `    <url>\n        <loc>${loc}</loc>\n        <lastmod>${lastmod}</lastmod>\n        <priority>${priority}</priority>\n    </url>`;
    const block = ['    <!-- columns:start (scripts/build-columns.js가 자동으로 채움) -->',
        entry(`${SITE}/column/`, isoDate(all[0]?.date || dotDate(Date.now())), '0.8'),
        ...topics.map(t => entry(`${SITE}${topicUrl(t)}`, isoDate(t.cols[0].updated || t.cols[0].date), '0.7')),
        ...all.map(c => entry(`${SITE}/column/${c.id}.html`, isoDate(c.updated || c.date), '0.7')),
        '    <!-- columns:end -->'].join('\n');
    if (/<!-- columns:start[\s\S]*?<!-- columns:end -->/.test(xml)) xml = xml.replace(/ *<!-- columns:start[\s\S]*?<!-- columns:end -->/, block);
    else xml = xml.replace('</urlset>', `${block}\n</urlset>`);
    return writeIfChanged(SITEMAP, xml);
}

// ---------- 실행 ----------
async function main() {
    const sources = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter(f => f.endsWith('.md') && f !== 'README.md').map(readSource) : [];
    const old = fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : [];
    const rss = sources.some(s => !old.find(c => c.src === s.file)) ? await readRss() : [];
    const now = Date.now();
    const today = dotDate(now);
    const list = [];

    for (const src of sources) {
        const m = src.meta;
        let col = old.find(c => c.src === src.file);
        if (!col) {
            // 아직 안 올라간 칼럼: 블로그 글이 올라왔는지, 게시할 때가 됐는지 확인
            if (!rss) continue;
            const isId = /^\d{9,}$/.test(m.blog);
            const post = rss.find(p => (isId ? p.id === m.blog : p.title === norm(m.blog)));
            if (!post && !isId) { console.log(`대기: 블로그에 아직 없는 글 → ${src.file}`); continue; }
            if (m.publish) {
                // publish: 칸(한국 시간 '2026-12-04 08:00')이 있으면 그 시각이 지난 뒤 어느 실행에서든 올림
                const pm = m.publish.match(/^(\d{4})[-.](\d{1,2})[-.](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?$/);
                if (!pm) throw new Error(`${src.file}: 'publish:' 칸은 2026-12-04 08:00 형식으로 적어 주세요`);
                const at = Date.UTC(+pm[1], +pm[2] - 1, +pm[3], +(pm[4] || 0) - 9, +(pm[5] || 0));
                if (now < at) { console.log(`대기: 게시 시각(${m.publish}) 전 → ${src.file}`); continue; }
            } else {
                // 기본: 블로그 발행일(한국 시간) 다음 날 오전 8시 이후의 아침 정기 실행에서 올림
                const pd = post ? dotDate(post.pub) : (m.date || '').replace(/-/g, '.');
                const dm = pd.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
                const at = dm ? Date.UTC(+dm[1], +dm[2] - 1, +dm[3] + 1, PUBLISH_HOUR - 9) : 0;
                if (now < at) { console.log(`대기: 블로그 발행 다음 날 오전 ${PUBLISH_HOUR}시 전 → ${src.file}`); continue; }
                // 밤사이(한국 시간 0시~8시) 실행에서는 올리지 않고 아침까지 기다림
                if (kst(now).getUTCHours() < PUBLISH_HOUR) { console.log(`대기: 오늘 오전 ${PUBLISH_HOUR}시 이후 실행에서 게시 → ${src.file}`); continue; }
            }
            const id = post ? post.id : m.blog;
            // 칼럼 날짜 = 원고의 date: 칸, 없으면 블로그 발행일 (목록이 블로그 순서와 같게)
            col = { id, src: src.file, date: m.date ? m.date.replace(/-/g, '.') : (post ? dotDate(post.pub) : today), blogUrl: post ? post.url : `https://blog.naver.com/${BLOG_ID}/${id}` };
            console.log(`새 칼럼: column/${id}.html ${m.title}`);
        }
        const next = { ...col, title: m.title, description: m.description, cat: m.cat, keywords: m.keywords || '' };
        if (m.topics) next.topics = m.topics.split(',').map(x => x.trim()).filter(Boolean); else delete next.topics;
        // 원고를 고쳤으면 수정일 표시
        if (old.find(c => c.src === src.file) && (col.title !== next.title || col.description !== next.description || col.hash !== hash(src.body))) next.updated = today;
        next.hash = hash(src.body);
        next.points = corePoints(src.body);
        list.push(next);
    }

    list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    THUMBS = await makeThumbs(list, sources);
    let changed = 0;
    const topics = liveTopics(list);
    for (const col of list) changed += writeIfChanged(path.join(OUT, `${col.id}.html`), articlePage(col, sources.find(s => s.file === col.src), list, topics));
    changed += writeIfChanged(path.join(OUT, 'index.html'), indexPage(list, topics));
    for (const t of topics) changed += writeIfChanged(path.join(OUT, t.slug, 'index.html'), topicPage(t, topics, list.length));
    changed += writeIfChanged(MANIFEST, JSON.stringify(list, null, 2) + '\n');
    changed += updateSitemap(list, topics);
    changed += updateHome(list, topics);
    changed += writeIfChanged(path.join(OUT, 'rss.xml'), rssFeed(list));
    console.log(changed ? `칼럼 ${list.length}개, 파일 ${changed}개 갱신` : '칼럼 변경 없음');
}

function hash(s) { return require('crypto').createHash('sha1').update(s).digest('hex').slice(0, 10); }

main().catch(e => { console.error(e.message); process.exit(1); });
