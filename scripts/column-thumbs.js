// 세무사 칼럼 썸네일: 칼럼마다 images/column/글번호.jpg (800x800, 얼굴 사진 + 분류 + 짧은 제목)
// 검색 결과·카톡 공유 미리보기에만 쓰이고(og:image, 구조화 데이터) 칼럼 화면에는 나오지 않음.
// build-columns.js가 칼럼 페이지를 만들기 전에 부름. 짧은 제목은 원고의 thumb: 칸(줄바꿈은 ' / '),
// 없으면 칼럼 제목의 물음표(없으면 쉼표·콜론) 앞부분을 씀.
// 크롬(헤드리스)으로 그림: 내 PC는 설치된 Chrome, GitHub Actions(ubuntu)는 google-chrome. 경로는 CHROME_PATH로 바꿀 수 있음.
// 색은 세목별: 재산 세금(양도·상속·증여·종부·재개발 등)은 파랑(남색 + 하늘색 분류),
// 사업자 세금(기장·업종별·임대업·소득세 등)과 그 밖의 분류는 초록(짙은 초록 + 크림 분류).
// 원고에 color: 파랑 / color: 초록 을 적으면 그 색이 우선.
// 내용이 같으면 다시 그리지 않음(images/column/thumbs.json에 기록).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'images', 'column');
const RECORD = path.join(DIR, 'thumbs.json');
const PHOTO = path.join(ROOT, 'images', '강동구-세무사-김하원-썸네일.jpg');
const SIZE = 800;
const DESIGN = 'v2'; // 디자인을 바꾸면 이름을 바꿔 전부 다시 그림
const THEMES = {
    navy: { bg: '31,35,82', chipBg: '#8fb4e8', chipFg: '#1f2352' },   // 파랑: 홈페이지 기본색
    green: { bg: '11,94,60', chipBg: '#f4ead3', chipFg: '#0b5e3c' }  // 초록: 칼럼 강조색 + 크림
};
// 파랑으로 그릴 세목 (분류 이름에 이 말이 들어가면 파랑)
const NAVY_CATS = ['양도', '상속', '증여', '종합부동산', '종부', '재산세', '취득세', '재개발', '재건축'];
const NAVY_EXACT = ['세법']; // '업종별세법'은 초록이라 정확히 같을 때만
const themeOf = (meta, cat) => /초록|green/i.test(meta.color || '') ? 'green'
    : /파랑|파란|navy|blue/i.test(meta.color || '') ? 'navy'
    : NAVY_EXACT.includes(String(cat).trim()) || NAVY_CATS.some(k => String(cat).includes(k)) ? 'navy' : 'green';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 짧은 제목 → 줄 목록 (최대 2줄)
