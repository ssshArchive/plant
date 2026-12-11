/* 松山高中校園植物輿圖 — 靜態網站版（GitHub Pages，資料在 data/plants.csv） */
(function () {
  'use strict';

  var CSV_URL = 'data/plants.csv';   // 植物資料
  var IMAGE_BASE = 'images/';         // 照片欄只填檔名時，到這個資料夾找照片
  var MAP_W = 636, MAP_H = 476;

  /* 地圖區域：座標沿用原本 map.htm 的設定（圖片 636×476 像素） */
  var REGIONS = [
    { no: 1,  name: '校門口',   alias: ['校門'],   pts: '567,228 566,470 411,470' },
    { no: 2,  name: '步道',     alias: [],         pts: '566,228 436,432 436,272 482,272 482,210 558,210' },
    { no: 3,  name: '羊腸小道', alias: [],         pts: '482,31 558,210 482,210' },
    { no: 4,  name: '榕樹道',   alias: [],         pts: '482,31 482,124 288,124' },
    { no: 5,  name: '小橋流水', alias: [],         pts: '372,124 482,124 482,210 372,210' },
    { no: 6,  name: '合作社',   alias: [],         pts: '372,124 372,210 191,210 191,170 288,124' },
    { no: 7,  name: '花香庭園', alias: [],         pts: '372,210 482,210 482,272 372,272' },
    { no: 8,  name: '懶人區',   alias: [],         pts: '191,210 372,210 372,272 191,272' },
    { no: 9,  name: '操場區',   alias: ['操場'],   pts: '191,170 191,428 25,428 25,252' },
    { no: 10, name: '川堂區',   alias: ['川堂'],   pts: '322,272 322,437 300,428 191,428 191,272' },
    { no: 11, name: '前庭區',   alias: ['前庭'],   pts: '436,272 436,432 411,470 322,437 322,272' }
  ];
  var REGION_BY_KEY = {};
  REGIONS.forEach(function (r) {
    r.points = r.pts.split(' ').map(function (p) { return p.split(',').map(Number); });
    r.center = centroid(r.points);
    r.plants = [];
    [r.name, String(r.no)].concat(r.alias).forEach(function (k) { REGION_BY_KEY[k] = r; });
  });

  var state = { plants: [], byId: {}, inAppNav: false };
  var app = document.getElementById('app');
  var tip = document.getElementById('tip');
  var qInput = document.getElementById('q');

  /* ---------- 小工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function centroid(pts) {
    var a = 0, cx = 0, cy = 0;
    for (var i = 0; i < pts.length; i++) {
      var p = pts[i], q = pts[(i + 1) % pts.length];
      var f = p[0] * q[1] - q[0] * p[1];
      a += f; cx += (p[0] + q[0]) * f; cy += (p[1] + q[1]) * f;
    }
    a *= 0.5;
    return [cx / (6 * a), cy / (6 * a)];
  }
  function splitList(s) {
    return String(s || '').split(/[、,，;；\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function norm(s) { return String(s || '').toLowerCase().replace(/臺/g, '台').replace(/\s+/g, ''); }

  function photoUrl(v) {
    v = v.trim();
    if (/^https?:\/\//i.test(v)) {
      var m = v.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([\w-]{20,})/);
      if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1600';
      return v;
    }
    return IMAGE_BASE + v.split('/').map(encodeURIComponent).join('/');
  }

  var PLACEHOLDER = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#e9e4d4"/>' +
    '<path d="M150 210c0-62 44-93 100-98-4 54-36 98-100 98z" fill="#c9c1a6"/><path d="M150 210l64-64" stroke="#e9e4d4" stroke-width="6"/>' +
    '<text x="200" y="262" text-anchor="middle" font-size="22" fill="#9a917a" font-family="sans-serif">尚無照片</text></svg>');

  function imgTag(p, cls, lazy) {
    var src = p.photos.length ? photoUrl(p.photos[0]) : PLACEHOLDER;
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="' + esc(p.name) + '"' +
      (lazy ? ' loading="lazy"' : '') + ' onerror="this.onerror=null;this.src=\'' + PLACEHOLDER + '\'">';
  }

  /* ---------- CSV ---------- */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    var rows = [], row = [], field = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c !== '\r') field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function toPlants(rows) {
    var head = (rows.shift() || []).map(function (h) { return h.trim(); });
    var col = function (r, name) { var i = head.indexOf(name); return i < 0 ? '' : (r[i] || '').trim(); };
    if (head.indexOf('名稱') < 0) throw new Error('找不到「名稱」欄');
    var list = [], used = {};
    rows.forEach(function (r, i) {
      var name = col(r, '名稱');
      if (!name) return;
      var id = col(r, '編號') || ('n' + (i + 1));
      while (used[id]) id += '_';
      used[id] = true;
      var regions = [];
      splitList(col(r, '區域')).forEach(function (k) {
        var reg = REGION_BY_KEY[k];
        if (reg && regions.indexOf(reg) < 0) regions.push(reg);
      });
      list.push({
        id: id, name: name, sci: col(r, '學名'), family: col(r, '科名'),
        dist: col(r, '分布'), feature: col(r, '特徵'), toxic: col(r, '毒性'),
        regions: regions, photos: splitList(col(r, '照片'))
      });
    });
    return list;
  }

  function load() {
    return fetch(CSV_URL, { cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('讀不到 ' + CSV_URL + '（HTTP ' + res.status + '）');
      return res.text();
    }).then(function (txt) {
      var plants = toPlants(parseCSV(txt));
      state.plants = plants;
      plants.forEach(function (p) {
        state.byId[p.id] = p;
        p.regions.forEach(function (r) { r.plants.push(p); });
      });
      document.getElementById('source-note').textContent = '共 ' + plants.length + ' 種植物';
    });
  }

  /* ---------- 地圖 ---------- */
  function mapSVG(opts) {
    opts = opts || {};
    var sel = opts.selected || [];
    var s = '<svg class="campus-map' + (opts.mini ? ' mini' : '') + '" viewBox="0 0 ' + MAP_W + ' ' + MAP_H +
      '" role="group" aria-label="松山高中校園地圖">' +
      '<image href="sssh_map.gif" width="' + MAP_W + '" height="' + MAP_H + '"/>';
    REGIONS.forEach(function (r) {
      var on = sel.indexOf(r) >= 0;
      s += '<polygon class="region' + (on ? ' is-on' : '') + '" points="' + r.pts + '" data-no="' + r.no + '"' +
        ' tabindex="0" role="button" aria-label="' + esc(r.name + '，' + r.plants.length + ' 種植物') + '"' +
        (on ? ' aria-pressed="true"' : '') + '/>';
    });
    REGIONS.forEach(function (r) {
      var on = sel.indexOf(r) >= 0;
      s += '<text class="region-label' + (on ? ' is-on' : '') + '" data-no="' + r.no + '" x="' + r.center[0].toFixed(1) +
        '" y="' + r.center[1].toFixed(1) + '">' + esc(r.name) + '</text>';
    });
    return s + '</svg>';
  }

  function bindMap(root) {
    var svg = root.querySelector('svg.campus-map');
    if (!svg) return;
    var regionOf = function (el) { return el && el.dataset && REGIONS[Number(el.dataset.no) - 1]; };
    svg.addEventListener('click', function (e) {
      var r = regionOf(e.target.closest('.region'));
      if (r) go('area=' + encodeURIComponent(r.name));
    });
    svg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var r = regionOf(e.target.closest('.region'));
      if (r) { e.preventDefault(); go('area=' + encodeURIComponent(r.name)); }
    });
    if (svg.classList.contains('mini')) return;
    svg.addEventListener('mousemove', function (e) {
      var poly = e.target.closest('.region');
      var r = regionOf(poly);
      svg.querySelectorAll('.region-label.is-hover').forEach(function (t) { t.classList.remove('is-hover'); });
      if (!r) { tip.hidden = true; return; }
      var lab = svg.querySelector('.region-label[data-no="' + r.no + '"]');
      if (lab) lab.classList.add('is-hover');
      var names = r.plants.map(function (p) { return p.name; });
      var more = names.length > 10 ? '…等 ' + names.length + ' 種' : '';
      tip.innerHTML = '<strong>' + esc(r.name) + '</strong><span>' +
        (names.length ? esc(names.slice(0, 10).join('、')) + esc(more) : '目前沒有登錄植物') + '</span>';
      tip.hidden = false;
      var x = e.clientX + 16, y = e.clientY + 18;
      var w = tip.offsetWidth, h = tip.offsetHeight;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 12;
      if (y + h > window.innerHeight - 8) y = e.clientY - h - 12;
      tip.style.left = x + 'px'; tip.style.top = y + 'px';
    });
    svg.addEventListener('mouseleave', function () {
      tip.hidden = true;
      svg.querySelectorAll('.region-label.is-hover').forEach(function (t) { t.classList.remove('is-hover'); });
    });
  }

  /* ---------- 畫面 ---------- */
  function cards(list) {
    if (!list.length) return '<p class="empty">找不到符合的植物。</p>';
    return '<ul class="cards">' + list.map(function (p) {
      return '<li><a class="card" href="#plant=' + encodeURIComponent(p.id) + '">' + imgTag(p, 'card-img', true) +
        '<span class="card-body"><span class="card-name">' + esc(p.name) + '</span>' +
        (p.sci ? '<span class="card-sci">' + esc(p.sci) + '</span>' : '') + '</span></a></li>';
    }).join('') + '</ul>';
  }

  function chips(active) {
    return '<nav class="chips" aria-label="校園區域">' + REGIONS.map(function (r) {
      return '<a class="chip' + (r === active ? ' is-on' : '') + '" href="#area=' + encodeURIComponent(r.name) + '"' +
        (r === active ? ' aria-current="true"' : '') + '><span class="chip-no">' + r.no + '</span>' + esc(r.name) +
        '<span class="chip-count">' + r.plants.length + '</span></a>';
    }).join('') + '</nav>';
  }

  function renderHome(mode, arg) {
    var region = mode === 'area' ? REGION_BY_KEY[arg] : null;
    var panel;
    if (region) {
      panel = '<h2 class="panel-title"><span class="panel-no">' + region.no + '</span>' + esc(region.name) +
        '<small>' + region.plants.length + ' 種植物</small></h2>' + cards(region.plants);
    } else if (mode === 'q') {
      var key = norm(arg);
      var hits = state.plants.filter(function (p) {
        return norm(p.name).indexOf(key) >= 0 || norm(p.sci).indexOf(key) >= 0 || norm(p.family).indexOf(key) >= 0;
      });
      panel = '<h2 class="panel-title">搜尋「' + esc(arg) + '」<small>' + hits.length + ' 筆</small></h2>' + cards(hits);
    } else if (mode === 'all') {
      panel = '<h2 class="panel-title">全部植物<small>' + state.plants.length + ' 種</small></h2>' + cards(state.plants);
    } else {
      panel = '<div class="intro"><h2>想知道校園裡有哪些植物嗎？</h2>' +
        '<p>把滑鼠移到地圖上的區域，就能看到那裡種了哪些植物；點一下，看每種植物的介紹與照片。也可以從上方搜尋植物名稱。</p>' +
        '<a class="btn" href="#all">瀏覽全部 ' + state.plants.length + ' 種植物</a></div>';
    }
    app.innerHTML =
      '<div class="home">' +
        '<section class="map-card" aria-label="校園地圖">' + mapSVG({ selected: region ? [region] : [] }) +
          '<p class="map-hint">點選地圖或下方區域名稱</p>' + chips(region) + '</section>' +
        '<section class="panel" id="panel" aria-live="polite">' + panel + '</section>' +
      '</div>';
    bindMap(app);
    return region || mode === 'q' || mode === 'all';
  }

  function row(label, value, cls) {
    if (!value) return '';
    return '<div class="info-row' + (cls ? ' ' + cls : '') + '"><dt>' + label + '</dt><dd>' + esc(value) + '</dd></div>';
  }

  function renderPlant(id) {
    var p = state.byId[id];
    if (!p) { app.innerHTML = '<p class="empty">找不到這筆植物資料。<a href="#">回首頁</a></p>'; return; }
    var photos = p.photos.length ? p.photos.map(function (ph, i) {
      var u = photoUrl(ph);
      return '<a class="photo' + (i ? ' photo-more' : '') + '" href="' + esc(u) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(u) + '" alt="' + esc(p.name + (i ? '（' + (i + 1) + '）' : '')) + '"' +
        ' onerror="this.onerror=null;this.src=\'' + PLACEHOLDER + '\'"></a>';
    }).join('') : '<div class="photo"><img src="' + PLACEHOLDER + '" alt="尚無照片"></div>';
    var where = p.regions.length
      ? '<div class="where"><h3>在校園哪裡</h3><div class="where-chips">' + p.regions.map(function (r) {
          return '<a class="chip is-on" href="#area=' + encodeURIComponent(r.name) + '"><span class="chip-no">' + r.no + '</span>' + esc(r.name) + '</a>';
        }).join('') + '</div>' + mapSVG({ selected: p.regions, mini: true }) + '</div>'
      : '<div class="where"><h3>在校園哪裡</h3><p class="muted">尚未標示區域。</p></div>';
    app.innerHTML =
      '<article class="plant">' +
        '<button class="back" type="button">← 返回</button>' +
        '<div class="plant-grid">' +
          '<div class="photos">' + photos + '</div>' +
          '<div class="plant-info">' +
            '<h1>' + esc(p.name) + '</h1>' +
            (p.sci ? '<p class="sci">' + esc(p.sci) + '</p>' : '') +
            '<dl class="info">' + row('科名', p.family) + row('分布', p.dist) + row('特徵', p.feature) +
              row('毒性', p.toxic, 'toxic') + '</dl>' +
            where +
          '</div>' +
        '</div>' +
      '</article>';
    app.querySelector('.back').addEventListener('click', function () {
      if (state.inAppNav) history.back(); else go('');
    });
    bindMap(app);
    document.title = p.name + '｜松山高中校園植物輿圖';
    window.scrollTo(0, 0);
  }

  /* ---------- 路由（網址 # 後面） ---------- */
  function go(hash) { location.hash = hash; }

  function route() {
    tip.hidden = true;
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    var m = h.match(/^(area|q|plant)=(.*)$/);
    var mode = m ? m[1] : (h === 'all' ? 'all' : '');
    var arg = m ? m[2] : '';
    document.title = '松山高中校園植物輿圖';
    if (document.activeElement !== qInput) qInput.value = mode === 'q' ? arg : '';
    if (mode === 'plant') return renderPlant(arg);
    var focusPanel = renderHome(mode, arg);
    if (focusPanel && mode !== 'q' && window.innerWidth < 900) {
      var panel = document.getElementById('panel');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  var qTimer;
  qInput.addEventListener('input', function () {
    clearTimeout(qTimer);
    qTimer = setTimeout(function () {
      var v = qInput.value.trim();
      history.replaceState(null, '', v ? '#q=' + encodeURIComponent(v) : location.pathname + location.search);
      route();
    }, 200);
  });
  qInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { var c = app.querySelector('.card'); if (c) c.focus(); }
  });

  window.addEventListener('hashchange', function () { state.inAppNav = true; route(); });

  load().then(route).catch(function (err) {
    console.error(err);
    app.innerHTML = '<p class="empty">資料載入失敗，請稍後再試。（' + esc(err && err.message || err) + '）</p>';
  });
})();
