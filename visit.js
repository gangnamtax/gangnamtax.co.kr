// 홈페이지 방문 기록: 페이지를 열 때마다 구글 시트 '방문기록' 탭에 한 줄 남김 (Apps Script Code.gs 의 visit_)
// 실제 사이트(gangnamtax.co.kr)에서만 기록하고, 내 컴퓨터에서 테스트할 때는 기록하지 않음
(function () {
  try {
    if (!/(^|\.)gangnamtax\.co\.kr$/.test(location.hostname)) return;
    var URL = 'https://script.google.com/macros/s/AKfycbyL-g8WPHabkFEKsiAut9mdJXYU4zNLJ6eDfiS0no6YC21JBb0_mSFdyCL5963W3BgWcQ/exec';

    // 브라우저마다 무작위 번호를 한 번 만들어 두고 계속 씀 (같은 사람의 재방문 구분용)
    var vid = '';
    try {
      vid = localStorage.getItem('gt_vid') || '';
      if (!vid) {
        vid = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : Date.now().toString(36) + Math.random().toString(36).slice(2);
        localStorage.setItem('gt_vid', vid);
      }
    } catch (e) {}

    // 내 기기 표시: 주소 끝에 ?me=1 을 붙여 한 번 열면 이 브라우저의 방문은 '내방문기록' 탭으로 따로 기록됨 (?me=0 이면 해제)
    var me = false;
    try {
      var u = new window.URL(location.href), mp = u.searchParams.get('me');
      if (mp === '1') { localStorage.setItem('gt_me', '1'); alert('이 기기(브라우저)의 방문은 이제 \'내방문기록\' 탭에 따로 기록됩니다.'); }
      if (mp === '0') { localStorage.removeItem('gt_me'); alert('내 기기 표시를 해제했습니다.'); }
      if (mp === '0' || mp === '1') { u.searchParams.delete('me'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
      me = localStorage.getItem('gt_me') === '1';
    } catch (e) {}

    // 다른 사이트(검색, 블로그 등)에서 들어온 경우에만 그 사이트 주소를 남김
    // 검색 사이트가 검색어를 주소에 담아 넘겨준 경우에만 검색어도 남김 (구글 등 대부분은 사이트 주소만 넘겨줌)
    var ref = '', inside = false, kw = '';
    try {
      if (document.referrer) {
        var r = new window.URL(document.referrer);
        if (/(^|\.)gangnamtax\.co\.kr$/.test(r.hostname)) inside = true;
        else {
          ref = r.hostname;
          var keys = ['query', 'q', 'oquery', 'wd', 'keyword', 'search_query', 'p'];
          for (var i = 0; i < keys.length && !kw; i++) kw = (r.searchParams.get(keys[i]) || '').trim();
        }
      }
    } catch (e) {}

    // 유입(entry): 이 창(탭)에서 사이트에 처음 들어온 페이지만. 사이트 안에서 옮겨 다니거나 새로고침한 것은 유입이 아님
    var entry = !inside;
    try {
      if (sessionStorage.getItem('gt_in')) entry = false;
      sessionStorage.setItem('gt_in', '1');
    } catch (e) {}

    // 주소창 없이 앱 안에서 연 경우(카카오톡 등은 이전 사이트 주소를 넘겨주지 않음): 앱 이름만
    var ua = navigator.userAgent || '', app = '';
    if (/KAKAOTALK/i.test(ua)) app = 'kakaotalk';
    else if (/NAVER\(inapp|NAVER\//.test(ua)) app = 'naver';
    else if (/Instagram/.test(ua)) app = 'instagram';
    else if (/FBAN|FBAV/.test(ua)) app = 'facebook';
    else if (/BAND\//.test(ua)) app = 'band';
    else if (/\bLine\//.test(ua)) app = 'line';

    // 링크에 꼬리표를 붙여 나눠 준 경우 (예: gangnamtax.co.kr/?utm_source=블로그)
    var src = '';
    try { src = new window.URL(location.href).searchParams.get('utm_source') || ''; } catch (e) {}

    var page = location.pathname;
    try { page = decodeURIComponent(page); } catch (e) {}

    // 방문자 종류 구분용: 브라우저 정보(검색·AI 로봇은 여기에 이름이 있음), 자동화 브라우저 표시, 화면 크기 (사람을 특정하지 않는 기술 정보)
    var wd = false, scr = '';
    try { wd = navigator.webdriver === true; } catch (e) {}
    try { scr = screen.width + 'x' + screen.height; } catch (e) {}

    var body = JSON.stringify({ action: 'visit', page: page, vid: vid, ref: ref, entry: entry, app: app, src: src.slice(0, 30), kw: kw.slice(0, 60), me: me,
      ua: ua.slice(0, 300), wd: wd, scr: scr });
    if (navigator.sendBeacon) {
      navigator.sendBeacon(URL, new Blob([body], { type: 'text/plain;charset=utf-8' }));
    } else {
      fetch(URL, { method: 'POST', mode: 'no-cors', keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: body });
    }
  } catch (e) {}
})();