function headline(meta, title) {
    if (meta.thumb) return meta.thumb.split(/\s+\/\s+/).map(s => s.trim()).filter(Boolean).slice(0, 2);
    const q = title.indexOf('?');
    let t = q > 0 ? title.slice(0, q + 1) : title.split(/[,:：(]/)[0];
    t = t.trim();
    const c = t.indexOf(', ');
    if (c > 0) return [t.slice(0, c), t.slice(c + 2)];
    // 가운데 띄어쓰기에서 두 줄로
    const words = t.split(' ');
    let best = [t], gap = Infinity;
    for (let i = 1; i < words.length; i++) {
        const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
        if (Math.abs(a.length - b.length) < gap) { gap = Math.abs(a.length - b.length); best = [a, b]; }
    }
    return best;
}

function page(cat, lines, themeName) {
    const th = THEMES[themeName];
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@500;700;900&display=swap" rel="stylesheet">
<style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { width: ${SIZE}px; height: ${SIZE}px; overflow: hidden; background: rgb(${th.bg}); }
    body { position: relative; font-family: 'Noto Sans KR', sans-serif; color: #fff; }
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: center 15%; }
    .shade { position: absolute; inset: 0; background: linear-gradient(180deg, rgba(${th.bg},0) 46%, rgba(${th.bg},.6) 60%, rgba(${th.bg},.95) 74%); }
    .text { position: absolute; left: 64px; right: 64px; bottom: 56px; }
    .chip { display: inline-block; background: ${th.chipBg}; color: ${th.chipFg}; font-weight: 700; font-size: 40px; line-height: 1.35; padding: 8px 28px; border-radius: 99px; margin-bottom: 22px; }
    .title { text-shadow: 0 2px 10px rgba(0,0,0,.25); font-weight: 900; font-size: 72px; line-height: 1.22; letter-spacing: -0.02em; }
    .title div { white-space: nowrap; }
    .who { font-size: 37px; font-weight: 500; opacity: .85; margin-top: 16px; }
</style></head><body>
<img src="${pathToFileURL(PHOTO).href}" alt="">
<div class="shade"></div>
<div class="text">
    <span class="chip">${esc(cat)}</span>
    <div class="title">${lines.map(l => `<div>${esc(l)}</div>`).join('')}</div>
    <div class="who">세무회계강남 · 김하원 세무사</div>
</div>
<script>
    Promise.all([document.fonts.ready, new Promise(r => { const i = document.querySelector('img'); i.complete ? r() : (i.onload = i.onerror = r); })]).then(() => {
        // 긴 줄은 글씨를 줄여 한 줄에 맞춤
        const t = document.querySelector('.title'), max = t.clientWidth;
        let size = 72;
        while (size > 48 && [...t.children].some(d => d.scrollWidth > max)) t.style.fontSize = (size -= 2) + 'px';
        window.__font = document.fonts.check('900 72px "Noto Sans KR"');
        window.__done = true;
    });
</script></body></html>`;
}

function findChrome() {
    const list = [process.env.CHROME_PATH,
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
    return list.find(p => p && fs.existsSync(p));
}

// 크롬 DevTools(파이프)로 페이지를 그려 JPEG로 저장
function launch(chrome) {
    const args = ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--no-default-browser-check',
        '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--allow-file-access-from-files',
        `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'thumb-chrome-'))}`];
    if (process.platform === 'linux') args.push('--no-sandbox');
    const proc = spawn(chrome, [...args, 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    const pending = new Map();
    let seq = 0, buf = Buffer.alloc(0);
    proc.stdio[4].on('data', d => {
        buf = Buffer.concat([buf, d]);
        let i;
        while ((i = buf.indexOf(0)) >= 0) {
            const msg = JSON.parse(buf.subarray(0, i).toString('utf8'));
            buf = buf.subarray(i + 1);
            const p = msg.id && pending.get(msg.id);
            if (p) { pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
        }
    });
    proc.on('exit', () => pending.forEach(p => p.reject(new Error('크롬이 종료됨'))));
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        proc.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
    });
    return { proc, send };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// list: build-columns의 칼럼 목록, sources: 원고. 돌려주는 값 = { 글번호: 버전 } (썸네일이 있는 칼럼만)
async function makeThumbs(list, sources) {
    const record = fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : {};
    const jobs = [];
    for (const col of list) {
        const src = sources.find(s => s.file === col.src);
        const meta = src ? src.meta : {};
        const lines = headline(meta, col.title);
        const theme = themeOf(meta, col.cat);
        const key = crypto.createHash('sha1').update(JSON.stringify([DESIGN, theme, col.cat, lines])).digest('hex').slice(0, 8);
        const file = path.join(DIR, `${col.id}.jpg`);
        if (record[col.id] !== key || !fs.existsSync(file)) jobs.push({ col, lines, theme, key, file });
    }
    if (jobs.length) {
        const chrome = findChrome();
        if (!chrome) console.warn(`크롬을 찾지 못해 칼럼 썸네일 ${jobs.length}개를 만들지 못했습니다 (CHROME_PATH로 지정)`);
        else {
            fs.mkdirSync(DIR, { recursive: true });
            const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'column-thumb-'));
            const { proc, send } = launch(chrome);
            try {
                const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
                const { sessionId: s } = await send('Target.attachToTarget', { targetId, flatten: true });
                await send('Emulation.setDeviceMetricsOverride', { width: SIZE, height: SIZE, deviceScaleFactor: 1, mobile: false }, s);
                for (const job of jobs) {
                    const html = path.join(tmp, `${job.col.id}.html`);
                    fs.writeFileSync(html, page(job.col.cat, job.lines, job.theme));
                    await send('Page.navigate', { url: pathToFileURL(html).href }, s);
                    let state = {};
                    for (let t = 0; t < 150 && !state.done; t++) {
                        await sleep(100);
                        const r = await send('Runtime.evaluate', { expression: 'JSON.stringify({ done: !!window.__done, font: !!window.__font })', returnByValue: true }, s);
                        state = JSON.parse(r.result.value || '{}');
                    }
                    if (!state.done) { console.warn(`썸네일을 그리지 못함: ${job.col.id}`); continue; }
                    if (!state.font) console.warn(`썸네일 글꼴(Noto Sans KR)을 불러오지 못함: ${job.col.id}`);
                    const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86, clip: { x: 0, y: 0, width: SIZE, height: SIZE, scale: 1 } }, s);
                    fs.writeFileSync(job.file, Buffer.from(shot.data, 'base64'));
                    record[job.col.id] = job.key;
                    console.log(`썸네일: images/column/${job.col.id}.jpg  [${job.theme === 'green' ? '초록' : '파랑'}] ${job.lines.join(' / ')}`);
                }
            } finally {
                proc.kill();
                fs.rmSync(tmp, { recursive: true, force: true });
            }
        }
    }
    // 내려간 칼럼의 기록은 지움
    for (const id of Object.keys(record)) if (!list.find(c => c.id === id)) delete record[id];
    const text = JSON.stringify(Object.fromEntries(Object.entries(record).sort()), null, 2) + '\n';
    if (!fs.existsSync(RECORD) || fs.readFileSync(RECORD, 'utf8') !== text) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(RECORD, text); }
    const out = {};
    for (const col of list) if (record[col.id] && fs.existsSync(path.join(DIR, `${col.id}.jpg`))) out[col.id] = record[col.id];
    return out;
}

module.exports = { makeThumbs, headline };
