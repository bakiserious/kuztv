'use strict';
/* Kuz TV — Samsung Tizen için Netflix tarzı IPTV oynatıcı */
var S = { cfg: null, items: { live: [], movie: [], series: [] }, cats: { live: [], movie: [], series: [] }, byCat: { live: {}, movie: {}, series: {} },
  fav: [], hist: [], info: {}, stack: [], view: 'login', focusEl: null, cur: null, playList: [], playIdx: 0 };
var B = { tab: 'home', rows: [], row: -1, cols: [], nav: 0, rendered: 0, el: null };
var PER_ROW = 30, CHUNK = 60;
var $ = function (s) { return document.querySelector(s); };
var KEY = { L: 37, U: 38, R: 39, D: 40, OK: 13, BACK: 10009, ESC: 27, RED: 403, GREEN: 404, PLAY: 415, PAUSE: 19, PP: 10252, STOP: 413, FF: 417, RW: 412, CHUP: 427, CHDN: 428 };

/* ---------- yardımcılar ---------- */
function store(k, v) {
  try { if (v === undefined) { var x = localStorage.getItem('ktv_' + k); return x ? JSON.parse(x) : null; }
    localStorage.setItem('ktv_' + k, JSON.stringify(v)); } catch (e) { return null; }
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function msg(id, t) { var e = $(id); if (e) e.textContent = t || ''; }
function loading(on) { $('#loading').classList.toggle('hide', !on); }
var toastT = null;
function toast(t) { var e = $('#toast'); e.textContent = t; e.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.add('hide'); }, 2200); }
function arr(a) { return Array.isArray(a) ? a : []; }
function fmt(ms) { var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + ('0' + m).slice(-2) : m) + ':' + ('0' + x).slice(-2); }
function http(url, json) {
  return new Promise(function (ok, fail) {
    var x = new XMLHttpRequest();
    x.open('GET', url, true); x.timeout = 90000;
    x.onload = function () {
      if (x.status >= 200 && x.status < 300) {
        if (!json) return ok(x.responseText);
        try { ok(JSON.parse(x.responseText)); } catch (e) { fail(new Error('Sunucudan beklenmeyen cevap geldi')); }
      } else fail(new Error('Sunucu hatası: ' + x.status));
    };
    x.onerror = function () { fail(new Error('Sunucuya ulaşılamadı. Adresi kontrol et.')); };
    x.ontimeout = function () { fail(new Error('Sunucu çok geç cevap verdi')); };
    x.send();
  });
}


/* ---------- CİHAZA GÖRE AYAR ----------
   Cihazın modeli okunur, GitHub'daki devices.json listesinden uygun ayar alınır. Listede yoksa hiçbir şey değişmez.
   Ayarlar > "Bu TV hangisi?" ile elle seçilebilir; seçim yalnız o cihazda saklanır. */
var DEVDB = {"v":1,"devices":[{"id":"mistick","name":"Mi Stick / Mi TV Stick","match":["MiTV","Mi TV Stick"],"set":{"fx":"lite","img":"small","prev":"off","buf":8}},{"id":"mibox","name":"Mi Box","match":["MIBOX","Mi Box"],"set":{"fx":"lite","img":"small","prev":"off","buf":8}},{"id":"philipsmi","name":"Philips + Mi","match":[],"set":{"fx":"lite","img":"small","prev":"off","buf":8,"txt":"big"}},{"id":"tu8000","name":"Samsung TU8000 (ev, 55 inç)","match":["[UQ]E\\d\\dTU8","TU80"],"set":{}},{"id":"q60d","name":"Samsung Q60D","match":["QE\\d\\dQ60D","Q60D"],"set":{}},{"id":"samsung","name":"Diğer Samsung TV","match":["Tizen"],"set":{}},{"id":"weak","name":"Eski / yavaş TV kutusu","match":[],"set":{"fx":"lite","img":"small","prev":"off","buf":8}},{"id":"normal","name":"Normal (ayar yok)","match":[],"set":{}}]};
var DEV = { model: '', cur: null, set: {} };
function devDb() { var d = store('devdb'); return d && Array.isArray(d.devices) && d.v >= DEVDB.v ? d : DEVDB; }
function devById(id) { return devDb().devices.filter(function (d) { return d.id === id; })[0] || null; }
function devAuto() {
  var t = (DEV.model + ' ' + navigator.userAgent), L = devDb().devices;
  for (var i = 0; i < L.length; i++) { var m = arr(L[i].match); for (var j = 0; j < m.length; j++) { try { if (new RegExp(m[j], 'i').test(t)) return L[i]; } catch (e) {} } }
  if (/Android/i.test(t) && !isTouch() && navigator.deviceMemory && navigator.deviceMemory <= 1) return devById('weak');
  return null;
}
function devApply() {
  var sel = store('dev_sel'), d = (sel && devById(sel)) || devAuto(), o = store('dev_ov') || {}, s = {}, k;
  DEV.cur = d; DEV.manual = !!(sel && devById(sel));
  for (k in (d && d.set) || {}) s[k] = d.set[k];
  for (k in o) s[k] = o[k];
  DEV.set = s;
  var h = document.documentElement, e = +s.edge || 0;
  h.classList.toggle('lite', s.fx === 'lite');
  h.classList.toggle('bigtxt', s.txt === 'big');
  h.classList.toggle('edge', e > 0); h.style.setProperty('--edge', String(1 - e / 50));
  h.classList.toggle('clr-warm', s.clr === 'warm'); h.classList.toggle('clr-dim', s.clr === 'dim');
  devLabels();
}
function devImg(u) { return DEV.set.img === 'small' ? String(u).replace(/(image\.tmdb\.org\/t\/p\/)(original|w\d+(?:_and_h\d+[a-z0-9_]*)?)\//i, '$1w342/') : u; }
function devBuf(n) { var b = +DEV.set.buf; return b > 0 ? Math.max(2, Math.min(20, b)) : n; }
var DEV_OPT = {
  fx: ['s-fx', 'Animasyon', [['full', 'Tam'], ['lite', 'Az (daha akıcı)']]],
  txt: ['s-txt', 'Yazı boyutu', [['norm', 'Normal'], ['big', 'Büyük']]],
  edge: ['s-edge', 'Kenar boşluğu', [[0, 'Yok'], [1, 'Az'], [2, 'Orta'], [3, 'Çok']]],
  clr: ['s-clr', 'Menü rengi', [['norm', 'Normal'], ['warm', 'Sıcak (mavi azaltılmış)'], ['dim', 'Loş']]]
};
function devOptIdx(k) { var L = DEV_OPT[k][2], v = DEV.set[k]; for (var i = 0; i < L.length; i++) if (L[i][0] === v) return i; return 0; }
function devLabels() {
  var b = $('#s-dev'); if (!b) return;
  b.textContent = 'Bu TV hangisi?  ' + (DEV.manual ? DEV.cur.name : 'Otomatik' + (DEV.cur ? ' (' + DEV.cur.name + ')' : ' (normal ayar)'));
  for (var k in DEV_OPT) { var e = $('#' + DEV_OPT[k][0]); if (e) e.textContent = DEV_OPT[k][1] + ': ' + DEV_OPT[k][2][devOptIdx(k)][1]; }
  if ($('#s-prev') && typeof prevText === 'function') $('#s-prev').textContent = prevText();
}
function devPick(open) {
  var box = $('#s-devlist'); if (!box) return;
  if (!open) { box.innerHTML = ''; box.classList.add('hide'); return; }
  var sel = DEV.manual ? DEV.cur.id : '';
  box.innerHTML = [{ id: '', name: 'Otomatik tanı' }].concat(devDb().devices).map(function (d) { return '<button class="f btn" data-dev="' + esc(d.id) + '">' + (d.id === sel ? '✓  ' : '') + esc(d.name) + '</button>'; }).join('') +
    '<p>Cihazın kendini şöyle tanıtıyor: ' + esc(devModelText()) + '</p>';
  box.classList.remove('hide');
  box.querySelectorAll('button').forEach(function (b) { b.onclick = function () { store('dev_sel', b.dataset.dev || null); store('dev_ov', {}); devPick(false); devApply(); setFocus($('#s-dev')); toast('Ayar uygulandı: ' + (b.dataset.dev ? DEV.cur.name : 'Otomatik')); }; });
  setFocus(box.querySelectorAll('button')[0]);
}
function devModelText() { if (DEV.model) return DEV.model; var m = /Android [^;)]*;\s*([^;)]+?)(?: Build|;|\))/.exec(navigator.userAgent); return m ? m[1] : /Tizen/.test(navigator.userAgent) ? 'Samsung TV' : /Windows/.test(navigator.userAgent) ? 'Windows bilgisayar' : 'bilinmiyor'; }
function devSettings() {
  if (!$('#s-dev')) return;
  $('#s-dev').onclick = function () { devPick($('#s-devlist').classList.contains('hide')); };
  Object.keys(DEV_OPT).forEach(function (k) { var e = $('#' + DEV_OPT[k][0]); if (e) e.onclick = function () {
    var L = DEV_OPT[k][2], o = store('dev_ov') || {}; o[k] = L[(devOptIdx(k) + 1) % L.length][0]; store('dev_ov', o); devApply(); }; });
}
function devModel(m) { m = String(m || '').trim(); if (!m || m === 'K' || DEV.model.indexOf(m) >= 0) return; DEV.model = (DEV.model + ' ' + m).trim(); devApply(); }
function devInit() {
  devApply(); devSettings();
  try { if (window.webapis && webapis.productinfo) devModel(webapis.productinfo.getRealModel ? webapis.productinfo.getRealModel() : webapis.productinfo.getModel()); } catch (e) {}
  try { if (window.tizen && tizen.systeminfo) tizen.systeminfo.getPropertyValue('BUILD', function (b) { devModel(b && b.model); }, function () {}); } catch (e) {}
  try { if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) navigator.userAgentData.getHighEntropyValues(['model']).then(function (r) { devModel(r && r.model); }, function () {}); } catch (e) {}
  setTimeout(devFetch, 8000);
}
function devFetch() {
  updGet(UPD.base + 'devices.json').then(function (t) { var d = JSON.parse(t); if (d && Array.isArray(d.devices) && d.devices.length) { store('devdb', d); devApply(); } }).catch(function () {});
}

/* ---------- veri ---------- */
function normServer(s) { s = s.trim().replace(/\/+$/, ''); if (!/^https?:\/\//i.test(s)) s = 'http://' + s; return s; }
function xtApi(action, extra) {
  var c = S.cfg;
  return http(c.server + '/player_api.php?username=' + encodeURIComponent(c.user) + '&password=' + encodeURIComponent(c.pass) +
    (action ? '&action=' + action : '') + (extra || ''), true);
}
function year(s) { var m = /(19|20)\d\d/.exec(s || ''); return m ? m[0] : ''; }

function loadXtream() {
  var c = S.cfg, base = c.server, u = encodeURIComponent(c.user), p = encodeURIComponent(c.pass);
  return xtApi('').then(function (info) {
    if (!info || !info.user_info || String(info.user_info.auth) !== '1') throw new Error('Kullanıcı adı veya şifre hatalı');
    srvClock(info.server_info);
    return Promise.all([xtApi('get_live_categories'), xtApi('get_live_streams'), xtApi('get_vod_categories'), xtApi('get_vod_streams'),
      xtApi('get_series_categories'), xtApi('get_series')]);
  }).then(function (r) {
    function catMap(list) { var m = {}; arr(list).forEach(function (c) { m[c.category_id] = c.category_name; }); return m; }
    var lc = catMap(r[0]), vc = catMap(r[2]), sc = catMap(r[4]);
    S.items.live = arr(r[1]).map(function (s) { return { k: 'live', id: 'l' + s.stream_id, name: s.name, logo: s.stream_icon, cat: lc[s.category_id] || 'Diğer',
      url: base + '/live/' + u + '/' + p + '/' + s.stream_id + '.ts',
      arc: String(s.tv_archive) === '1' ? Math.max(1, +s.tv_archive_duration || 1) : 0, xc: { b: base, u: u, p: p, id: s.stream_id } }; });
    S.items.movie = arr(r[3]).map(function (s) { return { k: 'movie', id: 'm' + s.stream_id, vid: s.stream_id, name: s.name, logo: s.stream_icon, cat: vc[s.category_id] || 'Diğer',
      rating: parseFloat(s.rating) || 0, added: +s.added || 0, url: base + '/movie/' + u + '/' + p + '/' + s.stream_id + '.' + (s.container_extension || 'mp4') }; });
    S.items.series = arr(r[5]).map(function (s) { return { k: 'series', id: 's' + s.series_id, sid: s.series_id, name: s.name, logo: s.cover, cat: sc[s.category_id] || 'Diğer',
      rating: parseFloat(s.rating) || 0, added: +s.last_modified || 0, plot: s.plot, year: year(s.releaseDate || s.release_date),
      backdrop: arr(s.backdrop_path)[0] || '', genre: s.genre }; });
    S.cats.live = arr(r[0]).map(function (c) { return c.category_name; });
    S.cats.movie = arr(r[2]).map(function (c) { return c.category_name; });
    S.cats.series = arr(r[4]).map(function (c) { return c.category_name; });
  });
}

function loadM3U() {
  return http(S.cfg.m3u, false).then(function (txt) {
    if (txt.indexOf('#EXTINF') < 0) throw new Error('Bu link bir M3U listesi değil');
    var cur = null, out = { live: [], movie: [], series: [] }, cats = { live: {}, movie: {}, series: {} }, n = 0;
    txt.split(/\r?\n/).forEach(function (ln) {
      ln = ln.trim();
      if (ln.indexOf('#EXTINF') === 0) {
        var g = /group-title="([^"]*)"/.exec(ln), lg = /tvg-logo="([^"]*)"/.exec(ln), c = ln.lastIndexOf(',');
        var cd = /(?:catchup-days|tvg-rec|timeshift)="(\d+)"/i.exec(ln);
        cur = { name: c >= 0 ? ln.slice(c + 1).trim() : 'Kanal', logo: lg ? lg[1] : '', cat: g && g[1] ? g[1] : 'Diğer', arc: cd ? +cd[1] : 0 };
      } else if (cur && ln && ln[0] !== '#') {
        var k = /\/series\//i.test(ln) ? 'series' : (/\/movie\//i.test(ln) || /\.(mp4|mkv|avi)(\?|$)/i.test(ln)) ? 'movie' : 'live';
        cur.k = k; cur.url = ln; cur.id = k[0] + (n++) + '_' + ln.split('/').pop(); cur.added = n;
        if (k === 'series') cur.ep = true;
        if (k === 'live' && cur.arc) { var xm = /^(https?:\/\/[^\/]+)\/(?:live\/)?([^\/]+)\/([^\/]+)\/(\d+)(?:\.\w+)?(?:\?.*)?$/i.exec(ln); if (xm) cur.xc = { b: xm[1], u: xm[2], p: xm[3], id: xm[4] }; else cur.arc = 0; }
        else delete cur.arc;
        out[k].push(cur); cats[k][cur.cat] = 1; cur = null;
      }
    });
    S.items = out;
    ['live', 'movie', 'series'].forEach(function (k) { S.cats[k] = Object.keys(cats[k]); });
  });
}

function indexCats() {
  ['live', 'movie', 'series'].forEach(function (k) {
    var m = {}; S.items[k].forEach(function (x) { (m[x.cat] = m[x.cat] || []).push(x); }); S.byCat[k] = m;
    S.cats[k] = S.cats[k].filter(function (c) { return m[c] && m[c].length; });
  });
}
/* ---------- dijital platformlar ---------- */
var PLAT = [['FilmBox', /film ?box/], ['Netflix', /netflix|n3tflix|(^|[^a-z])nf([^a-z]|$)/], ['Amazon Prime', /amazon|prime|(^|[^a-z])amzn([^a-z]|$)/], ['Disney+', /disney|(^|[^a-z])dsnp([^a-z]|$)/], ['HBO Max', /hbo|(^|[^a-z])max (dizi|film|orijinal|original)/], ['Apple TV+', /apple/],
  ['Exxen', /exxen/], ['BluTV', /blu ?tv|blutv/], ['Gain', /(^|[^a-zçğıöşü])gain([^a-zçğıöşü]|$)/], ['Tabii', /tabii|trt ?tabi/], ['TOD', /(^|[^a-zçğıöşü])tod([^a-zçğıöşü]|$)/],
  ['Puhu TV', /puhu/], ['Paramount+', /paramount/], ['MUBI', /mubi/], ['Hulu', /hulu/], ['Tivibu', /tivibu/], ['TV+', /(^|[^a-z])tv ?\+|tvplus/], ['Prime Video', /prime ?video/], ['Crunchyroll', /crunchy/], ['Peacock', /peacock/], ['Showtime', /showtime/], ['Starz', /starz/], ['SkyShowtime', /skyshowtime/], ['YouTube Originals', /youtube ?(orig|premium)/], ['Star+', /star ?\+|starplus/], ['Kanal D Ekran / D Smart', /d ?smart|kanal ?d ?(ekran|dijital)/], ['TRT Arşiv', /trt ?arşiv|trt ?arsiv/]];
function buildPlatforms() {
  /* Platformlar dil filtresinden bağımsız kurulur: Netflix'in yabancı dildeki filmleri de kaybolmasın.
     Sayfada Türkçe (dublaj/altyazı/yerli) içerik hep önce gelir, orijinal dildekiler ayrı sırada durur. */
  var P = {}, F = S.full || { items: S.items };
  ['movie', 'series'].forEach(function (k) {
    var by = {};
    F.items[k].forEach(function (x) { if (isAdult(x) || catOv(x.cat) === 'h') return; (by[x.cat] = by[x.cat] || []).push(x); });
    Object.keys(by).forEach(function (c) {
      var lc = nz(c);
      for (var i = 0; i < PLAT.length; i++) if (PLAT[i][1].test(lc)) {
        var n = PLAT[i][0], p = P[n] = P[n] || { name: n, subs: [], movie: [], series: [], by: { movie: {}, series: {} } };
        p.subs.push({ k: k, cat: c }); p.by[k][c] = by[c]; p[k] = p[k].concat(by[c]); break;
      }
    });
  });
  Object.keys(P).forEach(function (n) { P[n].subs.sort(function (a, b) { return langRank(a.cat) - langRank(b.cat); }); });
  /* kategori adında platform yazmayan ama film/dizi adında [Netflix], (NF), "Disney+" gibi etiket olanlar */
  var TAGS = [['Netflix', /netflix|[\[(|]\s*nf\s*[\])|]/], ['Disney+', /disney ?\+|[\[(|]\s*dsnp\s*[\])|]/], ['Amazon Prime', /amazon|prime video|[\[(|]\s*amzn\s*[\])|]/], ['HBO Max', /hbo/], ['Apple TV+', /apple ?tv/], ['Exxen', /[\[(|]\s*exxen\s*[\])|]/], ['Tabii', /[\[(|]\s*tabii\s*[\])|]/], ['Gain', /[\[(|]\s*gain\s*[\])|]/], ['BluTV', /[\[(|]\s*blu ?tv\s*[\])|]/], ['TOD', /[\[(|]\s*tod\s*[\])|]/]];
  ['movie', 'series'].forEach(function (k) {
    F.items[k].forEach(function (x) {
      if (isAdult(x) || catOv(x.cat) === 'h') return;
      var cn = nz(x.cat); for (var i = 0; i < PLAT.length; i++) if (PLAT[i][1].test(cn)) return;
      var t = nz(x.name) + ' ' + nz(x.plot || '');
      for (var j = 0; j < TAGS.length; j++) if (TAGS[j][1].test(t)) { var n = TAGS[j][0], p = P[n] = P[n] || { name: n, subs: [], movie: [], series: [], by: { movie: {}, series: {} } }; p[k].push(x); return; }
    });
  });
  S.plats = Object.keys(P).map(function (n) { return P[n]; }).sort(function (a, b) { return (b.movie.length + b.series.length) - (a.movie.length + a.series.length); });
  S.box = buildBox();
}

/* ---------- FİLM BOX: dünyanın en popüler film ve dizileri, senin listende olanlar ----------
   Liste sabit bir vitrin (İngilizce ad | Türkçe ad); içerik IPTV listenden eşleştirilip oynatılır */
var BOX_M = ['Interstellar|Yıldızlararası','Inception|Başlangıç','Gladiator|Gladyatör','The Dark Knight|Kara Şövalye','The Shawshank Redemption|Esaretin Bedeli','The Godfather|Baba','Forrest Gump','Fight Club|Dövüş Kulübü','The Matrix|Matrix','Pulp Fiction|Ucuz Roman','The Lord of the Rings|Yüzüklerin Efendisi','Avatar','Titanic','Joker','Oppenheimer','Dune','Avengers: Endgame|Yenilmezler: Son Oyun','Avengers: Infinity War|Yenilmezler: Sonsuzluk Savaşı','Spider-Man: No Way Home|Örümcek-Adam: Eve Dönüş Yok','Top Gun: Maverick','Gladiator II|Gladyatör II','Deadpool & Wolverine|Deadpool ve Wolverine','Inside Out 2|Ters Yüz 2','The Lion King|Aslan Kral','Coco','Up|Yukarı Bak','Toy Story|Oyuncak Hikayesi','Frozen|Karlar Ülkesi','Shrek','The Prestige|Prestij','Se7en|Yedi','The Green Mile|Yeşil Yol','Saving Private Ryan|Er Ryan\'ı Kurtarmak','Schindler\'s List|Schindler\'in Listesi','Braveheart|Cesur Yürek','The Departed|Köstebek','Django Unchained|Zincirsiz','Inglourious Basterds|Soysuzlar Çetesi','The Wolf of Wall Street|Para Avcısı','Shutter Island|Zindan Adası','Parasite|Parazit','Whiplash','The Revenant|Diriliş','Mad Max: Fury Road|Mad Max: Öfkeli Yollar','John Wick','Barbie','Wonka','Kung Fu Panda 4','Despicable Me 4|Çılgın Hırsız 4','Mufasa','Moana 2','Venom','The Batman|Batman','Fast X|Hızlı ve Öfkeli 10','Mission: Impossible|Görevimiz Tehlike','Furiosa','Kingdom of the Planet of the Apes|Maymunlar Cehennemi','Godzilla x Kong','Wicked','Twisters','Alien: Romulus','Gravity|Yerçekimi','The Martian|Marslı','Blade Runner 2049','Arrival|Geliş','Tenet','Dunkirk','Memento|Akıl Defteri','Harry Potter','Pirates of the Caribbean|Karayip Korsanları','Jurassic World|Jurassic Dünya','Iron Man|Demir Adam','Black Panther|Kara Panter','Doctor Strange','Guardians of the Galaxy|Galaksinin Koruyucuları','Sonic the Hedgehog|Kirpi Sonic','Sonic the Hedgehog 2|Kirpi Sonic 2','Sonic the Hedgehog 3|Kirpi Sonic 3','Kardeş Takımı','Ayla','Babam ve Oğlum','Hababam Sınıfı','G.O.R.A.','Organize İşler','Eşkıya','Kış Uykusu','Recep İvedik','Müslüm'];
var BOX_S = ['Breaking Bad','Game of Thrones|Taht Oyunları','Stranger Things','The Last of Us','Squid Game|Squid Game','Wednesday','Money Heist|La Casa de Papel','Peaky Blinders','The Crown','Dark','House of the Dragon|Ejderha Hanedanı','The Boys','Better Call Saul','Chernobyl|Çernobil','The Witcher','Vikings','Prison Break','Lost','Friends','The Office','Sherlock','Narcos','Ozark','Succession','The Mandalorian','Loki','Arcane','Shogun','The Bear','Fallout','Severance','Yellowstone','Dexter','The Walking Dead','Bir Başkadır','Kulüp','Masumlar Apartmanı','Kızıl Goncalar','Kuruluş Osman','Diriliş Ertuğrul','Yalı Çapkını','Teşkilat','Ezel','Kurtlar Vadisi','Leyla ile Mecnun','Behzat Ç','Muhteşem Yüzyıl','Gibi','Sonic Prime','Knuckles','Sonic Boom','Sonic X','Sonic Underground'];

/* Netflix'in resmi haftalık Top 10 listeleri (netflix.com/tudum/top10) — günde bir kez çekilir, IPTV listenle eşleştirilir */
var NFTOP = { at: 0, lists: {} };
try { var _nt = JSON.parse(localStorage.getItem('nftop') || 'null'); if (_nt) NFTOP = _nt; } catch (e) {}
var NFTOP_SRC = [['trM', 'turkey'], ['trS', 'turkey/tv'], ['glM', ''], ['glS', 'tv'], ['glMx', 'films-non-english'], ['glSx', 'tv-non-english']];
function nfTitle(t) { return String(t).replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/:\s*(Season|Limited Series|Part|Volume|Book|Chapter)\b.*$/i, '').trim(); }
function nfTopLoad() {
  if (Date.now() - (NFTOP.at || 0) < 20 * 3600000) return;
  var got = {}, left = NFTOP_SRC.length;
  NFTOP_SRC.forEach(function (s) {
    fetch('https://www.netflix.com/tudum/top10/' + s[1]).then(function (r) { return r.text(); }).then(function (h) {
      var re = /top10-table-row-title"[\s\S]*?<button[^>]*>([^<]+)<\/button>/g, m, out = [];
      while ((m = re.exec(h)) && out.length < 10) { var t = nfTitle(m[1]); if (out.indexOf(t) < 0) out.push(t); }
      if (out.length) got[s[0]] = out;
    }, function () {}).then(function () {
      if (--left) return;
      if (Object.keys(got).length) {
        NFTOP = { at: Date.now(), lists: got }; try { localStorage.setItem('nftop', JSON.stringify(NFTOP)); } catch (e) {}
        buildPlatforms(); if (S.view === 'browse' && B.row < 0 && /^p:|^plat$|^home$/.test(B.tab)) setTab(B.tab);
      }
    });
  });
}
function nfTopRows(add, pl) {
  var L = NFTOP.lists || {}, F = S.full || { items: S.items }, ok = function (x) { return !isAdult(x) && catOv(x.cat) !== 'h'; };
  var mv = F.items.movie.filter(ok), sr = F.items.series.filter(ok);
  if (pl && !pl.box) { mv = pl.movie; sr = pl.series; }                  /* platformun içinde: yalnızca o platformun kendi yapımları */
  var mk = function (k, list) { return L[k] ? boxMatch(list, L[k]) : []; };
  add('Netflix Türkiye\'de bu hafta İlk 10 film', mk('trM', mv), 'top');
  add('Netflix Türkiye\'de bu hafta İlk 10 dizi', mk('trS', sr), 'top');
  if (pl && pl.box) {
    var uq = function (l) { return l.filter(function (x, i) { return l.indexOf(x) === i; }); };
    add('Dünyada bu hafta en çok izlenen filmler', uq(mk('glM', mv).concat(mk('glMx', mv))));
    add('Dünyada bu hafta en çok izlenen diziler', uq(mk('glS', sr).concat(mk('glSx', sr))));
  }
}
function boxKey(s) { return nz(String(s).replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/^[a-z]{2,3}\s*[|:\-]\s*/i, '')).replace(/[^a-z0-9çğıöşü ]/g, ' ').replace(/\s+/g, ' ').trim(); }
function boxMatch(list, titles) {
  var idx = {}, out = [];
  list.forEach(function (x) { var k = boxKey(x.name); (idx[k] = idx[k] || []).push(x); });
  var keys = Object.keys(idx);
  titles.forEach(function (t) {
    var best = null;
    t.split('|').forEach(function (n) {
      if (best) return; var k = boxKey(n); if (!k) return;
      var hits = idx[k] || []; if (!hits.length) keys.forEach(function (kk) { if (!best && kk.indexOf(k) === 0 && /^\s*((19|20)\d\d|4k|hd|fhd|uhd|1080p|720p|\s)*$/.test(kk.slice(k.length))) hits = hits.concat(idx[kk]); });
      if (hits.length) best = dubFirst(hits)[0];
    });
    if (best && out.indexOf(best) < 0) out.push(best);
  });
  return out;
}
var BOXN = 'Tüm Film ve Diziler';
function buildBox() {
  var F = S.full || { items: S.items }, ok = function (x) { return !isAdult(x) && catOv(x.cat) !== 'h'; };
  var L = NFTOP.lists || {}, dm = [].concat(L.trM || [], L.glM || [], L.glMx || []), ds = [].concat(L.trS || [], L.glS || [], L.glSx || []);
  var am = F.items.movie.filter(ok), as = F.items.series.filter(ok);
  var mv = boxMatch(am, dm.concat(BOX_M)), sr = boxMatch(as, ds.concat(BOX_S));
  if (am.length + as.length < 5) return null;
  /* Tüm Film ve Diziler (eski adı Film Box) = listendeki bütün film ve diziler, Netflix düzeninde; en üstte dünyanın en popülerleri */
  var by = { movie: {}, series: {} }, subs = [];
  [['movie', am], ['series', as]].forEach(function (kv) { kv[1].forEach(function (x) { var b = by[kv[0]]; if (!b[x.cat]) { b[x.cat] = []; subs.push({ k: kv[0], cat: x.cat }); } b[x.cat].push(x); }); });
  subs.sort(function (a, b) { return langRank(a.cat) - langRank(b.cat); });
  var tf = function (l) { return dubFirst(l); };
  return { name: BOXN, box: true, subs: subs, movie: tf(am), series: tf(as), curM: mv, curS: sr, by: by };
}
var SONIC_T = /sonic|knuckles|kirpi/i;
function sonicBox(I) {
  var L = NFTOP.lists || {}, dm = [].concat(L.trM || [], L.glM || [], L.glMx || [], BOX_M), ds = [].concat(L.trS || [], L.glS || [], L.glSx || [], BOX_S);
  var f = function (t) { return SONIC_T.test(t); };
  return boxMatch(I.movie, dm.filter(f)).concat(boxMatch(I.series, ds.filter(f)));
}
/* ---------- Canlı TV rehberi: ayraçları gizle, HD/FHD/SD kopyalarını tek kanala indir, türe göre sırala ---------- */
var LV_TH = [
  ['ulusal', 'Ulusal kanallar'], ['haber', 'Haber'], ['spor', 'Spor'], ['belgesel', 'Belgesel ve doğa'], ['cocuk', 'Çocuk'],
  ['film', 'Film ve dizi'], ['muzik', 'Müzik'], ['dini', 'Dini'], ['yerel', 'Yerel kanallar'], ['radyo', 'Radyo'], ['diger', 'Diğer kanallar']];
var LV_NAME = [
  ['dini', /diyanet|semerkand|lalegül|lalegul|hilal|mekke|medine|kur.?an|ilahi|rehber tv|vav tv|mesaj tv|dost tv|berat tv|kanal ?7 avrupa/],
  ['cocuk', /çocuk|cocuk|kids|(^| )kid|cartoon|disney|nick|minika|baby|boomerang|duck|jim ?jam|zarok|cbeebies|junior|çizgi|cizgi|tiny pop|pbs kids/],
  ['spor', /spor|sport|bein|exxen|eurosport|(^| )(nba|nfl|nhl|f1|ufc|wwe|tjk|uefa)( |$)|tay tv|at yarış|fb ?tv|gs ?tv|bjk ?tv|ts ?tv|golf|tennis|tenis|fight|dazn|sky sports|arena ?sport/],
  ['haber', /haber|news|cnn|(^| )ntv( |$)|bloomberg|ekotürk|ekoturk|halk ?tv|sözcü|sozcu|tele ?1|(^| )tv ?100( |$)|ülke ?tv|ulke ?tv|tgrt|lider ?haber|krt|tv ?net|bengütürk|benguturk|trt world|euronews|(^| )24( |$)|al jazeera|bbc world|france ?24|dw /],
  ['belgesel', /belgesel|documentar|discovery|nat ?geo|national geo|history|animal|viasat|da ?vinci|yaban|(^| )av ?tv|nature|bbc earth|explore|tarih|travel|seyahat|gezi|nat ?wild|smithsonian/],
  ['muzik', /müzik|muzik|music|(^| )kral|power ?(tv|türk|turk|pop|love|dance)|number ?one|dream ?türk|dream ?turk|(^| )mtv|vh1|tatlıses|tatlises|joy ?türk|tmb|(^| )hit |klip|türkü|turku|(^| )tv ?em( |$)/],
  ['film', /sinema|cinema|(^| )cine|movie|film|(^| )dizi|series|hbo|(^| )fx( |$)|tv\+|filmbox|amc|axn|universal|comedy|crime|(^| )e2( |$)|yeşilçam|yesilcam|sinemax|moviesmart|blu ?hd|show max|kanal d drama|dizimax|cinemax|star channel/],
  ['radyo', /radyo|radio/]];
var LV_CAT = [
  ['dini', /dini|islam|religio/], ['cocuk', /çocuk|cocuk|kids|çizgi/], ['spor', /spor|sport/], ['haber', /haber|news/],
  ['belgesel', /belgesel|documentar/], ['muzik', /müzik|muzik|music/], ['film', /sinema|cinema|film|movie|dizi|series/],
  ['radyo', /radyo|radio/], ['yerel', /yerel|local|bölge|bolge|regional|şehir|sehir/], ['ulusal', /ulusal|national|genel|general|ana kanal|main/]];
var LV_ORDER = ['trt 1', 'atv', 'kanal d', 'show tv', 'star tv', 'star', 'now', 'now tv', 'fox', 'fox tv', 'tv8', 'tv 8', 'kanal 7', 'beyaz tv', '360', 'teve2', 'teve 2', 'a2', 'trt 2', 'dmax', 'tlc', 'tv8 5', 'tv 8 5', 'tv8 bucuk', 'flash tv', 'ekol tv', 'trt türk', 'trt turk', 'trt avaz', 'trt kurdi', 'kanal 4', 'cine5', 'show max', 'tv 4', 'tv4', 'kanal b', 'tv5', 'tv 5', 'kanal 3'];
var LV_Q = /(^|[\s|\[\(\-_.])(f ?hd|u ?hd|hd\+?|sd|4k|8k|hevc|h\.?26[45]|1080[pi]?|720p?|2160p?|50 ?fps|60 ?fps|raw|backup|yedek|alt|vip|orj(inal)?|ᴴᴰ|ʰᵈ|ᶠᴴᴰ|ᵁᴴᴰ)(?=$|[\s|\]\)\-_.])/gi;
function lvSep(n) { var s = String(n || ''); return /[#=*~_▬━─—★✪◆●]{3,}|-{4,}/.test(s) || !/[a-z0-9çğıöşü]/i.test(s); }
function lvPre(n) { return String(n || '').replace(/^\s*[\[\(|]?\s*(tr|tur|türk|turk)\s*[\]\):|\-–•]+\s*/i, ''); }
function lvClean(n) { var s = lvPre(n).replace(LV_Q, ' ').replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s*[|\-–•:]+\s*$/, '').replace(/\s+/g, ' ').trim(); return s || String(n); }
function lvKey(n) { return lc(lvClean(n)).replace(/ı/g, 'i').replace(/[^a-z0-9çğöşü+]/g, ' ').replace(/\s+/g, ' ').trim(); }
function lvQ(n) { var s = lc(n); return /f ?hd|1080/.test(s) ? 0 : /(^|[^a-z])hd|720|ᴴᴰ/.test(s) ? 1 : /4k|u ?hd|2160/.test(s) ? 3 : /(^|[^a-z])sd([^a-z]|$)/.test(s) ? 4 : 2; }
function lvTheme(x, key) {
  var n = ' ' + key + ' ', c = nz(x.cat), i;
  for (i = 0; i < LV_NAME.length; i++) if (LV_NAME[i][1].test(n)) return LV_NAME[i][0];
  if (LV_ORDER.indexOf(key) > -1 || /^trt( |$)/.test(key)) return 'ulusal';
  for (i = 0; i < LV_CAT.length; i++) if (LV_CAT[i][1].test(c)) return LV_CAT[i][0];
  return 'diger';
}
var LG = { src: null };
function liveGuide() {
  var src = S.items.live; if (LG.src === src) return LG;
  var groups = {}, order = [];
  src.forEach(function (x) {
    if (lvSep(x.name)) return;
    var L = itemLang(x), k = lvKey(x.name); if (!k) return;
    var g = L + '|' + k;
    if (!groups[g]) { groups[g] = []; order.push(g); }
    groups[g].push(x);
  });
  var th = {}, langs = {}, all = [];
  order.forEach(function (g) {
    var v = groups[g].slice().sort(function (a, b) { return lvQ(a.name) - lvQ(b.name); }), b = v[0];
    var y = {}; for (var p in b) if (b.hasOwnProperty(p)) y[p] = b[p];
    y.name = lvClean(b.name); y.alts = v.slice(1).map(function (z) { return z.url; }); y.nv = v.length;
    var L = g.split('|')[0], k = g.slice(L.length + 1);
    /* kopyalardan birinde arşiv varsa geri sarma o kopyadan yapılır; yayın akışı için tüm kopyaların numaraları */
    if (!y.arc) for (var vi = 0; vi < v.length; vi++) if (v[vi].arc && v[vi].xc) { y.arc = v[vi].arc; y.xc = v[vi].xc; break; }
    y.eids = v.map(function (z) { return String(z.id || '').slice(1); }).filter(function (z) { return /^\d+$/.test(z); });
    if (L === 'tr' || L === 'xx') { var lgo = logoFor(k); if (lgo) { if (y.logo) LOGO_FB[lgo] = y.logo; y.logo = lgo; } }
    if (L === 'tr' || L === 'xx') { var t = lvTheme(b, k); y.th = t; (th[t] = th[t] || []).push(y); }
    else (langs[L] = langs[L] || []).push(y);
  });
  if (th.ulusal) th.ulusal.sort(function (a, b) {
    var ka = LV_ORDER.indexOf(lvKey(a.name)), kb = LV_ORDER.indexOf(lvKey(b.name));
    return (ka < 0 ? 999 : ka) - (kb < 0 ? 999 : kb);
  });
  LV_TH.forEach(function (t) { (th[t[0]] || []).forEach(function (y) { all.push(y); }); });
  Object.keys(langs).forEach(function (L) { langs[L].forEach(function (y) { all.push(y); }); });
  all.forEach(function (y, i) { y.no = i + 1; });
  LG = { src: src, th: th, langs: langs, all: all };
  return LG;
}
function lvCatTitle(c) { return String(c).replace(/^[\s|\[\(★#\-•]*(tr|tur|türk|turk)\s*[\]\):|\-–•]+\s*/i, '').replace(/[#=*~_▬━─—★]+/g, ' ').replace(/\s+/g, ' ').trim() || c; }
function liveRows(tab, add) {
  var g = liveGuide(), sub = tab.indexOf('|') > 0 ? tab.split('|')[1] : '';
  var pills = [['', 'Tümü']].concat(LV_TH.filter(function (t) { return g.th[t[0]] && g.th[t[0]].length; }).map(function (t) { return [t[0], t[1].replace(' kanallar', '').replace(' kanalları', '')]; }));
  Object.keys(g.langs).forEach(function (L) { pills.push(['l:' + L, langName(L)]); });
  pills.push(['cats', 'Sağlayıcı listesi']);
  var pl0 = pills.map(function (p) { return { k: 'pnav', id: 'lv' + p[0], name: p[1], tab: 'live' + (p[0] ? '|' + p[0] : ''), on: p[0] === sub, live: true }; });
  pl0.splice(1, 0, { k: 'pnav', id: 'lvguide', name: '▦ Program rehberi', tab: 'guide', live: true });
  S.lvSubList = null; S.lvSubName = '';
  add('Canlı TV  •  ' + g.all.length + ' kanal', pl0, 'pnav');
  var favs = S.fav.filter(function (x) { return x.k === 'live'; }), hist = S.hist.filter(function (h) { return h.k === 'live'; }).slice(0, 20);
  if (!sub) {
    add('Favori kanalların', favs);
    add('Son izlediklerin', hist.map(function (h) { var hl = itemLang(h), f = (hl === 'tr' || hl === 'xx') && logoFor(lvKey(h.name || '')); return f ? Object.assign({}, h, { logo: f }) : h; }));
    add('⏪ Geri sarılabilen kanallar', arcList(g.all));
    LV_TH.forEach(function (t) { add(t[1], g.th[t[0]]); });
    Object.keys(g.langs).forEach(function (L) { add(langName(L) + ' kanallar', g.langs[L]); });
  } else if (sub === 'cats') {
    var bc = S.byCat.live; S.cats.live.forEach(function (c) { if (bc[c] && bc[c].length) add(c, bc[c].filter(function (x) { return !lvSep(x.name); })); });
  } else {
    var list = sub.indexOf('l:') === 0 ? g.langs[sub.slice(2)] || [] : g.th[sub] || [];
    var name = sub.indexOf('l:') === 0 ? langName(sub.slice(2)) + ' kanallar' : (LV_TH.filter(function (t) { return t[0] === sub; })[0] || ['', ''])[1];
    S.lvSubList = list; S.lvSubName = name;
    add(name + '  •  hepsi (' + list.length + ')', list);
    var by = {}, ord = [];
    list.forEach(function (y) { var c = lvCatTitle(y.cat); if (!by[c]) { by[c] = []; ord.push(c); } by[c].push(y); });
    if (ord.length > 1) ord.forEach(function (c) { add(c, by[c]); });
  }
}
/* ---------- Uygulamalar: resmi uygulamaları Kuz TV'nin içinden aç (TV'de yüklüyse doğrudan, PC/telefonda sitesi) ---------- */
var APPS = [
  ['kore', 'Rakuten Viki', /viki/, 'https://www.viki.com', 'Kore, Çin, Japon dizileri', '#1a73e8'],
  ['kore', 'iQIYI', /iqiyi|iq\.com|爱奇艺/, 'https://www.iq.com', 'Asya filmleri ve dizileri', '#00c853'],
  ['kore', 'KOCOWA+', /kocowa/, 'https://www.kocowa.com', 'Güncel Kore dizileri', '#7c4dff'],
  ['kore', 'OnDemandKorea', /ondemandkorea|odk/, 'https://www.ondemandkorea.com', 'Kore dizileri ve TV', '#ff6d00'],
  ['free', 'Plex', /plex/, 'https://watch.plex.tv', 'Ücretsiz film, dizi, canlı TV', '#e5a00d'],
  ['free', 'Pluto TV', /pluto/, 'https://pluto.tv', 'Ücretsiz canlı kanallar', '#2c2cff'],
  ['free', 'Rakuten TV', /rakuten tv|rakuten$/, 'https://www.rakuten.tv', 'Ücretsiz ve kiralık filmler', '#bf0000'],
  ['free', 'Filmzie', /filmzie/, 'https://filmzie.com', 'Ücretsiz filmler', '#ff4081'],
  ['free', 'puhutv', /puhu/, 'https://puhutv.com', 'Ücretsiz yerli dizi ve filmler', '#ffb300'],
  ['free', 'tabii', /tabii/, 'https://www.tabii.com', 'TRT dizileri, ücretsiz', '#00bcd4'],
  ['free', 'YouTube', /^youtube$|youtube$/, 'https://www.youtube.com', 'Videolar', '#ff0000'],
  ['paid', 'Netflix', /netflix/, 'https://www.netflix.com', 'Abonelik', '#e50914'],
  ['paid', 'Prime Video', /prime video|amazon/, 'https://www.primevideo.com', 'Abonelik', '#00a8e1'],
  ['paid', 'Disney+', /disney/, 'https://www.disneyplus.com', 'Abonelik', '#113ccf'],
  ['paid', 'HBO Max', /hbo|^max$|blutv/, 'https://www.hbomax.com', 'Abonelik (eski BluTV)', '#5822b4'],
  ['paid', 'Exxen', /exxen/, 'https://www.exxen.com', 'Abonelik', '#ffcc00'],
  ['paid', 'Gain', /^gain|gain$/, 'https://www.gain.tv', 'Abonelik', '#ff3d00'],
  ['paid', 'TOD', /^tod|beinconnect|tod tv/, 'https://www.todtv.com.tr', 'Abonelik', '#6200ea'],
  ['paid', 'TV+', /tv\+|tvplus/, 'https://tvplus.com.tr', 'Abonelik', '#0091ea'],
  ['paid', 'Apple TV', /apple tv/, 'https://tv.apple.com', 'Abonelik', '#555555']];
var TVAPPS = null;
function tvApps(cb) {
  if (TVAPPS || !window.tizen || !tizen.application || !tizen.application.getAppsInfo) { cb(TVAPPS); return; }
  try { tizen.application.getAppsInfo(function (l) { TVAPPS = l.map(function (i) { return { id: i.id, name: lc(i.name || '') }; }); cb(TVAPPS); }, function () { TVAPPS = []; cb(TVAPPS); }); } catch (e) { TVAPPS = []; cb(TVAPPS); }
}
function appFind(x) { if (!TVAPPS) return null; for (var i = 0; i < TVAPPS.length; i++) if (x.rx.test(TVAPPS[i].name)) return TVAPPS[i]; return null; }
function appItems(g) { return APPS.filter(function (z) { return !g || z[0] === g; }).map(function (z) { return { k: 'app', id: 'app_' + z[1], name: z[1], rx: z[2], url: z[3], sub: z[4], col: z[5] }; }); }
function openApp(x) {
  if (window.tizen && tizen.application) {
    var f = appFind(x);
    if (f) { try { tizen.application.launch(f.id, null, function () { toast(x.name + ' açılamadı'); }); } catch (e) { toast(x.name + ' açılamadı'); } return; }
    toast(x.name + ' bu TV\'de yüklü değil. TV\'nin Uygulamalar mağazasında "' + x.name + '" arayıp yükle, sonra buradan açılır.'); return;
  }
  try { window.open(x.url, '_blank'); } catch (e) { toast(x.url); }
}
function appRows(add) {
  add('Kore ve Asya dizileri', appItems('kore'), 'app');
  add('Ücretsiz ve yasal', appItems('free'), 'app');
  add('Abonelikli platformlar', appItems('paid'), 'app');
}
tvApps(function () {});
function platItems() { return (S.box ? [S.box] : []).concat(S.plats || []).map(function (p) { return { k: 'plat', id: 'p_' + p.name, name: p.name, plat: p }; }); }
function findPlat(n) { if (S.box && n === S.box.name) return S.box; return (S.plats || []).filter(function (p) { return p.name === n; })[0]; }
function loadAll(silent) {
  if (!silent) loading(true);
  var p = S.cfg.type === 'xtream' ? loadXtream() : loadM3U();
  return p.then(function () { S.lastLoad = Date.now(); indexCats(); snapFull(); saveCache(); applyProfile(); loading(false); }, function (e) { loading(false); throw e; });
}
/* listeyi TV'de saklama (anında açılış) */
var DB = {
  open: function () {
    return new Promise(function (ok, fail) {
      try { var r = indexedDB.open('kuztv', 1); r.onupgradeneeded = function () { r.result.createObjectStore('c'); };
        r.onsuccess = function () { ok(r.result); }; r.onerror = function () { fail(r.error); }; } catch (e) { fail(e); }
    });
  },
  get: function (k) { return DB.open().then(function (db) { return new Promise(function (ok) { var q = db.transaction('c').objectStore('c').get(k); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ok(null); }; }); }).catch(function () { return null; }); },
  set: function (k, v) { return DB.open().then(function (db) { db.transaction('c', 'readwrite').objectStore('c').put(v, k); }).catch(function () {}); }
};
function saveCache() { if (S.cfg && S.full) DB.set(S.cfg.key, { t: Date.now(), items: S.full.items, cats: S.full.cats }); }

/* ---------- favori / geçmiş ---------- */
function isFav(x) { return S.fav.some(function (f) { return f.id === x.id; }); }
function toggleFav(x) {
  if (!x || x.more || x.k === 'plat') return;
  if (isFav(x)) { S.fav = S.fav.filter(function (f) { return f.id !== x.id; }); toast('Listem\'den çıkarıldı'); }
  else { S.fav.unshift(x); toast('Listem\'e eklendi'); }
  store('fav_' + pk(), S.fav);
}
function histOf(x) { return S.hist.filter(function (y) { return y.id === x.id; })[0]; }
function resumePos(x) { var h = histOf(x); return h && x.k !== 'live' && h.dur && h.pos > 30000 && h.pos < h.dur * 0.95 ? h.pos : 0; }
function saveHist(pos, dur) {
  var x = S.cur; if (!x) return;
  S.hist = S.hist.filter(function (y) { return y.id !== x.id; });
  S.hist.unshift({ k: x.k, ep: x.ep, sid: x.sid, sname: x.sname, season: x.season, epn: x.epn, etitle: x.etitle, id: x.id, name: x.name, logo: x.logo, url: x.url, cat: x.cat, src: S.curSrc || '', pos: pos || 0, dur: dur || 0 });
  S.hist = S.hist.slice(0, 60);
  store('hist_' + pk(), S.hist);
  if (x.sid) { var se = seenMap(), sr = findSeries(x.sid); se[x.sid] = sr ? sr.added || 0 : Date.now() / 1000; store('seen_' + pk(), se); }
}
/* yeni bölüm takibi */
function seenMap() { return S.seen || (S.seen = store('seen_' + pk()) || {}); }
function findSeries(sid) { var l = (S.full || S).items.series; for (var i = 0; i < l.length; i++) if (l[i].sid == sid) return l[i]; return null; }
function newEp(x) { if (x.k !== 'series' || !x.sid) return false; var s = seenMap()[x.sid]; return s !== undefined && (x.added || 0) > s; }
function newEpItems() { return S.items.series.filter(newEp); }

/* ---------- ekran yönetimi ---------- */
function show(v, push) {
  if (v !== 'browse') prevStop();
  if (push !== false && S.view !== v) S.stack.push({ v: S.view, f: S.focusEl });
  document.querySelectorAll('.view').forEach(function (e) { e.classList.add('hide'); });
  var el = $('#v-' + v); el.classList.remove('hide');
  if (v !== 'player') { el.classList.add('enter'); void el.offsetWidth; el.classList.remove('enter'); }
  S.view = v;
  /* telefon/tablet: film ve video ekranında yataya geç, diğer ekranlarda telefon nasıl tutuluyorsa öyle */
  if (window.Android && Android.orient) try { Android.orient(v === 'player' || v === 'yt' || v === 'game' ? 'land' : 'any'); } catch (e) {}
}
var exitArm = 0;
function back() {
  if (S.view === 'player') stopPlay();
  if (S.view === 'browse') {
    if (B.row >= 0) { B.row = -1; updBrowse(); return; }
    if (B.tab.indexOf('live|') === 0) { setTab('live'); return; }
    if (B.tab.indexOf('p:') === 0) { if (B.tab.indexOf('|') > 0) { setTab(B.tab.split('|')[0]); return; } setTab('plat'); return; }
    if (B.tab !== 'home') { setTab('home'); return; }
    openProfiles(); return;
  }
  if (S.view === 'pin') { openProfiles(); return; }
  if (S.view === 'pedit') { openProfiles(PE.cur && PE.cur.id); return; }
  if (S.view === 'profile' && PE.edit) { PE.edit = false; renderProfs(); setFocus($('#p-edit')); return; }
  if (S.view === 'yt') { $('#yt-fr').src = 'about:blank'; }
  if (S.view === 'profile') {
    if (Date.now() - exitArm < 2500) { exitApp(); return; }
    exitArm = Date.now(); toast('Çıkmak için Geri tuşuna tekrar bas'); return;
  }
  var p = S.stack.pop();
  if (!p) { openBrowse(); return; }
  show(p.v, false);
  if (S.catDirty && p.v === 'browse') { S.catDirty = false; LCACHE = {}; applyProfile(); setTab(B.tab); return; }
  if (p.v === 'browse') { refreshContRow(); updBrowse(); }
  else if (p.f && document.body.contains(p.f)) setFocus(p.f);
  else focusFirst();
}

/* ---------- Netflix tarzı ana ekran ---------- */
function yearOf(x) { if (x._y === undefined) { var y = x.year || year(x.name) || ''; x._y = +y || 0; } return x._y; }
function rateOf(x) { var r = +x.rating || 0; return r > 10 ? r / 10 : r; }
function topRated(list, n, min, max) {
  var l = list.filter(function (x) { var r = rateOf(x); return r >= min && r < (max || 11); });
  return l.length <= 400 ? l.sort(function (a, b) { return rateOf(b) - rateOf(a) || (b.added || 0) - (a.added || 0); }).slice(0, n || 60)
    : (function () { var t = newest(l.map(function (x) { return { added: rateOf(x) * 1e10 + (x.added || 0), x: x }; }), n || 60); return t.map(function (w) { return w.x; }); })();
}
function newest(list, n) {
  n = n || 40;
  if (list.length <= 300) return list.slice().sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, n);
  /* büyük listede tamamını sıralamak yerine en yeni n taneyi tek geçişte seç (TV'de 20.000+ içerikte 20 kat hızlı) */
  var top = [], min = -Infinity;
  for (var i = 0; i < list.length; i++) {
    var x = list[i], v = x.added || 0;
    if (top.length < n) { top.push(x); if (top.length === n) { top.sort(function (a, b) { return (b.added || 0) - (a.added || 0); }); min = top[n - 1].added || 0; } continue; }
    if (v <= min) continue;
    var j = n - 1; while (j > 0 && (top[j - 1].added || 0) < v) { top[j] = top[j - 1]; j--; } top[j] = x; min = top[n - 1].added || 0;
  }
  if (top.length < n) top.sort(function (a, b) { return (b.added || 0) - (a.added || 0); });
  return top;
}
function contItems() {
  return S.hist.filter(function (h) { return h.k !== 'live' && h.dur && h.pos > 30000 && h.pos < h.dur * 0.95; }).slice(0, 20)
    .map(function (h) { var o = {}; for (var k in h) o[k] = h[k]; o.cont = true; return o; });
}


/* ---------- SONIC TV ---------- */
var SONIC_RX = /sonic|knuckles|shadow the hedgehog|dr\.? ?eggman|kirpi sonic|satam/;
var SONIC_SHOWS = [['Sonic X', /sonic ?x([^a-z]|$)|sonic ?x$/], ['Sonic SatAM (1993)', /satam|sonic the hedgehog \(?1993|kirpi sonic \(?1993|sonic 1993/], ['Sonic Underground', /underground/],
  ['Sonic Boom', /sonic boom/], ['Sonic Prime', /sonic prime/], ['Sonic (Adventures of Sonic)', /adventures of sonic|sonic.{0,4}maceralar/]];
function dubFirst(l) { var r = { dub: 0, sub: 1, '': 2 }; return l.slice().sort(function (a, b) { return r[dubSub(a)] - r[dubSub(b)] || (b.added || 0) - (a.added || 0); }); }
function showPick(list, rx) { return list.filter(function (x) { return rx.test(nz(x.name) + ' ' + nz(x.cat)); }); }
function isSonic(x) { if (x._s === undefined) x._s = SONIC_RX.test(nz(x.cat) + ' ' + nz(x.name)); return x._s; }
var YT = [
  { k: 'yt', id: 'yt_sega', name: 'Sonic the Hedgehog — resmi kanal', sub: 'SEGA • fragmanlar, kısa filmler, animasyonlar', list: 'UUCOSYITWQHRSUxvlQ4_PSCg', cls: 'yt1' },
  { k: 'yt', id: 'yt_zapby', name: 'Zapby — Türkçe dublajlar', sub: 'Senin kanalın • Sonic ve diğer Türkçe dublajlar', list: 'UUqB5haXtpzfLGEs5yrZYFtA', cls: 'yt2' },
  { k: 'yt', id: 'yt_sega_s', name: 'Resmi kanal — en popüler', sub: 'SEGA • en çok izlenenler', list: 'PUCOSYITWQHRSUxvlQ4_PSCg', cls: 'yt3' }
];
/* YouTube'daki Sonic videoları tek tek (anahtarsız RSS): resmi SEGA kanalı + Zapby (Baki'nin kanalı) */
var YTF = { feeds: [['Sonic resmi kanal • en yeni videolar', 'UCCOSYITWQHRSUxvlQ4_PSCg', null], ['Zapby • Sonic Türkçe dublajlar', 'UCqB5haXtpzfLGEs5yrZYFtA', /sonic|knuckles|tails|shadow|eggman|amy/i]], data: {}, loading: false };
/* ---------- YASAL ARŞİV: kanalların kendi YouTube hesaplarında yayınladığı tam bölümler, filmler, belgeseller ----------
   Hepsi Kuz TV'nin içindeki oynatıcıda açılır; liste bitince sıradaki bölüm kendiliğinden başlar.
   Kimlikler 05.12.2026'da YouTube'dan doğrulandı. */
function ytP(id, name, sub, cls, cc) { return { k: 'yt', id: 'ytp_' + id, list: id, name: name, sub: sub, cls: cls || 'yt1', cc: !!cc }; }
function ytC(cid, name, sub, cls, cc) { return ytP('UU' + cid.slice(2), name, sub, cls, cc); }
var YTL = {
  docTr: [
    ytP('PL1NMKszIR_pSJr25ZSw9RO7I5WFiKEn_f', 'Anadolu İnsanı', 'TRT Belgesel • 33 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pRURFDRrIUrtbhJJyNtoXJb', 'Türkiye\'nin Dev Yapıları', 'TRT Belgesel • 14 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pSsrtMbj9pg0-n7j-zVdCd8', 'Türklerin Silahları', 'TRT Belgesel • 11 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pR0gKTgeniBk3LnoynPytak', 'Kronovizör', 'TRT Belgesel • 20 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pTptqE_buh4PgF09KbXqcO2', 'Antika Dedektifi', 'TRT Belgesel • 15 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pTVs005KAFX6iEZC4z4C3Gx', 'Yenilik Mevsimi', 'TRT Belgesel • 25 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pRhFt4aCX8fpA5OJd3FKn90', 'Benim Sakin Dünyam', 'TRT Belgesel • 13 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pR94VBZAZdS1-iTqAsOeY70', 'Tuna Boyu Günlükleri', 'TRT Belgesel • 8 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pT_L9tD9YUd-UMGlF-zC6r5', 'Zorlu İşler', 'TRT Belgesel • 8 bölüm', 'yd1'),
    ytP('PL1NMKszIR_pQKHAQ-2R8UY0-0Czax03fa', 'İyiliğin Çekim Gücü', 'TRT Belgesel • 9 bölüm', 'yd1'),
    ytP('PL0gMcF5aNgrOtklBQ7OINw6vNEFnn0TrE', 'Osmanlı\'nın Kayıp Besteleri', 'TRT 2 • 21 bölüm', 'yd2'),
    ytP('PL0gMcF5aNgrNGW2GhQ1JS2V8UFHUAVj8G', 'Anadolu\'da Giyimin Ayak İzleri', 'TRT 2 • 19 bölüm', 'yd2'),
    ytP('PL0gMcF5aNgrPu_fQhOJeYipy9nruJRBGD', 'Geometrik Desenler', 'TRT 2 • 12 bölüm', 'yd2'),
    ytP('PL0gMcF5aNgrP1JCOn9qbq9AQimup_yk-L', 'Sanatkâr Gönüller', 'TRT 2 • 13 bölüm', 'yd2'),
    ytP('PLX7eNJcnlKoJm6TExlelZrxuqp5sy_gzz', 'Asya\'nın Kandilleri', 'TRT Arşiv • 13 bölüm', 'yd2'),
    ytP('PLX7eNJcnlKoIL2kK__qeZZS9yk0QuQv0a', 'Topkapı Sarayı', 'TRT Arşiv • 9 bölüm', 'yd2'),
    ytP('PLJ2ys3zGv59_yfc1-95QO5-HOcW5LurcD', 'Bilim ve Teknoloji', 'DW Türkçe • 400+ video', 'yd3'),
    ytP('PLJ2ys3zGv59_XnLWzhjYIwEEgtIR0a-9c', 'Uzaydan Haberler', 'DW Türkçe • 260+ video', 'yd3'),
    ytP('PLJ2ys3zGv599Hy7nHDaJa7kpEsIWajKiY', 'DW ile Seyahat', 'DW Türkçe • 200+ video', 'yd3')],
  docShow: [
    ytP('PLAYAXertX5PCX4zPv9uErtw16_Gc-tsCq', 'Hurda Avcıları • 12. Sezon', 'DMAX • Türkçe', 'yd4'),
    ytP('PLAYAXertX5PBXS8AY43r8mJix15BCB9Rh', 'Ölümcül Av • 15. Sezon', 'DMAX • Türkçe', 'yd4'),
    ytP('PLAYAXertX5PCbqqXn1d5T4p-T0uLZG66E', 'Kırsalda Yaşamak Zor • 5. Sezon', 'DMAX • Türkçe', 'yd4'),
    ytP('PLAYAXertX5PD8mEaBpiq8Qlv3H-vYOdhy', 'İkinci El Kralları • 12. Sezon', 'DMAX • Türkçe', 'yd4'),
    ytP('PLAYAXertX5PAmW9o-rKLdDtbWrWRJIRS7', 'Altın Peşinde: Parker\'ın Yolu', 'DMAX • Türkçe', 'yd4'),
    ytP('PLAYAXertX5PCYbvxh890YQu5zaiz02IZO', 'Çiftlik Hayatı Zordur', 'DMAX • Türkçe', 'yd4'),
    ytP('PL1GBgZy2tFJUYSAVfQ-QgscW5ulQKrXrv', 'Olay Yeri Temizlikçileri', 'TLC • Türkçe', 'yd4'),
    ytP('PL1GBgZy2tFJWM6xQ3NiJVXfcEmaaiqcV5', 'Ağır Yaşamlar • 5. Sezon', 'TLC • Türkçe', 'yd4')],
  docNature: [
    ytP('PL50KW6aT4Ugy95HUKxpHITpNjx4pvnqQv', 'Africa (David Attenborough)', 'BBC Earth • 16 bölüm', 'yd5', 1),
    ytP('PL50KW6aT4Ugw-AZemIWTz4gic_8J8WnXv', '20 Years of Planet Earth', 'BBC Earth • 35 video', 'yd5', 1),
    ytP('PL50KW6aT4Ugw-HHF1xwGlzWyfscmdjB2M', 'Nature\'s Great Migrations', 'BBC Earth • 11 bölüm', 'yd5', 1),
    ytP('PL50KW6aT4Ugz6Q2qyzyYXV-txqbcng4C8', 'Wild Japan (4K)', 'BBC Earth • 8 bölüm', 'yd5', 1),
    ytP('PL50KW6aT4UgzlEDPWz0RwO7DG0_KYXjQS', 'Wild Mexico', 'BBC Earth • 10 bölüm', 'yd5', 1),
    ytP('PLeCPQtbuJaPu-ZAOfwOPgVuAedGuq7Ixr', 'Vahşi Afrika', 'Free Documentary Nature • 60 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPsXmcYhoJd3GV4ncwcf0H4e', 'Vahşi Avrupa', 'Free Documentary Nature • 80 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPvwHGZr_9Qr5PcafqZL2Q4x', 'Vahşi Asya', 'Free Documentary Nature • 30 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPupS4hUb0PmPtzLQ_oEZ9t1', 'Vahşi Kuzey ve Orta Amerika', 'Free Documentary Nature • 53 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPtZt-OYHirBA2N38vd_WmRc', 'Vahşi Güney Amerika', 'Free Documentary Nature • 29 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPuNY4T3UZgSONqDhW28hk3n', 'Uzak Kuzeyin Vahşi Doğası', 'Free Documentary Nature • 33 belgesel', 'yd5', 1),
    ytP('PLeCPQtbuJaPscRiZ7J5g_EhcvWWRIt9NL', 'Dünyanın Kuşları', 'Free Documentary Nature • 36 belgesel', 'yd5', 1),
    ytP('PLivjPDlt6ApSSjzqabbLVswjjxK-8vz7F', 'Penguenlerin Sırları', 'National Geographic • 17 video', 'yd5', 1),
    ytP('PLivjPDlt6ApQ0ZmwS8pIkvZfyRRyYO17C', 'Köpekbalıkları', 'National Geographic • 11 video', 'yd5', 1)],
  docWorld: [
    ytP('PLivjPDlt6ApQ-KbhlMBoVf-1zI3mglTvQ', 'Antik Uygarlıklar', 'National Geographic • 76 video', 'yd6', 1),
    ytP('PLivjPDlt6ApRWqEeqMTQGCqjJ2AeFdVoc', 'Kayıp Hazineler', 'National Geographic • 26 video', 'yd6', 1),
    ytP('PLovlAKbQVz6A6aeBgS_E6WONvnSIG6LAc', 'En Çok İzlenenler', 'DW Documentary • 65 belgesel', 'yd6', 1),
    ytP('PLovlAKbQVz6BaS4Skn9c7HQdVRXrAkWwI', 'Editörün Seçtikleri', 'DW Documentary • 161 belgesel', 'yd6', 1),
    ytP('PLovlAKbQVz6D2c8fc_GNgofSbJQsSfHVd', 'Çevre ve Doğa', 'DW Documentary • 237 belgesel', 'yd6', 1),
    ytP('PLovlAKbQVz6AF5hFvjI7ZbU2-MY0xHKX9', 'Kültür ve Sanat', 'DW Documentary • 80 belgesel', 'yd6', 1),
    ytP('PLovlAKbQVz6BE-32_-Q5ojt-Pgqap-Ye9', 'Seyahat', 'DW Documentary • 58 belgesel', 'yd6', 1),
    ytP('PLovlAKbQVz6DoWH3TuN06TWGA5VTbZ6nR', 'Trenle Yolculuk', 'DW Documentary • 15 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZOm3oWHNGXHaZjukMffkMzw', 'Dünyanın Son Kabileleri', 'Free Documentary • 14 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZNDWpR6-4rJ2NpX-ch6V4bJ', 'Anlatılmamış Dünya', 'Free Documentary • 19 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZM7G5AZpv3buz58gnysnGX4', 'Dünyanın Yaşam Alanları', 'Free Documentary • 21 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZOn6AFTB_RF-LkGK5uizgf5', 'Dünyanın En Tehlikeli Yerleri', 'Free Documentary • 49 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZOIaMKWCsu5N-5WOy4AilrE', 'Demiryolu Belgeselleri', 'Free Documentary • 18 belgesel', 'yd6', 1),
    ytP('PLLgqOez346ZOVHSV7zXDa527gYlEMsTNa', 'En Büyük 10 Gizem', 'Free Documentary • 10 belgesel', 'yd6', 1)],
  docCh: [
    ytC('UCdVBWUBCuREx1Q2Ikw9R8Mw', 'TRT Belgesel', 'Tüm belgeseller • Türkçe', 'yd1'),
    ytC('UCuEgo07zsZr_FTcNTETRS5Q', 'DMAX Türkiye', 'Tüm programlar • Türkçe', 'yd4'),
    ytC('UC2r8FIjCvkYbcbxVe5koa_g', 'TRT 2', 'Kültür ve sanat • Türkçe', 'yd2'),
    ytC('UCpi_jv70749NkAmkdugyiPQ', 'DW Türkçe', 'Haber belgeselleri • Türkçe', 'yd3'),
    ytC('UCFrL62p5_5ok61o4wtNUJiQ', 'Yaban TV', 'Doğa, av, balık • Türkçe', 'yd4'),
    ytC('UCFRlf6tcfcWl1R1yQvR1IrA', 'TLC Türkiye', 'Tek parça bölümler • Türkçe', 'yd4'),
    ytC('UCW39zufHfsuGgpLviKh297Q', 'DW Documentary', 'Dünya belgeselleri', 'yd6', 1),
    ytC('UCijcd0GR0fkxCAZwkiuWqtQ', 'Free Documentary', 'Tam belgeseller', 'yd6', 1),
    ytC('UCQtW2oz8ec8pHjjxawujNjg', 'Free Documentary Nature', 'Doğa belgeselleri', 'yd5', 1),
    ytC('UCwmZiChSryoWQCZMIQezgTg', 'BBC Earth', 'Doğa ve gezegen', 'yd5', 1),
    ytC('UCpVm7bg6pXKo1Pr6k5kxG9A', 'National Geographic', 'Keşif ve bilim', 'yd5', 1),
    ytC('UCWqPRUsJlZaDp-PVbqEch9g', 'Smithsonian Channel', 'Tarih ve bilim', 'yd6', 1),
    ytC('UCZxotEVVFDruLgXqan9ALAg', 'TRT Documentary', 'İngilizce belgeseller', 'yd6', 1),
    ytC('UCLA_DiR1FfKNvjuUpBHmylQ', 'NASA', 'Uzay', 'yd3', 1),
    ytC('UCsXVk37bltHxD1rDPwtNM8Q', 'Kurzgesagt', 'Bilim animasyonları', 'yd3', 1)],
  diziTr: [
    ytP('PL6nM1RK5nFKf4kG2EBRV4HBa3BltzXQhv', 'Yılan Hikayesi', 'Kanal D Arşiv • 90 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKcuhTv-Bnyr-M14H1RBm65C', 'Çılgın Bediş', 'Kanal D Arşiv • 64 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKerLKGWu3Ov-eqgfKPr7i_T', 'Haziran Gecesi', 'Kanal D Arşiv • 62 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKdR59QXKp_jFc4th0c_Bg1a', 'Bıçak Sırtı', 'Kanal D Arşiv • 30 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKdYKAxAurjJOjYFEUw_xK2d', 'Lise Defteri', 'Kanal D Arşiv • 26 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKeOGSgi6tGWiduioJVdapD6', 'Gülbeyaz', 'Kanal D Arşiv • 26 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKc-RumZkZMTf2BofpM7EJIs', 'Hayat Bilgisi', 'Kanal D Arşiv • 19 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKfkUkPb6f9jRMw5QhDjW3c_', 'Sessiz Fırtına', 'Kanal D Arşiv • 19 bölüm', 'yz1'),
    ytP('PL6nM1RK5nFKfDyJ4JkAS2NadFqDm0lxRp', 'Sultan', 'Kanal D Arşiv • 17 bölüm', 'yz1'),
    ytP('PLNv00hexs8Zc-BKCMXFOgkIBq-MhC4FaC', 'Yabancı Damat (4K)', 'Erler Film • 104 bölüm', 'yz2'),
    ytP('PLNv00hexs8ZdrvDLL1KzEcDChCuSX-bTy', 'Çiçek Taksi • 1. Sezon', 'Erler Film • 169 bölüm', 'yz2'),
    ytP('PLNv00hexs8Zc7wKLycekhAx97_xSJRRyg', 'Böyle mi Olacaktı', 'Erler Film • 167 bölüm', 'yz2'),
    ytP('PLNv00hexs8Zdf1GSiWd3RybswRcE9YABJ', 'Tatlı Kaçıklar', 'Erler Film • 165 bölüm', 'yz2'),
    ytP('PLNv00hexs8ZeZCcJ-ZOuzm0XoKJkLbzFu', 'Anne Babamla Evlensene', 'Erler Film • 19 bölüm', 'yz2'),
    ytP('PLSbwxLODHTfPPv-d5ruEoV7CskfKHl2Af', 'Cennetin Çocukları', 'TRT 1 • 90 video', 'yz3'),
    ytP('PLSbwxLODHTfNQYBVlHrtVsnW-R6ZFEH4Z', 'Kim Gitsin?', 'TRT 1 • 36 bölüm', 'yz3'),
    ytP('PLSbwxLODHTfNzeU-UnkI0EPOBx0n9gro_', 'Yurda Dönüş', 'TRT 1 • 21 bölüm', 'yz3'),
    ytP('PLSbwxLODHTfMlTagR1YQY__oVG5-Zmi1b', 'Gassal', 'TRT 1 • 15 bölüm', 'yz3'),
    ytP('PLRdIRAeNz0rpXoF9HUGx5qsy9U0e8kRxI', 'Yeni Bir Hayat', 'Show TV Arşiv • 8 bölüm', 'yz4'),
    ytP('PLRdIRAeNz0rrsYBdyABtlAxx_SlCbNb4Q', 'Deryalı Günler', 'Show TV Arşiv • 9 bölüm', 'yz4'),
    ytP('PLRdIRAeNz0rraCCQlvWvRqrreOMWT4FGV', 'Fatmagül Tatilde', 'Show TV Arşiv • 9 bölüm', 'yz4'),
    ytP('PLRdIRAeNz0rpZzAtMEfLE2HSlYlt0NbRC', 'Hayat Güzeldir', 'Show TV Arşiv • 9 bölüm', 'yz4')],
  filmTr: [
    ytP('PLNv00hexs8Zfqlzn9l6dRFGsk80h2dHrR', 'Restorasyonlu Türk Filmleri', 'Erler Film • 128 film', 'yz2'),
    ytP('PLNv00hexs8ZcxBK7CZ17rGdkH0hI_3cKM', 'Erler Film Başyapıtları', 'Erler Film • 10 film', 'yz2'),
    ytP('PLNv00hexs8Ze7RFFvUoLb6Z28MtiHpQ-g', 'Sinema Tutkunlarına 10 Film', 'Erler Film • 10 film', 'yz2'),
    ytP('PLNv00hexs8Zdl9DjKO8x6SThx4QHIZTjw', 'Yeşilçam Klasikleri', 'Erler Film • 22 film', 'yz2'),
    ytP('PLNv00hexs8Zd_x_nJicc7RMtYMELxDaIf', 'Zirvedekiler', 'Erler Film', 'yz2'),
    ytP('PLNv00hexs8ZeP_yix9IG99qp3XpYuQKnK', 'Affet Bizi Hocam', 'Erler Film', 'yz2'),
    ytP('PLNv00hexs8Zdb5wgx_xV4ZTPCbDXazZYB', 'Zehirli Çiçek', 'Erler Film', 'yz2'),
    ytP('PLNv00hexs8ZdNdnW_L1nyZaj9qjZX2PC7', 'Seni Yaşatacağım', 'Erler Film', 'yz2'),
    ytP('PLNv00hexs8ZcHc3N4gIP7weWNYBUdgB9z', 'Sevginin Gücü', 'Erler Film', 'yz2'),
    ytP('PLX7eNJcnlKoI8U-ss_ozeAhsHM6q1WSfj', 'Başrolde Sinema', 'TRT Arşiv', 'yz3'),
    ytC('UCBmPVKxO5cjcWA-WWHp60eg', 'Arzu Film', 'Hababam, Şaban, Tosun Paşa...', 'yz2')],
  tvArsiv: [
    ytP('PLX7eNJcnlKoJqE_4Rfh8xQCznwbY7FVzx', 'Erol Evgin Show', 'TRT Arşiv • 38 bölüm', 'yz3'),
    ytP('PLX7eNJcnlKoKSBYrXxW3GSUCmdLQTfuNp', 'Anılarla Müzik', 'TRT Arşiv • 56 video', 'yz3'),
    ytP('PLX7eNJcnlKoK0Zo9vMdAbYB8sR1PS2XxX', 'Barış Manço', 'TRT Arşiv • 15 video', 'yz3'),
    ytP('PLX7eNJcnlKoIoZrf03KZG7Eb7OY51wEFf', 'Cem Karaca', 'TRT Arşiv • 15 video', 'yz3'),
    ytP('PLRdIRAeNz0rqMHnGKT2lp_SxANHdajwwz', 'Acun Firarda', 'Show TV Arşiv • 207 bölüm', 'yz4'),
    ytC('UCQkPrgNhhdOJR3OzTdWd5lQ', 'TRT Arşiv', 'Bütün arşiv', 'yz3'),
    ytC('UCPpBBr7sbZs1BwHfmR9dEyQ', 'Kanal D Arşiv', 'Bütün arşiv', 'yz1'),
    ytC('UCiXk8yqJKZqgvyy3bhP8zPg', 'Show TV Arşiv', 'Bütün arşiv', 'yz4')],
  kids: [
    ytP('PLix9--rs3_qQ4CZZVNdhfRFnZpINlriMp', 'Weasy Ailesi', 'Minika GO • 75 bölüm', 'yk1'),
    ytP('PLix9--rs3_qTiCuHKhSEIuaI1-9qH3Q-4', 'Peter Pan\'ın Yeni Maceraları', 'Minika GO • 78 bölüm', 'yk1'),
    ytP('PLix9--rs3_qToLZP44el8HH4HfgnCr0aW', '3 Silahşorlar', 'Minika GO • 55 bölüm', 'yk1'),
    ytP('PLix9--rs3_qRtL0Gx-LH4xZXwtcsE4Lxs', 'İstanbul Muhafızları', 'Minika GO', 'yk1'),
    ytP('PLix9--rs3_qR92txzFOvnizJ-aRmCaki6', 'Kratt Kardeşler • 7. Sezon', 'Minika GO • 25 bölüm', 'yk1'),
    ytP('PLix9--rs3_qRgO1ntt-uxCRuhce4TKKoj', 'Efsane Spark', 'Minika GO • 75 bölüm', 'yk1'),
    ytP('PLix9--rs3_qS0jKETuf_5wFZNtIqFu972', 'Nado', 'Minika GO • 73 video', 'yk1'),
    ytP('PLix9--rs3_qRTDaxG2c46bo9Po-8I49NO', 'Petronix', 'Minika GO • 133 video', 'yk1'),
    ytP('PLix9--rs3_qSlsG2zBl0ow02m4FER1Xmt', 'Buddybot', 'Minika GO • 54 video', 'yk1'),
    ytP('PLXgkPFxysOwwDmt9Z6HmEWlWljA8YS3ml', 'Pepee • Yeni Bölümler', 'Pepee • 26 bölüm', 'yk2'),
    ytP('PLXgkPFxysOwy27EMgLiNwakR5FzTWzFrs', 'Pepee • 40 dakikalık', 'Pepee', 'yk2'),
    ytC('UCrFf5dtMe6M1XJHqbKJ4X6Q', 'TRT Çocuk', 'Çizgi filmler', 'yk2'),
    ytC('UC9X88P0O8YaX1nWwIFPoamw', 'Minika GO', 'Bütün çizgi filmler', 'yk1')],
  koreKBS: [
    ytP('PLMf7VY8La5RHjwGnNaG3hVTWY7_le4upO', "My Golden Life", "KBS World • Aile dramı • 52 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RGG1dG2bMihnfdIcSd61K3c', "Young Lady and Gentleman", "KBS World • Romantik • 52 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RG28hONqsoo_ZOMY0Jt62gN', "Five Enough", "KBS World • Aile • 54 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RGhAQ_LKbJIrX9CfpcrV946', "House of Bluebird", "KBS World • Aile • 50 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5REd1OGxmXWukT5CMEEeq3sA', "Wolgyesu Terzihanesi", "KBS World • Komedi • 54 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RH9WZlNQfwnilE-uSKlEshz', "You Are The Best", "KBS World • Aile • 50 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5REPnQwGOZ4xeBlT2FFe1mp6', "Hi! School - Love On", "KBS World • Fantastik romantik • 20 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RG0HyxfxDEuFge0GrEDP4Ew', "Master of Study", "KBS World • Okul • 16 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RH2n2eCFeAeN7dPO-DXVjNw', "It's Beautiful Now", "KBS World • Aile • 50 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RGhPkkT95J783BqKrD744N1', "My Only One", "KBS World • Aile • 106 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RH0KSHQ8e-_6mDYb3btnUUD', "You Are the Only One", "KBS World • Günlük dizi • 119 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RHW38qaPMzuQbAIqkfgDGHP', "Gold Mask", "KBS World • İntikam • 100 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RE4sDZ85vAC6ojOOr_Z0sB4', "Vengeance of the Bride", "KBS World • İntikam • 104 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5REl0_JC5hP1nvQJMv0odKtY', "Snow White's Revenge", "KBS World • İntikam • 102 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RG8vDcM8Oe8Fg1MTKZlT8gx', "The Promise", "KBS World • Melodram • 102 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RFZZqTVc0U-zLC7mG6TLBLu', "Angel's Revenge", "KBS World • İntikam • 102 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RHJpCFxwCfulo2jzSfrwK0U', "Love & Secret", "KBS World • Romantik • 102 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RGPk4OKXTjxENGkIVVsBPS0', "Love on a Rooftop", "KBS World • Romantik • 100 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RF0L9bFZSzGZNPmdL3HVLft', "Love Returns", "KBS World • Günlük dizi • 120 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RFAahuj8iTbXh97vcg1Vn4b', "Love To The End", "KBS World • Günlük dizi • 104 bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RFa6100Ic3vrTdypcNDSHYF', "You Are My Destiny", "KBS World • Günlük dizi • 160+ bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5RErWfM4PkGjcrqM4LQF1_7r', "The Unusual Family", "KBS World • Günlük dizi • 140+ bölüm", 'yd1', 1),
    ytP('PLMf7VY8La5REZ2JZ2f_NG2OPvc3xqPysk', "Bravo, My Life", "KBS World • Günlük dizi • 120 bölüm", 'yd1', 1)],
  koreSBS: [
    ytP('PLShqORWiDquMrpzOR9slcalYkl7hUWigN', "The Heirs", "SBS World • Romantik • Lee Min Ho", 'yd3', 1),
    ytP('PLShqORWiDquPWf5FrgltV_ARtpWiyyj0z', "Pinocchio", "SBS World • Romantik • Lee Jong Suk", 'yd3', 1),
    ytP('PLShqORWiDquMnmBYEyI8rpf_k4AvlQNzA', "Master's Sun", "SBS World • Romantik komedi", 'yd3', 1),
    ytP('PLShqORWiDquODSkt2VLc_5jWmMZPdc-7I', "The Doctors", "SBS World • Tıp • Park Shin Hye", 'yd3', 1),
    ytP('PLShqORWiDquON_QANQT74OAwfM7VS5KJB', "The Fiery Priest", "SBS World • Aksiyon komedi", 'yd3', 1),
    ytP('PLShqORWiDquOapj-Tt7vM4xnKT0HvB5Wx', "Still 17", "SBS World • Romantik komedi", 'yd3', 1),
    ytP('PLShqORWiDquNHfF5pC2ScPuwgruBwuGPL', "Love in Trouble", "SBS World • Romantik • Ji Chang Wook", 'yd3', 1),
    ytP('PLShqORWiDquMFXn31XFzB-cK4QblwIKzT', "Sign", "SBS World • Gerilim", 'yd3', 1),
    ytP('PLShqORWiDquPEIo6uFRGndMr2IGeM4Nqq', "The Mask", "SBS World • Gerilim romantik", 'yd3', 1),
    ytP('PLShqORWiDquNlYpNdjhjEZ0U22LU7V8Ej', "Haechi", "SBS World • Tarihi", 'yd3', 1),
    ytP('PLShqORWiDquPNee_gQEkKhGti1m09BhSf', "Giant", "SBS World • Dram • 60 bölüm", 'yd3', 1),
    ytP('PLShqORWiDquO0s_8DeTvuX2rqQBBmJDf5', "The Gang Doctor", "SBS World • Tıp gerilim", 'yd3', 1),
    ytP('PLShqORWiDquMWcEC7bRWAkLDoABgDqDtc', "The Mystery Housemaid", "SBS World • Gizem", 'yd3', 1),
    ytP('PLShqORWiDquNFcCD1aDgOR4sfxViMAF16', "Temptation", "SBS World • Melodram", 'yd3', 1),
    ytP('PLShqORWiDquNJgrTAI-P1QRgpO_mHt84q', "The Privileged", "SBS World • Romantik", 'yd3', 1),
    ytP('PLShqORWiDquNYaeH70vH1XJYe-oxFdbnN', "Judge vs. Judge", "SBS World • Hukuk", 'yd3', 1),
    ytP('PLShqORWiDquMEtjzJubx3BX-UMkABNd5i', "Big Thing", "SBS World • Siyasi dram", 'yd3', 1),
    ytP('PLShqORWiDquMBI-gPbHJj55n6eHx6Ac4Z', "Fashion King", "SBS World • Dram", 'yd3', 1),
    ytP('PLShqORWiDquM2FD6AhSR3N3WGBjiEXkzd', "Modern Farmer", "SBS World • Komedi", 'yd3', 1)],
  koreSP: [
    ytP('PLMf7VY8La5REIgqJKfcqEo0JdociF0DnP', "2016 Drama Special", "KBS • Tek bölümlük filmler", 'yd2', 1),
    ytP('PLMf7VY8La5RH7uAYTdQZhmk_LK7vrGYLq', "2015 Drama Special", "KBS • Tek bölümlük filmler", 'yd2', 1),
    ytP('PLMf7VY8La5REref0bd0uNyREnc2K6SIDn', "2014 Drama Special", "KBS • Tek bölümlük filmler", 'yd2', 1),
    ytP('PLMf7VY8La5RFLquz2GPIJh9Ju_L8IFveA', "2013 Drama Special", "KBS • Tek bölümlük filmler", 'yd2', 1),
    ytP('PLMf7VY8La5RFfmS6v0e_pXm6Wsbcnwnht', "2012 Drama Special", "KBS • Tek bölümlük filmler", 'yd2', 1),
    ytP('PLtIE58PMEFP7SPsF_tOcr3eZmKqbhuPm4', "2018 Drama Special", "KBS • KBS • Korece", 'yd2', 1),
    ytP('PLtIE58PMEFP7QQPd-ZI--9KkBtpgnCLnv', "Iris", "KBS • Casusluk • Lee Byung Hun • Korece", 'yd2', 1)],
  sonicSeries: [
    ytP('PLj2Ugc-vxcWEQlpeFnutiOvQ7B1KNuzLU', 'Sonic X • 1. Sezon', 'TMS resmi kanalı • 26 bölüm • İngilizce', 'yt1', 1),
    ytP('PLj2Ugc-vxcWGJbICmPjp8DADICabaURqC', 'Sonic X • 2. Sezon', 'TMS resmi kanalı • 26 bölüm • İngilizce', 'yt1', 1),
    ytP('PLj2Ugc-vxcWGeCxC1zubwBBaUMLYSUJ7j', 'Sonic X • 3. Sezon', 'TMS resmi kanalı • 26 bölüm • İngilizce', 'yt1', 1),
    ytP('PLVEu0L3dDcx7EOZy8Mk8Ll85c0LmUgjXW', 'Sonic Underground', 'WildBrain resmi kanalı • 40 bölüm', 'yt3', 1),
    ytP('PLVEu0L3dDcx5NBxEWKl6siUNZoOkL_waX', 'Sonic SatAM (1993)', 'WildBrain resmi kanalı • 26 bölüm', 'yt3', 1),
    ytP('PLVEu0L3dDcx7SFkPMiTucdDhquMb7x2HI', 'Adventures of Sonic', 'WildBrain resmi kanalı • 65 bölüm', 'yt2', 1)],
  sonicAnim: [
    ytP('PL6YtbPaCgKrT1o0_QT1uGR5PruDIDLmew', 'Sonic Mania Adventures', 'Resmi animasyon dizisi • 7 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrQeMuFa6qNW-_pCC2hbMYUe', 'Shadow: Dark Beginnings', 'Resmi animasyon • 3 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrRHf9t9ydPXAszOxk6gvAEO', 'Chao Tales', 'Resmi kısa animasyonlar • 10 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrSGfLmC5euWP9L8N-1DKqEI', 'TailsTube', 'Tails\'in kanalı • 17 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrTi2hwfx5P77SWocIuS3Jif', 'Fearless: Year of Shadow', 'Resmi animasyon • 5 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrSo4J1QfWB_frlbh3sSQq-f', 'Sonic Kısa Filmleri', 'Resmi • 7 bölüm', 'yt1'),
    ytP('PL6YtbPaCgKrTYxbvOioRKSPK2a8CuvMIj', 'Sonic 25. Yıl', 'Resmi • 10 video', 'yt1'),
    ytC('UCx3YHcqw-lpu0XOb5FvumZA', 'Sonic Filmleri', 'Resmi film kanalı • fragmanlar, sahneler', 'yt3')],
  sonicGame: [
    ytP('PL6YtbPaCgKrR6b9jsa6Xi44faezo65Ggi', 'Sonic Frontiers', 'Oyun videoları • 34', 'yt3'),
    ytP('PL6YtbPaCgKrTWfYhVack10-DvlFVCOW28', 'Sonic Racing: CrossWorlds', 'Oyun videoları • 58', 'yt3'),
    ytP('PL6YtbPaCgKrR5Anp5jgFT_7Oh5sWcBF_0', 'Sonic Superstars', 'Oyun videoları • 20', 'yt3'),
    ytP('PL6YtbPaCgKrRhkY60u7dzo-PxplYCkmRe', 'Sonic Dream Team', 'Oyun videoları • 6', 'yt3'),
    ytP('PL6YtbPaCgKrQ67emUzIsjN15Yu3hvxY3W', 'Sonic Colors', 'Oyun videoları • 11', 'yt3'),
    ytP('PL6YtbPaCgKrR_i0PU7X_HwtgrGMqKJz19', 'Sonic Unleashed', 'Oyun videoları • 14', 'yt3'),
    ytP('PL6YtbPaCgKrSPGQcud92UaT2daUfYq1L_', 'Sonic Mania Müzikleri', 'Müzik • 11', 'yt2'),
    ytP('PL6YtbPaCgKrRA9IfuTplktVhG8TfEWrv2', 'Sonic Hayran Müzikleri', 'Müzik • 26', 'yt2')]
};
/* bölüm/film listelerinin "en yeni" videoları (anahtarsız RSS) — tek tek kart olarak */
var YFEED = {};
function ytFeed(cid, rx, label, cb) {
  var key = cid + (rx ? '~' + rx.source : '');
  if (YFEED[key] && YFEED[key].list) return YFEED[key].list;
  var cache = null; try { cache = JSON.parse(localStorage.getItem('ytf2_' + key) || 'null'); } catch (e) {}
  if (!YFEED[key]) {
    YFEED[key] = { list: null };
    fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + cid).then(function (r) { return r.text(); }).then(function (txt) {
      var doc = new DOMParser().parseFromString(txt, 'text/xml'), es = doc.getElementsByTagName('entry'), out = [];
      for (var i = 0; i < es.length; i++) {
        var e = es[i], vid = (e.getElementsByTagName('yt:videoId')[0] || e.getElementsByTagNameNS('*', 'videoId')[0] || {}).textContent, t = (e.getElementsByTagName('title')[0] || {}).textContent || '';
        if (!vid || (rx && !rx.test(t)) || /#shorts|\bshorts\b/i.test(t)) continue;
        out.push({ k: 'yt', id: 'ytv_' + vid, vid: vid, name: t, logo: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg', sub: label });
      }
      YFEED[key].list = out; try { localStorage.setItem('ytf2_' + key, JSON.stringify(out)); } catch (er) {}
      if (cb && out.length) cb();
    }, function () {});
  }
  return cache || [];
}
function ytRefresh(tab) { return function () { if (S.view === 'browse' && B.tab === tab && B.row < 0) setTab(tab); }; }
function docYtRows(add) {
  var r = ytRefresh(B.tab);
  add('TRT Belgesel • bu hafta yayınlananlar', ytFeed('UCdVBWUBCuREx1Q2Ikw9R8Mw', null, 'TRT Belgesel', r), 'wide');
  add('Türkçe belgesel dizileri (tam bölümler)', YTL.docTr, 'yt');
  add('DMAX ve TLC programları (Türkçe, tam bölüm)', YTL.docShow, 'yt');
  add('Doğa ve vahşi yaşam', YTL.docNature, 'yt');
  add('BBC Earth • en yeniler', ytFeed('UCwmZiChSryoWQCZMIQezgTg', null, 'BBC Earth', r), 'wide');
  add('Tarih, uygarlık ve dünya', YTL.docWorld, 'yt');
  add('DW Documentary • en yeni belgeseller', ytFeed('UCW39zufHfsuGgpLviKh297Q', null, 'DW Documentary', r), 'wide');
  add('Belgesel kanalları (bütün arşiv)', YTL.docCh, 'yt');
}

function ytFeedsLoad(done) {
  if (YTF.loading) return; YTF.loading = true; var left = YTF.feeds.length;
  YTF.feeds.forEach(function (f) {
    fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + f[1]).then(function (r) { return r.text(); }).then(function (txt) {
      var doc = new DOMParser().parseFromString(txt, 'text/xml'), es = doc.getElementsByTagName('entry'), out = [];
      for (var i = 0; i < es.length; i++) {
        var e = es[i], vid = (e.getElementsByTagName('yt:videoId')[0] || e.getElementsByTagNameNS('*', 'videoId')[0] || {}).textContent, t = (e.getElementsByTagName('title')[0] || {}).textContent || '';
        if (!vid || (f[2] && !f[2].test(t))) continue;
        out.push({ k: 'yt', id: 'ytv_' + vid, vid: vid, name: t, logo: 'https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg', sub: f[0] });
      }
      YTF.data[f[1]] = out; try { localStorage.setItem('ytf_' + f[1], JSON.stringify(out)); } catch (er) {}
    }, function () {}).then(function () { if (--left === 0) { YTF.loading = false; YTF.done = true; if (done) done(); } });
  });
}
function ytFeedRows(add) {
  YTF.feeds.forEach(function (f) {
    var L = YTF.data[f[1]]; if (!L) { try { L = JSON.parse(localStorage.getItem('ytf_' + f[1]) || 'null'); } catch (e) {} }
    if (L && L.length) add('YouTube • ' + f[0], L, 'wide');
  });
  if (!YTF.done) ytFeedsLoad(function () { if (S.prof === 'sonic' && S.view === 'browse' && B.row < 0) setTab(B.tab); });
}
function ytUrl(x) {
  var q = '&autoplay=1&rel=0&hl=tr&modestbranding=1&playsinline=1' + (x.cc ? '&cc_load_policy=1&cc_lang_pref=tr' : '');
  if (x.vid) return 'https://www.youtube.com/embed/' + x.vid + '?' + q.slice(1); return 'https://www.youtube.com/embed/videoseries?list=' + x.list + q; }
var YTV = {"PLMf7VY8La5REIgqJKfcqEo0JdociF0DnP":"6oyNDa87arQ","PLMf7VY8La5RE4sDZ85vAC6ojOOr_Z0sB4":"ibckGoB7sVw","PLMf7VY8La5REPnQwGOZ4xeBlT2FFe1mp6":"S-nFHwvSOBg","PLMf7VY8La5REd1OGxmXWukT5CMEEeq3sA":"0nDZMwWIECM","PLMf7VY8La5REZ2JZ2f_NG2OPvc3xqPysk":"tm1tPyEU3xg","PLMf7VY8La5RErWfM4PkGjcrqM4LQF1_7r":"P_FD3TpPJQ8","PLMf7VY8La5REref0bd0uNyREnc2K6SIDn":"PeqBD42nutQ","PLMf7VY8La5RF0L9bFZSzGZNPmdL3HVLft":"UPnHgtNleus","PLMf7VY8La5RFAahuj8iTbXh97vcg1Vn4b":"vxhlppZYYLU","PLMf7VY8La5REl0_JC5hP1nvQJMv0odKtY":"HaDK6p7KfYw","PLMf7VY8La5RFLquz2GPIJh9Ju_L8IFveA":"lli3-LcEfMU","PLMf7VY8La5RFa6100Ic3vrTdypcNDSHYF":"BsNqE1ME8gM","PLMf7VY8La5RG0HyxfxDEuFge0GrEDP4Ew":"p-61DnQNt3Q","PLMf7VY8La5RFZZqTVc0U-zLC7mG6TLBLu":"FUk_4YXGQMY","PLMf7VY8La5RG28hONqsoo_ZOMY0Jt62gN":"U46rOp92_ho","PLMf7VY8La5RFfmS6v0e_pXm6Wsbcnwnht":"ZIzlGUJt-xk","PLMf7VY8La5RG8vDcM8Oe8Fg1MTKZlT8gx":"13wrAzifm2o","PLMf7VY8La5RGG1dG2bMihnfdIcSd61K3c":"XU7-s6X5D00","PLMf7VY8La5RGPk4OKXTjxENGkIVVsBPS0":"UuELLvh8jIg","PLMf7VY8La5RGhAQ_LKbJIrX9CfpcrV946":"Tz3nF4miMGM","PLMf7VY8La5RGhPkkT95J783BqKrD744N1":"ZYhyT0jGo9g","PLMf7VY8La5RH7uAYTdQZhmk_LK7vrGYLq":"n22E0wEROOk","PLMf7VY8La5RH9WZlNQfwnilE-uSKlEshz":"CPzdIHf-EQM","PLMf7VY8La5RH2n2eCFeAeN7dPO-DXVjNw":"XHlBtMzjk4E","PLMf7VY8La5RHJpCFxwCfulo2jzSfrwK0U":"bv0K1geMyDI","PLMf7VY8La5RHW38qaPMzuQbAIqkfgDGHP":"BN2uRw_yhvo","PLMf7VY8La5RH0KSHQ8e-_6mDYb3btnUUD":"CHar2yTQ91g","PLMf7VY8La5RHjwGnNaG3hVTWY7_le4upO":"AespNs0-l1g","PLShqORWiDquM2FD6AhSR3N3WGBjiEXkzd":"zoVntMds014","PLShqORWiDquMBI-gPbHJj55n6eHx6Ac4Z":"VZ-Qju04tIc","PLShqORWiDquMFXn31XFzB-cK4QblwIKzT":"zqZsL3E4tRA","PLShqORWiDquMWcEC7bRWAkLDoABgDqDtc":"hwo9BLh46qU","PLShqORWiDquMEtjzJubx3BX-UMkABNd5i":"3yoBCOHmmQo","PLShqORWiDquMnmBYEyI8rpf_k4AvlQNzA":"Utg40JAKZIE","PLShqORWiDquNFcCD1aDgOR4sfxViMAF16":"H8m9n3snP5Q","PLShqORWiDquMrpzOR9slcalYkl7hUWigN":"i0eOLp4YAhQ","PLShqORWiDquNHfF5pC2ScPuwgruBwuGPL":"6uUvMQqwzd4","PLShqORWiDquNJgrTAI-P1QRgpO_mHt84q":"detyjZegnQU","PLShqORWiDquNYaeH70vH1XJYe-oxFdbnN":"LUfOE0YiBK0","PLShqORWiDquNlYpNdjhjEZ0U22LU7V8Ej":"UbSMM-oYqBg","PLShqORWiDquON_QANQT74OAwfM7VS5KJB":"KatcyB2sfDg","PLShqORWiDquODSkt2VLc_5jWmMZPdc-7I":"gUAR4J7r42Q","PLShqORWiDquPEIo6uFRGndMr2IGeM4Nqq":"o2TCgK2Z9Rg","PLShqORWiDquOapj-Tt7vM4xnKT0HvB5Wx":"2HAH9GlKOP0","PLShqORWiDquPNee_gQEkKhGti1m09BhSf":"MI1IuR9tPCQ","PLShqORWiDquPWf5FrgltV_ARtpWiyyj0z":"tnITB8Qh04E","PLtIE58PMEFP7SPsF_tOcr3eZmKqbhuPm4":"Jnqh-KC3EyY","PLtIE58PMEFP7QQPd-ZI--9KkBtpgnCLnv":"wbQKLVi3OOs","PLShqORWiDquO0s_8DeTvuX2rqQBBmJDf5":"cgUQLgvG9R0","PL0gMcF5aNgrPu_fQhOJeYipy9nruJRBGD":"GYGBJmjV0LY","PL1GBgZy2tFJWM6xQ3NiJVXfcEmaaiqcV5":"VucnoY_Xvfw","PL0gMcF5aNgrOtklBQ7OINw6vNEFnn0TrE":"SRn3wPIIBWU","PL1GBgZy2tFJUYSAVfQ-QgscW5ulQKrXrv":"ZoFaGuJvs10","PL0gMcF5aNgrNGW2GhQ1JS2V8UFHUAVj8G":"8RmHtSGA9us","PL0gMcF5aNgrP1JCOn9qbq9AQimup_yk-L":"Syb3Up14E3E","PL1NMKszIR_pQKHAQ-2R8UY0-0Czax03fa":"Tk9gF_xIMhM","PL1NMKszIR_pR0gKTgeniBk3LnoynPytak":"oYlAZTlokbY","PL1NMKszIR_pR94VBZAZdS1-iTqAsOeY70":"qWxtET5it6A","PL1NMKszIR_pRhFt4aCX8fpA5OJd3FKn90":"tXlpexPToFI","PL1NMKszIR_pSJr25ZSw9RO7I5WFiKEn_f":"PWxJgYa1r2Q","PL1NMKszIR_pRURFDRrIUrtbhJJyNtoXJb":"-1Ud3JO8RLI","PL1NMKszIR_pSsrtMbj9pg0-n7j-zVdCd8":"Ejg7SUpYXMM","PL1NMKszIR_pT_L9tD9YUd-UMGlF-zC6r5":"3v6EVgI3qDg","PL1NMKszIR_pTVs005KAFX6iEZC4z4C3Gx":"dU0e4E5DMtc","PL50KW6aT4Ugw-HHF1xwGlzWyfscmdjB2M":"abERPwdZiL8","PL50KW6aT4UgzlEDPWz0RwO7DG0_KYXjQS":"9BrLTQehC4c","PL50KW6aT4Ugz6Q2qyzyYXV-txqbcng4C8":"O7pu_ez3nsM","PL50KW6aT4Ugw-AZemIWTz4gic_8J8WnXv":"fQHxqWDNcgw","PL6YtbPaCgKrQ67emUzIsjN15Yu3hvxY3W":"SBx4zxW9DKU","PL6YtbPaCgKrQeMuFa6qNW-_pCC2hbMYUe":"1s188WNEiqw","PL6YtbPaCgKrR5Anp5jgFT_7Oh5sWcBF_0":"wyZ_j9bTL3I","PL50KW6aT4Ugy95HUKxpHITpNjx4pvnqQv":"3-QqmQ_MIe4","PL6YtbPaCgKrR6b9jsa6Xi44faezo65Ggi":"_vR11Z-lCsc","PL6YtbPaCgKrRhkY60u7dzo-PxplYCkmRe":"ALZwClc_no0","PL6YtbPaCgKrR_i0PU7X_HwtgrGMqKJz19":"5uYXW5OfUE8","PL6YtbPaCgKrRHf9t9ydPXAszOxk6gvAEO":"cTOC_MmJ5zc","PL6YtbPaCgKrSo4J1QfWB_frlbh3sSQq-f":"MAd78EuaHgE","PL6YtbPaCgKrSGfLmC5euWP9L8N-1DKqEI":"9MGcYQ2ySIs","PL6YtbPaCgKrT1o0_QT1uGR5PruDIDLmew":"rDYbwdEn7rs","PL6YtbPaCgKrSPGQcud92UaT2daUfYq1L_":"NIWyZmFSep0","PL6YtbPaCgKrTYxbvOioRKSPK2a8CuvMIj":"KxmtYdEWVzo","PL1NMKszIR_pTptqE_buh4PgF09KbXqcO2":"GQOC4Gd5AJQ","PL6nM1RK5nFKc-RumZkZMTf2BofpM7EJIs":"hLB0psEkOvA","PL6nM1RK5nFKcuhTv-Bnyr-M14H1RBm65C":"V2h3zH8KwR8","PL6nM1RK5nFKdYKAxAurjJOjYFEUw_xK2d":"cEExaoeoyzw","PL6nM1RK5nFKdR59QXKp_jFc4th0c_Bg1a":"cl153nu1tqA","PL6YtbPaCgKrTWfYhVack10-DvlFVCOW28":"w0-H5lgpDO0","PL6YtbPaCgKrTi2hwfx5P77SWocIuS3Jif":"kHWFZCw9fAI","PL6nM1RK5nFKfDyJ4JkAS2NadFqDm0lxRp":"YV-58-RfRcs","PL6nM1RK5nFKfkUkPb6f9jRMw5QhDjW3c_":"KqN2xnkjL6g","PL6nM1RK5nFKeOGSgi6tGWiduioJVdapD6":"Nkp9TeTZR4M","PL6nM1RK5nFKf4kG2EBRV4HBa3BltzXQhv":"gBzqkwsx5KQ","PLAYAXertX5PBXS8AY43r8mJix15BCB9Rh":"gw0BYidv34I","PLAYAXertX5PCX4zPv9uErtw16_Gc-tsCq":"3P7LUU0dUqo","PL6nM1RK5nFKerLKGWu3Ov-eqgfKPr7i_T":"wQcn68BmrSE","PLAYAXertX5PCYbvxh890YQu5zaiz02IZO":"4HGhgST-NK0","PLAYAXertX5PD8mEaBpiq8Qlv3H-vYOdhy":"WcevzYjTv2s","PLAYAXertX5PCbqqXn1d5T4p-T0uLZG66E":"EJd1r7qVBtw","PLAYAXertX5PAmW9o-rKLdDtbWrWRJIRS7":"5XTp4e5L7Qc","PLLgqOez346ZM7G5AZpv3buz58gnysnGX4":"9aBzjR2Fca4","PLJ2ys3zGv599Hy7nHDaJa7kpEsIWajKiY":"CSS_s_-XA10","PLJ2ys3zGv59_XnLWzhjYIwEEgtIR0a-9c":"h3uSHE1nKK0","PLLgqOez346ZOIaMKWCsu5N-5WOy4AilrE":"Y4gjcOJ9Xqk","PLJ2ys3zGv59_yfc1-95QO5-HOcW5LurcD":"1p56iyvPtLE","PLLgqOez346ZOVHSV7zXDa527gYlEMsTNa":"MbjCIyDj0xM","PLLgqOez346ZOm3oWHNGXHaZjukMffkMzw":"H4jRIXwVDKs","PLLgqOez346ZOn6AFTB_RF-LkGK5uizgf5":"n-Ds6P-vNEw","PLNv00hexs8ZcHc3N4gIP7weWNYBUdgB9z":"gkZaXY8ad6Q","PLNv00hexs8Zc-BKCMXFOgkIBq-MhC4FaC":"dqJrsusaEm4","PLNv00hexs8Zc7wKLycekhAx97_xSJRRyg":"C4giljXijB4","PLNv00hexs8ZdNdnW_L1nyZaj9qjZX2PC7":"_ddQjKaj_jw","PLLgqOez346ZNDWpR6-4rJ2NpX-ch6V4bJ":"9vUdCbm6mg0","PLNv00hexs8Zd_x_nJicc7RMtYMELxDaIf":"LGn1XYrW2fk","PLNv00hexs8Zdl9DjKO8x6SThx4QHIZTjw":"RJA4gLj7TH8","PLNv00hexs8Zdb5wgx_xV4ZTPCbDXazZYB":"TccsiPrie20","PLNv00hexs8Zdf1GSiWd3RybswRcE9YABJ":"LedGHB_0RAE","PLNv00hexs8ZeP_yix9IG99qp3XpYuQKnK":"h66wao1Fobc","PLNv00hexs8ZdrvDLL1KzEcDChCuSX-bTy":"u5_iBps1J7I","PLNv00hexs8ZeZCcJ-ZOuzm0XoKJkLbzFu":"x_Obc1MLWaY","PLRdIRAeNz0rpXoF9HUGx5qsy9U0e8kRxI":"hz1HzNcebPQ","PLNv00hexs8ZcxBK7CZ17rGdkH0hI_3cKM":"tf5wxvUrBoc","PLNv00hexs8Zfqlzn9l6dRFGsk80h2dHrR":"tf5wxvUrBoc","PLRdIRAeNz0rpZzAtMEfLE2HSlYlt0NbRC":"VM38LdEhfls","PLRdIRAeNz0rraCCQlvWvRqrreOMWT4FGV":"ouRh4AhYDAs","PLRdIRAeNz0rrsYBdyABtlAxx_SlCbNb4Q":"GikeEslTfRA","PLSbwxLODHTfMlTagR1YQY__oVG5-Zmi1b":"CjDRTHZ_xRQ","PLSbwxLODHTfNQYBVlHrtVsnW-R6ZFEH4Z":"9UdllzyMR_c","PLSbwxLODHTfNzeU-UnkI0EPOBx0n9gro_":"A2o2VxivUgI","PLX7eNJcnlKoI8U-ss_ozeAhsHM6q1WSfj":"95WE-zYw89A","PLNv00hexs8Ze7RFFvUoLb6Z28MtiHpQ-g":"jHmysCl6s1g","PLX7eNJcnlKoJm6TExlelZrxuqp5sy_gzz":"z7CgDLBUZdE","PLX7eNJcnlKoIL2kK__qeZZS9yk0QuQv0a":"4lVSA_pmlCg","PLSbwxLODHTfPPv-d5ruEoV7CskfKHl2Af":"0mEP5CSnEIM","PLX7eNJcnlKoIoZrf03KZG7Eb7OY51wEFf":"6i_NM2v2zD0","PLX7eNJcnlKoJqE_4Rfh8xQCznwbY7FVzx":"lVLLag0fa-I","PLX7eNJcnlKoK0Zo9vMdAbYB8sR1PS2XxX":"8o83T9krZ2k","PLXgkPFxysOwy27EMgLiNwakR5FzTWzFrs":"QNcuxXA4x-U","PLRdIRAeNz0rqMHnGKT2lp_SxANHdajwwz":"QRJDqtdXWRA","PLeCPQtbuJaPsXmcYhoJd3GV4ncwcf0H4e":"fPXdpzU-XQQ","PLXgkPFxysOwwDmt9Z6HmEWlWljA8YS3ml":"w55Zr8nkBS8","PLeCPQtbuJaPscRiZ7J5g_EhcvWWRIt9NL":"VwCcAh7FinU","PLeCPQtbuJaPtZt-OYHirBA2N38vd_WmRc":"9MOxiZqSr0I","PLX7eNJcnlKoKSBYrXxW3GSUCmdLQTfuNp":"lGrHDdfIO5Y","PLeCPQtbuJaPuNY4T3UZgSONqDhW28hk3n":"nGPRdKCCSTs","PLeCPQtbuJaPupS4hUb0PmPtzLQ_oEZ9t1":"47sPJSEgk8I","PLeCPQtbuJaPu-ZAOfwOPgVuAedGuq7Ixr":"yidzaqr6PhM","PLeCPQtbuJaPvwHGZr_9Qr5PcafqZL2Q4x":"wVqX4Ej2Zwk","PLivjPDlt6ApQ0ZmwS8pIkvZfyRRyYO17C":"7rXVnQt-3Y8","PLivjPDlt6ApQ-KbhlMBoVf-1zI3mglTvQ":"AIPhkp6uCEw","PLix9--rs3_qR92txzFOvnizJ-aRmCaki6":"0R6yj3gX-90","PLivjPDlt6ApRWqEeqMTQGCqjJ2AeFdVoc":"-obKX-mqjXQ","PLivjPDlt6ApSSjzqabbLVswjjxK-8vz7F":"QrdVfeHDYvA","PLix9--rs3_qQ4CZZVNdhfRFnZpINlriMp":"Zp7BqXxrbWQ","PLix9--rs3_qRTDaxG2c46bo9Po-8I49NO":"Evyrv0aUcrk","PLix9--rs3_qSlsG2zBl0ow02m4FER1Xmt":"2-QJILWhwJk","PLix9--rs3_qRgO1ntt-uxCRuhce4TKKoj":"OhPNY3GW2is","PLix9--rs3_qRtL0Gx-LH4xZXwtcsE4Lxs":"dtL2l7p7Asw","PLix9--rs3_qS0jKETuf_5wFZNtIqFu972":"7tRfBMdP6Qs","PLix9--rs3_qTiCuHKhSEIuaI1-9qH3Q-4":"jkLs79AE_zI","PLix9--rs3_qToLZP44el8HH4HfgnCr0aW":"nADUrLbUUys","PLovlAKbQVz6BE-32_-Q5ojt-Pgqap-Ye9":"61ODlrzb7Pk","PLovlAKbQVz6A6aeBgS_E6WONvnSIG6LAc":"NXaVLXSZdEw","PLovlAKbQVz6AF5hFvjI7ZbU2-MY0xHKX9":"6EJfgkVcYCU","PLovlAKbQVz6DoWH3TuN06TWGA5VTbZ6nR":"b80N8Fk2T4A","PLovlAKbQVz6BaS4Skn9c7HQdVRXrAkWwI":"GC7w_HFW64I","PLovlAKbQVz6D2c8fc_GNgofSbJQsSfHVd":"bmYc2hUcxaM","UU9X88P0O8YaX1nWwIFPoamw":"XU-JvoaVYag","UUBmPVKxO5cjcWA-WWHp60eg":"6RYJjEIXK4s","UULA_DiR1FfKNvjuUpBHmylQ":"Lbnb_HZP9io","UUFrL62p5_5ok61o4wtNUJiQ":"M0El3uqCLLY","UU2r8FIjCvkYbcbxVe5koa_g":"Uf86ySsNMaE","UUFRlf6tcfcWl1R1yQvR1IrA":"VM552BPiId4","UUW39zufHfsuGgpLviKh297Q":"KH35GrWN9Gg","UUQtW2oz8ec8pHjjxawujNjg":"S0Y2NCKGnpQ","UUQkPrgNhhdOJR3OzTdWd5lQ":"56OgRgmLato","UUZxotEVVFDruLgXqan9ALAg":"rP4HC62vk5k","UUPpBBr7sbZs1BwHfmR9dEyQ":"pORFTFTxEok","UUpVm7bg6pXKo1Pr6k5kxG9A":"67_w_W125dk","UUiXk8yqJKZqgvyy3bhP8zPg":"6e4KVqIc3qw","UUWqPRUsJlZaDp-PVbqEch9g":"3G1wZPeZZTQ","UUijcd0GR0fkxCAZwkiuWqtQ":"c4tgJi5pv9w","UUdVBWUBCuREx1Q2Ikw9R8Mw":"7tioPjIkg6w","UUx3YHcqw-lpu0XOb5FvumZA":"Khc76M3Go6I","UUsXVk37bltHxD1rDPwtNM8Q":"Lz9FwIaCNIE","UUwmZiChSryoWQCZMIQezgTg":"c9XpGXEA-bI","UUrFf5dtMe6M1XJHqbKJ4X6Q":"9qJwfYgAMxo","PLj2Ugc-vxcWEQlpeFnutiOvQ7B1KNuzLU":"9CGih4gMRlk","PLj2Ugc-vxcWGJbICmPjp8DADICabaURqC":"WkRmNHUgIVk","PLVEu0L3dDcx7EOZy8Mk8Ll85c0LmUgjXW":"eR-C5zImvw0","UUuEgo07zsZr_FTcNTETRS5Q":"AcW--_Ulwsc","PLj2Ugc-vxcWGeCxC1zubwBBaUMLYSUJ7j":"7blfEcxZ_U8","PLVEu0L3dDcx5NBxEWKl6siUNZoOkL_waX":"pu7fmkr00Ng","PLVEu0L3dDcx7SFkPMiTucdDhquMb7x2HI":"17eD2-VumX8","PLySo2SlSHPSOMmSgFljy7Y8jsCJXW3RpL":"YS7TIcZxYPE","UUpi_jv70749NkAmkdugyiPQ":"AAcVp4iQ42M"};
/* YouTube gömülü oynatıcı, adres bilgisi (referrer) olmayan uygulamalarda "Hata 153" verir.
   TV: YouTube uygulaması doğrudan o bölümden açılır. PC/telefon: Kuz TV içindeki özel pencerede oynar. */
function ytVid(x) { return x.vid || YTV[x.list] || ''; }
function openYT(x) {
  S.ytCur = x;
  if (window.tizen) { ytApp(x); return; }
  if (window.kuzNative && kuzNative.yt) { kuzNative.yt(ytUrl(x)); toast(x.name + ' açılıyor… (Esc / Geri: kapat)'); return; }
  if (window.Android && Android.yt) { Android.yt(ytUrl(x)); return; }
  show('yt'); var fr = $('#yt-fr'); fr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin'); fr.onload = function () { try { fr.blur(); window.focus(); document.body.focus(); } catch (e) {} }; fr.src = ytUrl(x);
  $('#yt-hint').textContent = x.name + '  •  Geri: çık';
}
function closeYT() { $('#yt-fr').src = 'about:blank'; back(); }
function ytApp(x) {
  var v = ytVid(x), q = (v ? 'v=' + v : '') + (x.list ? (v ? '&' : '') + 'list=' + x.list : '');
  ytGo(x.name);
  try {
    var d = new tizen.ApplicationControlData('PAYLOAD', ['{"values":"' + q + '"}']);
    tizen.application.launchAppControl(new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', null, null, null, [d]), '111299001912', null,
      function () { ytGoEnd(); toast('YouTube uygulaması açılamadı. TV\'de YouTube yüklü mü?'); });
  } catch (e) { ytGoEnd(); toast('YouTube bu cihazda açılamıyor'); }
}
function ytGo(name) {
  var g = $('#ytgo'); if (!g) { g = document.createElement('div'); g.id = 'ytgo'; document.body.appendChild(g); }
  g.innerHTML = '<div class="yg-ring"></div><div class="yg-t">' + esc(name) + '</div><div class="yg-s">YouTube\'da açılıyor • bitince Geri ile Kuz TV\'ye dönersin</div>';
  g.className = 'on'; clearTimeout(ytGo.t); ytGo.t = setTimeout(ytGoEnd, 6000);
}
function ytGoEnd() { var g = $('#ytgo'); if (g) g.className = ''; }
document.addEventListener('visibilitychange', function () { if (!document.hidden) ytGoEnd(); });

/* ---------- Klasik Sinema: Internet Archive (yasal, ücretsiz, reklamsız) ---------- */
var ARCH = { items: null, loading: null };
function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').replace(/\s+/g, ' ').trim(); }
function archLoad() {
  if (ARCH.items && ARCH.fresh) return Promise.resolve(ARCH.items);
  if (ARCH.loading) return ARCH.loading;
  if (!ARCH.items) { try { var cc = JSON.parse(localStorage.getItem('arch_c2') || 'null'); if (cc && cc.length) ARCH.items = cc; } catch (e) {} }
  var q = 'collection:(feature_films) AND mediatype:(movies)';
  var u = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) + '&fl[]=identifier&fl[]=title&fl[]=year&fl[]=description&fl[]=downloads&sort[]=downloads+desc&rows=300&page=1&output=json';
  ARCH.loading = fetch(u).then(function (r) { return r.json(); }).then(function (j) {
    var BAD = /sex|nud(e|ie|ist)|strip|burlesque|exploitation|erotic|adult|bikini|playboy|lust|sin(ful)? |vice|orgy|naked|topless|reefer|cocaine|marihuana|marijuana|drug|hitler|nazi|propaganda/i;
    ARCH.items = ((j.response && j.response.docs) || []).filter(function (d) { var t = [].concat(d.title || '').join(' ') + ' ' + [].concat(d.description || '').join(' '); return !BAD.test(t) && !X18_RX.test(nz(t)); }).map(function (d) {
      var y = parseInt(String(d.year || '').slice(0, 4), 10) || 0;
      return { k: 'movie', arch: true, id: 'ia_' + d.identifier, ia: d.identifier, name: stripTags(Array.isArray(d.title) ? d.title[0] : d.title), logo: 'https://archive.org/services/img/' + d.identifier,
        year: y || '', plot: stripTags(Array.isArray(d.description) ? d.description[0] : d.description).slice(0, 400), cat: 'Klasik Sinema', rating: 0, added: d.downloads || 0 };
    });
    ARCH.loading = null; ARCH.fresh = true;
    try { localStorage.setItem('arch_c2', JSON.stringify(ARCH.items)); } catch (e) {}
    return ARCH.items;
  }, function () { ARCH.loading = null; if (!ARCH.items) toast('Klasik Sinema şu an yüklenemedi'); return ARCH.items || []; });
  return ARCH.loading;
}
function archUrl(x) {
  if (x.url) return Promise.resolve(x.url);
  return fetch('https://archive.org/metadata/' + x.ia).then(function (r) { return r.json(); }).then(function (m) {
    var f = (m.files || []).filter(function (z) { return /\.mp4$/i.test(z.name); });
    f.sort(function (a, b) { var s = function (z) { return /h\.264 hd|1080|720/i.test(z.format + z.name) ? 0 : /h\.264/i.test(z.format) ? 1 : /512kb/i.test(z.name) ? 3 : 2; }; return s(a) - s(b) || (+b.size || 0) - (+a.size || 0); });
    if (!f.length) throw new Error('mp4 yok');
    var sb = (m.files || []).filter(function (z) { return /\.(srt|vtt)$/i.test(z.name); });
    var tr = sb.filter(function (z) { return /(^|[^a-z])(tr|tur|turk|turkish|türkçe|turkce)([^a-z]|$)/i.test(z.name); })[0];
    var en = sb.filter(function (z) { return /(^|[^a-z])(en|eng|english)([^a-z]|$)/i.test(z.name); })[0] || sb[0];
    var s = tr || en;
    if (s) { x.subUrl = 'https://archive.org/download/' + x.ia + '/' + encodeURIComponent(s.name).replace(/%2F/g, '/'); x.subTr = !!tr; }
    x.url = 'https://archive.org/download/' + x.ia + '/' + encodeURIComponent(f[0].name).replace(/%2F/g, '/');
    return x.url;
  });
}
function archRows(add) {
  if (!ARCH.items) { archLoad().then(function () { if (B.tab === 'arch' && S.view === 'browse') setTab('arch'); }); toast('Klasik filmler yükleniyor…'); return; }
  var L = ARCH.items;
  add('En çok izlenen klasikler', L.slice(0, 40));
  add('En sevilen 10 klasik', L.slice(0, 10), 'top');
  [['Sessiz sinema ve 1920\'ler', 0, 1930], ['1930\'lar', 1930, 1940], ['1940\'lar', 1940, 1950], ['1950\'ler', 1950, 1960], ['1960 ve sonrası', 1960, 3000]].forEach(function (d) {
    add(d[0], L.filter(function (x) { return x.year && x.year >= d[1] && x.year < d[2]; }));
  });
  add('Korku ve bilim kurgu klasikleri', L.filter(function (x) { return /horror|monster|zombie|dead|vampire|space|planet|alien|mars|robot|science fiction|sci-fi/i.test(x.name + ' ' + x.plot); }));
  add('Komedi klasikleri', L.filter(function (x) { return /chaplin|keaton|laurel|hardy|marx|comedy|three stooges/i.test(x.name + ' ' + x.plot); }));
  add('Tüm klasikler', L.slice(40));
}

/* ---------- Klasik Sinema: otomatik Türkçe altyazı ---------- */
var XS = { cues: null, timer: 0, item: null };
function srtTime(t) { var m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(t) || /(\d+):(\d+)[,.](\d+)/.exec(t); if (!m) return 0; return m.length === 5 ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * 1000 + +m[4] : (+m[1] * 60 + +m[2]) * 1000 + +m[3]; }
function parseSubs(txt) {
  return String(txt).replace(/\r/g, '').split(/\n\s*\n/).map(function (b) {
    var L = b.split('\n'), i = 0; while (i < L.length && L[i].indexOf('-->') < 0) i++;
    if (i >= L.length) return null;
    var tt = L[i].split('-->'), t = L.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{[^}]+\}/g, '').trim();
    return t ? { a: srtTime(tt[0]), b: srtTime(tt[1]), t: t } : null;
  }).filter(Boolean);
}
function trChunk(list) {
  var q = list.map(function (c) { return c.t.replace(/\n/g, ' '); }).join('\n');
  return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t&q=' + encodeURIComponent(q))
    .then(function (r) { return r.json(); }).then(function (j) {
      var out = (j[0] || []).map(function (p) { return p[0] || ''; }).join('').split('\n');
      if (out.length === list.length) list.forEach(function (c, i) { if (out[i].trim()) c.t = out[i].trim(); c.ok = 1; });
      else list.forEach(function (c) { c.ok = 1; });
    });
}
function xsubStart(x) {
  xsubStop(); if (!x.subUrl) return;
  XS.item = x;
  fetch(x.subUrl).then(function (r) { return r.text(); }).then(function (txt) { xsubText(x, txt, x.subTr); }, function () {});
}
function xsubText(x, txt, isTr) {
  clearInterval(XS.timer); XS.item = x;
  (function () {
    if (XS.item !== x) return;
    var C = parseSubs(txt); if (!C.length) return;
    XS.cues = C;
    toast(isTr ? 'Türkçe altyazı açık' : 'Türkçe altyazı hazırlanıyor…');
    if (!isTr) {
      var i = 0, step = function () {
        if (XS.item !== x || i >= C.length) return;
        var pos = times().pos, j = i; while (j < C.length && C[j].b < pos) j++;
        if (j > i + 40) i = j; /* ileri sarıldıysa oradan çevir */
        var part = C.slice(i, i + 40); i += 40;
        trChunk(part).then(step, function () { setTimeout(step, 3000); });
      };
      step();
    }
    XS.timer = setInterval(function () {
      if (XS.item !== x || S.view !== 'player') return;
      if (!TRS.on) { $('#subs').innerHTML = ''; $('#subs').dataset.h = ''; return; }
      var p = times().pos - TRS.off, c = null;
      for (var k = 0; k < C.length; k++) { if (C[k].a <= p && C[k].b >= p) { c = C[k]; break; } if (C[k].a > p) break; }
      var el = $('#subs'), h = c ? subWrap(c.t) : '';
      if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
    }, 250);
  })();
}
/* altyazı satırlarını ekrana sığacak şekilde böl (en fazla ~42 harf/satır) */
function subWrap(t) {
  var out = [];
  String(t || '').replace(/\r/g, '').split('\n').forEach(function (ln) {
    ln = ln.replace(/\s+/g, ' ').trim(); if (!ln) return;
    while (ln.length > 42) {
      var mid = Math.min(42, Math.ceil(ln.length / Math.ceil(ln.length / 42))), cut = ln.lastIndexOf(' ', mid + 4);
      if (cut < 12) cut = ln.indexOf(' ', mid); if (cut < 0) break;
      out.push(ln.slice(0, cut)); ln = ln.slice(cut + 1);
    }
    out.push(ln);
  });
  return out.map(esc).join('<br>');
}
function xsubStop() { clearInterval(XS.timer); XS.timer = 0; XS.cues = null; XS.item = null; var el = $('#subs'); if (el) { el.innerHTML = ''; el.dataset.h = ''; } }

/* ---------- Platform sayfası: Netflix uygulaması düzeni ----------
   Her platform kendi içinde: Ana Sayfa • Diziler • Filmler • Yeni ve Popüler • Listem
   Sıralar: kaldığın yer, Bugün İlk 10 dizi/film, yeni çıkanlar, Türkçe dublaj/altyazı, türler, orijinal dil */
var GENRES = [
  ['Aksiyon ve macera', /aksiyon|action|macera|adventure|savaş|war/],
  ['Komedi', /komedi|comedy|sitcom/],
  ['Dram', /dram|drama/],
  ['Suç ve gerilim', /gerilim|thriller|suç|crime|polisiye|mystery|gizem|dedektif/],
  ['Korku', /korku|horror/],
  ['Bilim kurgu ve fantastik', /bilim ?kurgu|sci-?fi|science fiction|fantas/],
  ['Romantik', /romantik|romance|aşk/],
  ['Animasyon ve aile', /animasyon|animation|anime|aile|family|çocuk|kids/],
  ['Belgesel', /belgesel|documentary|docu/],
  ['Gerçeklik ve yarışma', /reality|realite|yarışma|show/]
];
function genreOf(x) { var i = S.info && S.info[x.id], g = x.genre || (i && i.genre) || ''; if (x._g === undefined || x._gg !== g) { x._gg = g; x._g = nz(x.cat) + ' ' + nz(g) + ' ' + nz(x.name); } return x._g; }
function themeOf(x) { var g = genreOf(x); if (x._t === undefined || x._tg !== g) { x._tg = g; x._t = g + ' ' + nz(x.plot || ''); } return x._t; }
function locEk(n) {
  var s = nz(n).replace(/[^a-zçğıöşü]/g, ''), v = (s.match(/[aeıioöuü]/g) || ['e']).pop(), l = s.slice(-1);
  return '\'' + ('fsthçkşpx'.indexOf(l) > -1 ? 't' : 'd') + ('aıou'.indexOf(v) > -1 ? 'a' : 'e');
}
var THEMES = [
  ['Uyuşturucu baronları, mafya patronları ve gangsterler', /mafya|mafia|gang|kartel|cartel|narco|baron|godfather|peaky|gomorra/],
  ['Polisiye diziler', /polis|police|cop|dedektif|detective|fbi|cia|swat|rookie|cinayet|homicide|csi|ncis/],
  ['Her duyguyu yaşamaya var mısın?', /dram|drama|aile|family|aşk|love|romance/],
  ['Gerçek hikâyelerden', /gerçek|true story|biyografi|biography|based on/],
  ['Savaş ve tarih', /savaş|war|tarih|history|historical|ww2|ii\. dünya/]
];
var PSUB = [['', 'Ana Sayfa'], ['added', 'Yeni Eklenenler'], ['series', 'Diziler'], ['movie', 'Filmler'], ['new', 'Yeni ve Popüler'], ['imdb', 'IMDb Puanı'], ['fav', 'Listem'], ['search', '⌕ Ara']];
var PRC = {};
/* her platformun kendi "kaldığın yerden" listesi: yalnızca o platformun içinden açılıp izlenenler */
function platCont(pl, sub) {
  if (!pl) return [];
  return contItems().filter(function (h) {
    if (h.src !== pl.name) return false;
    if (sub === 'series') return !!(h.ep || h.k === 'series');
    if (sub === 'movie') return h.k === 'movie' && !h.ep;
    return true;
  });
}
function platRows(key, add) {
  var sub0 = key.split('|')[1] || '';
  if (sub0 === 'fav') return platRows0(key, add);
  var c = PRC[key];
  if (!c) {
    c = PRC[key] = { rows: [] };
    platRows0(key, function (t, items, style) { c.rows.push([t, items, style]); });
  }
  /* kişiye özel satır ("Kaldığın yerden devam et") her seferinde tazelenir, gerisi önbellekten anında gelir */
  var pl = findPlat(key.split('|')[0]), ids = c.ids;
  if (!ids && pl) { ids = c.ids = {}; pl.series.concat(pl.movie).forEach(function (x) { ids[x.id] = 1; }); }
  c.rows.forEach(function (r) {
    if (/^Kaldığın yerden/.test(r[0])) return add(r[0], platCont(pl, sub0), r[2]);
    add(r[0], r[1], r[2]);
  });
}
function platRows0(key, add) {
  var parts = key.split('|'), pl = findPlat(parts[0]), sub = parts[1] || '';
  if (!pl) return;
  add(pl.name, PSUB.map(function (p) { return { k: 'pnav', id: 'pn' + p[0], name: p[1], tab: 'p:' + pl.name + (p[0] ? '|' + p[0] : ''), on: p[0] === sub }; }), 'pnav');
  var ids = {}; pl.series.concat(pl.movie).forEach(function (x) { ids[x.id] = 1; });
  var mine = function (h) { return ids[h.id] || (h.sid && ids['s' + h.sid]); };
  var weekAgo = Date.now() / 1000 - 7 * 86400;
  var tr = function (l) { return l.filter(langOk); }, foreign = function (l) { return l.filter(function (x) { return !langOk(x); }); };
  var hot = function (l, n) { return newest(l, 150).filter(function (x) { return x.rating; }).sort(function (a, b) { return b.rating - a.rating; }).slice(10, 10 + (n || 40)); };
  var gen = function (l, label) { GENRES.forEach(function (g) { var r = l.filter(function (x) { return g[1].test(genreOf(x)); }); if (r.length >= 5) add(g[0] + (label ? ' ' + label : ''), newest(r, 60)); }); };
  var top = function (l) { var t = top10(tr(l)); return t.length >= 5 ? t : top10(l); };
  var nE = function (l) { return l.filter(function (x) { return !isEvent(x); }); };
  if (sub === 'added') {
    var aM = uniqT(newest(nE(pl.movie), 500)), aS = uniqT(newest(nE(pl.series), 500)), now = Date.now() / 1000;
    var since = function (l, d) { return l.filter(function (x) { return (x.added || 0) > now - d * 86400; }); };
    add('Son 24 saatte eklenenler', since(aM.concat(aS), 1).sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 60));
    add('Yeni eklenen filmler', aM.slice(0, 60));
    add('Yeni eklenen diziler', aS.slice(0, 60));
    add('Bu hafta eklenen filmler', since(aM, 7).slice(0, 60));
    add('Bu hafta eklenen diziler', since(aS, 7).slice(0, 60));
    add('Yeni yerli filmler', aM.filter(yerli).slice(0, 50));
    add('Yeni yerli diziler', aS.filter(yerli).slice(0, 50));
    add('Yeni yabancı filmler', aM.filter(function (x) { return !yerli(x); }).slice(0, 50));
    add('Yeni yabancı diziler', aS.filter(function (x) { return !yerli(x); }).slice(0, 50));
    add('Yeni • Türkçe dublaj', dubList(aM.concat(aS).slice(0, 600), 'dub'));
    add('Yeni • Türkçe altyazılı', dubList(aM.concat(aS).slice(0, 600), 'sub'));
    GENRES.forEach(function (g) { var r = aM.concat(aS).filter(function (x) { return g[1].test(genreOf(x)); }); if (r.length >= 5) add('Yeni • ' + g[0], r.sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 50)); });
    var ev = newest(pl.movie.concat(pl.series).filter(isEvent), 40); add('Canlı etkinlik kayıtları (WWE, UFC…)', ev);
    return;
  }
  if (!sub && pl.box) {
    var allB = pl.series.concat(pl.movie), bM = uniqT(newest(nE(pl.movie), 300)), bS = uniqT(newest(nE(pl.series), 300));
    add('Kaldığın yerden devam et', platCont(pl, sub), 'cont');
    add('Yeni eklenen filmler', bM.slice(0, 40));
    add('Yeni eklenen diziler', bS.slice(0, 40));
    nfTopRows(add, pl);
    add('Öne çıkan 10 film', top(pl.movie), 'top');
    add('Öne çıkan 10 dizi', top(pl.series), 'top');
    add('Yeni yerli yapımlar', uniqT(bM.concat(bS).filter(yerli).sort(function (a, b) { return (b.added || 0) - (a.added || 0); })).slice(0, 40));
    add('Yeni yabancı filmler', bM.filter(function (x) { return !yerli(x); }).slice(0, 40));
    add('Yeni yabancı diziler', bS.filter(function (x) { return !yerli(x); }).slice(0, 40));
    add('Dünyanın en popüler filmleri', pl.curM.slice(0, 40));
    add('Dünyanın en popüler dizileri', pl.curS.slice(0, 40));
    var yN = new Date().getFullYear();
    add(yN + ' ve ' + (yN - 1) + '\'in yeni filmleri', newest(pl.movie.filter(function (x) { var y = yearOf(x); return y >= yN - 1; }), 60));
    add('IMDb 8 ve üzeri filmler', topRated(pl.movie, 60, 8));
    add('IMDb 8 ve üzeri diziler', topRated(pl.series, 60, 8));
    add('Türkçe dublaj filmler', dubList(pl.movie, 'dub'));
    add('Türkçe dublaj diziler', dubList(pl.series, 'dub'));
    add('Türkçe altyazılı', dubList(allB, 'sub'));
    add('Gündemdekiler', hot(allB));
    add('Yerli yapımlar', newest(allB.filter(function (x) { return itemLang(x) === 'tr' || /yerli|türk|turk/.test(nz(x.cat)); }), 50));
    THEMES.forEach(function (t) { var r = allB.filter(function (x) { return t[1].test(themeOf(x)); }); if (r.length >= 5) add(t[0], newest(r, 50)); });
    gen(allB);
    add('Platformlar • hepsi ayrı ayrı', platItems(), 'plat');
    (S.plats || []).forEach(function (p) {
      var l = p.series.concat(p.movie); if (!l.length) return;
      add(p.name + '  •  ' + p.series.length + ' dizi, ' + p.movie.length + ' film', newest(dubFirst(l), 40));
    });
    add('Yeşilçam ve Türk filmleri • ücretsiz, resmi arşiv', YTL.filmTr, 'yt');
    add('Efsane Türk dizileri • tam bölüm, resmi arşiv', YTL.diziTr, 'yt');
    add('Kore dizileri • tam bölüm (KBS ve SBS resmi kanalları)', YTL.koreKBS.slice(0, 12).concat(YTL.koreSBS.slice(0, 12)), 'yt');
    add('Belgeseller • tam bölüm', YTL.docTr.concat(YTL.docNature), 'yt');
    add('TV arşivinden', YTL.tvArsiv, 'yt');
    add('Orijinal dilde', newest(foreign(allB), 60));
  } else if (!sub) {
    add('Kaldığın yerden devam et', platCont(pl, sub), 'cont');
    var pM = uniqT(newest(nE(pl.movie), 200)), pS = uniqT(newest(nE(pl.series), 200));
    add('Yeni eklenen diziler', pS.slice(0, 40));
    add('Yeni eklenen filmler', pM.slice(0, 40));
    if (pl.name === 'Netflix') nfTopRows(add, pl);
    add(pl.name + ' • Öne çıkan 10 dizi', top(pl.series), 'top');
    add(pl.name + ' • Öne çıkan 10 film', top(pl.movie), 'top');
    add('Yerli yapımlar • yeni', uniqT(pM.concat(pS).filter(yerli)).slice(0, 40));
    add('Türkçe dublaj', dubList(pl.series.concat(pl.movie), 'dub'));
    add('Türkçe altyazılı', dubList(pl.series.concat(pl.movie), 'sub'));
    add('Gündemdekiler', hot(pl.series.concat(pl.movie)));
    add('Sadece ' + pl.name + locEk(pl.name), newest(pl.series.filter(function (x) { return x.backdrop || x.logo; }), 20), 'big');
    THEMES.forEach(function (t) { var r = pl.series.concat(pl.movie).filter(function (x) { return t[1].test(themeOf(x)); }); if (r.length >= 5) add(t[0], newest(r, 50)); });
    gen(pl.series.concat(pl.movie));
    add('Orijinal dilde', newest(foreign(pl.series.concat(pl.movie)), 60));
    add('Canlı etkinlik kayıtları', newest(pl.movie.concat(pl.series).filter(isEvent), 40));
  } else if (sub === 'series' || sub === 'movie') {
    var L = pl[sub], w = sub === 'series' ? 'Dizi' : 'Film', wl = sub === 'series' ? 'diziler' : 'filmler';
    add('Kaldığın yerden devam et', platCont(pl, sub), 'cont');
    add('Öne çıkan 10 ' + w.toLocaleLowerCase('tr'), top(L), 'top');
    add('Yeni eklenen ' + wl, newest(tr(L), 60));
    add('Türkçe dublaj ' + wl, dubList(L, 'dub'));
    add('Türkçe altyazılı ' + wl, dubList(L, 'sub'));
    add('Gündemdeki ' + wl, hot(L));
    add('En yüksek puanlı ' + wl, L.filter(function (x) { return x.rating; }).sort(function (a, b) { return b.rating - a.rating; }).slice(0, 40));
    gen(L, wl);
    pl.subs.filter(function (sb) { return sb.k === sub; }).forEach(function (sb) { add(sb.cat, pl.by[sb.k][sb.cat]); });
    add('Orijinal dilde ' + wl, newest(foreign(L), 60));
  } else if (/^imdb/.test(sub)) {
    var M = pl.movie, Se = pl.series, mn = sub === 'imdb' ? 8 : +sub.slice(4) || 0, lbl = mn ? 'IMDb ' + mn + '+' : 'Puana göre';
    add('Puan seç', [['imdb9', '★ 9 ve üzeri'], ['imdb', '★ 8 ve üzeri'], ['imdb7', '★ 7 ve üzeri'], ['imdb6', '★ 6 ve üzeri'], ['imdb0', 'Tümü (yüksekten düşüğe)']].map(function (o) {
      return { k: 'pnav', id: 'pi' + o[0], name: o[1], tab: 'p:' + pl.name + '|' + o[0], on: o[0] === sub };
    }), 'pnav');
    var both = M.concat(Se);
    add(lbl + ' filmler • en yüksekten', topRated(M, 80, mn || 0.1));
    add(lbl + ' diziler • en yüksekten', topRated(Se, 80, mn || 0.1));
    add(lbl + ' Türkçe dublaj', topRated(dubList(both, 'dub', 6000), 60, mn || 0.1));
    add(lbl + ' Türkçe altyazılı', topRated(dubList(both, 'sub', 6000), 60, mn || 0.1));
    add(lbl + ' yerli yapımlar', topRated(both.filter(function (x) { return itemLang(x) === 'tr' || /yerli|türk/.test(nz(x.cat)); }), 60, mn || 0.1));
    var yN2 = new Date().getFullYear();
    add(lbl + ' • ' + (yN2 - 1) + '-' + yN2 + ' yapımları', topRated(both.filter(function (x) { return yearOf(x) >= yN2 - 1; }), 60, mn || 0.1));
    GENRES.forEach(function (g) { var r = topRated(both.filter(function (x) { return g[1].test(genreOf(x)); }), 50, mn || 0.1); if (r.length >= 3) add(g[0] + ' • ' + lbl, r); });
  } else if (sub === 'new') {
    var wk = pl.series.concat(pl.movie).filter(function (x) { return (x.added || 0) > weekAgo; });
    add('Bu hafta eklenenler', newest(wk, 60));
    var yNow = new Date().getFullYear();
    [yNow, yNow - 1].forEach(function (y) { add(y + ' yapımı filmler', newest(pl.movie.filter(function (x) { return yearOf(x) === y; }), 80)); add(y + ' yapımı diziler', newest(pl.series.filter(function (x) { return yearOf(x) === y; }), 60)); });
    add('Yeni diziler', newest(pl.series, 60));
    add('Yeni filmler', newest(pl.movie, 60));
    add('Öne çıkan 10 dizi', top(pl.series), 'top');
    add('Öne çıkan 10 film', top(pl.movie), 'top');
    add('Herkes bunu izliyor', hot(pl.series.concat(pl.movie), 30));
  } else if (sub === 'fav') {
    var fs = S.fav.filter(function (x) { return x.k === 'series' && ids[x.id]; }), fm = S.fav.filter(function (x) { return x.k === 'movie' && ids[x.id]; });
    add('Listemdeki diziler', fs);
    add('Listemdeki filmler', fm);
    add('Kaldığın yerden devam et', platCont(pl, sub), 'cont');
    if (!fs.length && !fm.length) add('Listen boş: bir dizinin sayfasında "Listeme ekle"ye bas. Önerilerimiz:', top(pl.series.concat(pl.movie)), 'top');
  }
}

/* ---------- Türkçe olmayan içeriğe Türkçe altyazı ----------
   1) OpenSubtitles (anahtar girildiyse): önce Türkçe altyazı, yoksa İngilizce -> otomatik çeviri
   2) TV'de yayının kendi altyazısı varsa (İngilizce vb.) anında Türkçeye çevrilir
   Ayarlar: T = aç/kapat, [ ] = zamanlama -/+ 0,5 sn, Aşağı menüsünde de var */
var OS_DEFAULT_KEY = (window.KUZ_SECRETS || {}).os || ''; /* anahtar boot.js'te (cihazda), internetteki güncellemede yok */
var TRS = { on: store('trsub_on') !== false, off: 0, cache: {} };
function trToggle() { if (TRS.on && S.view === 'player' && S.cur && !XS.cues && !S.trEmb) { trSubStart(S.cur, true); return; } TRS.on = !TRS.on; store('trsub_on', TRS.on); if (!TRS.on) { $('#subs').innerHTML = ''; } else if (S.cur && !XS.cues) trSubStart(S.cur, true); osd('Türkçe altyazı: ' + (TRS.on ? 'Açık' : 'Kapalı')); var b = $('#s-trsub'); if (b) b.textContent = trSubLabel(); }
function trShift(ms) { TRS.off += ms; osd('Altyazı zamanlaması: ' + (TRS.off > 0 ? '+' : '') + (TRS.off / 1000).toFixed(1) + ' sn'); }
function trSubLabel() { return 'Türkçe altyazı (yabancı içerik): ' + (TRS.on ? 'Açık' : 'Kapalı') + (osKey() ? '  •  OpenSubtitles bağlı' : ''); }
function needsTr(x) {
  if (!x || x.k === 'live' || x.arch) return false;
  var t = nz(x.cat) + ' ' + nz(x.name) + ' ' + nz(x.sname || '');
  if (DUB_RX.test(t) || SUB_RX.test(t)) return false;            /* açıkça dublaj/altyazılı yazıyorsa */
  if (/yerli|türk film|türk dizi|turk film|turk dizi/.test(t)) return false;  /* yerli yapım */
  if (/^\s*[\[(]?\s*tr\s*[\])|:\-]/.test(nz(x.cat)) || /^\s*[\[(]?\s*tr\s*[\])|:\-]/.test(nz(x.sname || x.name))) return false;
  return true;
}
function cleanTitle(n) {
  return String(n || '').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/^[a-z]{2,3}\s*[|:\-]\s*/i, '').replace(/\b(1080p|720p|4k|uhd|hd|fhd|tr|altyazılı|dublaj|multi|sub|dub)\b/ig, ' ').replace(/\s+/g, ' ').trim();
}
function trText(t) {
  t = String(t || '').trim(); if (!t) return Promise.resolve('');
  if (TRS.cache[t]) return Promise.resolve(TRS.cache[t]);
  return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=tr&dt=t&q=' + encodeURIComponent(t))
    .then(function (r) { return r.json(); }).then(function (j) { var o = (j[0] || []).map(function (p) { return p[0] || ''; }).join(''); TRS.cache[t] = o; return o; }, function () { return t; });
}
/* Bağlantı testi: TV'nin hangi servislere ulaşabildiğini gösterir */
function diagRun() {
  var box = $('#s-diag'); if (!box) return;
  var T = [
    ['IPTV sunucusu', function () { return xtApi('get_live_categories', '').then(function (r) { if (!r) throw new Error('boş'); return 'çalışıyor'; }); }],
    ['Altyazı (OpenSubtitles)', function () { return fetch('https://api.opensubtitles.com/api/v1/infos/languages', { headers: osHead() }).then(function (r) { if (!r.ok) throw new Error('hata ' + r.status); return 'çalışıyor'; }); }],
    ['Çeviri (Google)', function () { return trText('Good morning, my friend').then(function (t) { if (!t || /good morning/i.test(t)) throw new Error('çeviri gelmedi'); return '"' + t + '"'; }); }],
    ['Netflix İlk 10', function () { return fetch('https://www.netflix.com/tudum/top10/turkey').then(function (r) { if (!r.ok) throw new Error('hata ' + r.status); return 'çalışıyor'; }); }],
    ['YouTube listeleri', function () { return fetch('https://www.youtube.com/feeds/videos.xml?channel_id=UCdVBWUBCuREx1Q2Ikw9R8Mw').then(function (r) { if (!r.ok) throw new Error('hata ' + r.status); return 'çalışıyor'; }); }]];
  box.innerHTML = T.map(function (t, i) { return '<div id="dg' + i + '">⏳ ' + t[0] + ': deneniyor…</div>'; }).join('');
  T.forEach(function (t, i) {
    var done = false, to = setTimeout(function () { if (!done) { done = true; $('#dg' + i).innerHTML = '✗ ' + t[0] + ': cevap yok (zaman aşımı)'; $('#dg' + i).className = 'bad'; } }, 12000);
    t[1]().then(function (m) { if (done) return; done = true; clearTimeout(to); $('#dg' + i).innerHTML = '✓ ' + t[0] + ': ' + esc(m); $('#dg' + i).className = 'ok'; },
      function (e) { if (done) return; done = true; clearTimeout(to); $('#dg' + i).innerHTML = '✗ ' + t[0] + ': ' + esc(String(e && e.message || e || 'bağlanılamadı')); $('#dg' + i).className = 'bad'; });
  });
}
/* Ekran testleri: beyaz nokta Kuz TV'nin çizdiği bir şeyden mi, videodan mı geliyor? */
var GHOST = { on: false };
function ghostTest() {
  GHOST.on = true; document.body.classList.add('ghost'); document.documentElement.classList.add('ghost');
  clearTimeout(GHOST.t); GHOST.t = setTimeout(ghostEnd, 15000);
}
function ghostEnd() { if (!GHOST.on) return; GHOST.on = false; clearTimeout(GHOST.t); document.body.classList.remove('ghost'); document.documentElement.classList.remove('ghost'); toast('Ekran testi bitti'); }
function whiteTest() {
  var w = $('#wtest'); if (!w) { w = document.createElement('div'); w.id = 'wtest'; document.body.appendChild(w); }
  var cols = ['#ffffff', '#808080', '#000000'], k = 0; w.style.background = cols[0]; w.className = 'on';
  w.innerHTML = '<span>Kuz TV beyaz ekran testi • nokta var mı? • herhangi bir tuş: sonraki renk / çık</span>';
  GHOST.white = function () { k++; if (k >= cols.length) { w.className = ''; GHOST.white = null; return; } w.style.background = cols[k]; };
}
document.addEventListener('keydown', function (e) {
  if (GHOST.on) { ghostEnd(); e.preventDefault(); e.stopPropagation(); return; }
  if (GHOST.white) { GHOST.white(); e.preventDefault(); e.stopPropagation(); }
}, true);
function osKey() { return store('os_key') || OS_DEFAULT_KEY; }
function osHead() { return { 'Api-Key': osKey(), 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-User-Agent': 'KuzTV v' + APP_VER }; }
var LNAME = { tr: 'Türkçe', en: 'İngilizce', de: 'Almanca', fr: 'Fransızca', es: 'İspanyolca', it: 'İtalyanca', 'pt-BR': 'Portekizce', 'pt-PT': 'Portekizce', nl: 'Hollandaca', ru: 'Rusça', ar: 'Arapça', ko: 'Korece', ja: 'Japonca', 'zh-CN': 'Çince', pl: 'Lehçe', sv: 'İsveççe', da: 'Danca', no: 'Norveççe', fi: 'Fince', el: 'Yunanca', hu: 'Macarca', ro: 'Romence', cs: 'Çekçe', fa: 'Farsça', hi: 'Hintçe', sq: 'Arnavutça', bg: 'Bulgarca', sr: 'Sırpça', hr: 'Hırvatça', uk: 'Ukraynaca', az: 'Azerice' };
var SUBST = { t: '' };
function subStat(t) { SUBST.t = t || ''; if (S.trkOpen) try { renderTracks(); } catch (e) {} }
function osGet(q) {
  return fetch('https://api.opensubtitles.com/api/v1/subtitles?' + q, { headers: osHead() }).then(function (r) {
    if (r.status === 401 || r.status === 403) throw new Error('anahtar ' + r.status);
    if (r.status === 429) throw new Error('limit');
    if (!r.ok) throw new Error('http ' + r.status);
    return r.json();
  }).then(function (j) { return ((j && j.data) || []).filter(function (d) { return d.attributes && d.attributes.files && d.attributes.files.length; }); });
}
/* Altyazı bul: önce Türkçe/İngilizce, yoksa filmin kendi dili (ör. Almanca) ve diğer diller; hepsi Türkçeye çevrilir */
function osFind(x) {
  var key = osKey(); if (!key) return Promise.reject(new Error('anahtar yok'));
  var ck = 'sub_' + x.id; try { var c = JSON.parse(localStorage.getItem(ck) || 'null'); if (c && c.t) { subStat((LNAME[c.lang] || 'Kayıtlı') + ' altyazı (kayıtlı)' + (c.tr ? '' : ' → Türkçe çeviri')); return Promise.resolve(c); } } catch (e) {}
  var pre = !x.ep && !x.tmdb && x.vid ? movieInfo(x).then(null, function () {}) : Promise.resolve();
  return pre.then(function () {
    var Q = [];
    if (x.ep) {
      var se = (x.season ? '&season_number=' + x.season : '') + (x.epn ? '&episode_number=' + x.epn : '');
      if (x.tmdb) Q.push('type=episode&parent_tmdb_id=' + x.tmdb + se);
      Q.push('type=episode&query=' + encodeURIComponent(cleanTitle(x.sname)) + se);
    } else {
      if (x.tmdb) Q.push('type=movie&tmdb_id=' + x.tmdb);
      var y = x.year || ((/(19|20)\d\d/.exec(x.name) || [])[0]);
      Q.push('type=movie&query=' + encodeURIComponent(cleanTitle(x.name).replace(/\b(19|20)\d\d\b/, '').trim()) + (y ? '&year=' + y : ''));
    }
    var own = itemLang(x), pref = ['tr', 'en'].concat(own && own !== 'xx' && own !== 'tr' && own !== 'en' ? [own] : []).concat(['de', 'fr', 'es', 'it', 'pt-BR', 'pt-PT', 'nl', 'ru', 'ko', 'ja', 'ar']);
    var all = [], qi = 0;
    function pickFrom(D) { for (var k = 0; k < pref.length; k++) { var s = D.filter(function (d) { return d.attributes.language === pref[k]; })[0]; if (s) return s; } return D[0] || null; }
    function next() {
      if (qi >= Q.length) { var s = pickFrom(all); if (!s) throw new Error('altyazı bulunamadı'); return s; }
      var q = Q[qi++];
      subStat('Altyazı aranıyor… (' + qi + '/' + Q.length + ')');
      return osGet(q + '&languages=tr,en&order_by=download_count').then(function (D) {
        var s = D.filter(function (d) { return d.attributes.language === 'tr'; })[0] || D.filter(function (d) { return d.attributes.language === 'en'; })[0];
        if (s) return s;
        subStat('Türkçe/İngilizce yok, başka dillerde aranıyor…');
        return osGet(q + '&order_by=download_count').then(function (D2) { all = all.concat(D2); var s2 = D2.length ? pickFrom(D2) : null; return s2 || next(); });
      });
    }
    return next();
  }).then(function (s) {
    var lg = s.attributes.language, isTr = lg === 'tr';
    subStat((LNAME[lg] || lg) + ' altyazı bulundu' + (isTr ? '' : ' → Türkçeye çevriliyor') + '…');
    return fetch('https://api.opensubtitles.com/api/v1/download', { method: 'POST', headers: osHead(), body: JSON.stringify({ file_id: s.attributes.files[0].file_id, sub_format: 'srt' }) })
      .then(function (r) { return r.json(); }).then(function (d) { if (!d.link) throw new Error(d.message || 'indirme sınırı'); return fetch(d.link); })
      .then(function (r) { return r.text(); }).then(function (t) {
        var o = { t: t, tr: isTr, lang: lg };
        try { var ks = JSON.parse(localStorage.getItem('sub_keys') || '[]'); ks.push(ck); while (ks.length > 25) localStorage.removeItem(ks.shift()); localStorage.setItem('sub_keys', JSON.stringify(ks)); localStorage.setItem(ck, JSON.stringify(o)); } catch (e) {}
        subStat((LNAME[lg] || lg) + ' altyazı' + (isTr ? ' açık' : ' → Türkçe çeviri açık'));
        return o;
      });
  });
}
function trSubStart(x, force) {
  if (!TRS.on || x.arch || (!force && !needsTr(x))) return;
  if (force) osd('Türkçe altyazı aranıyor…');
  osFind(x).then(function (o) { if (S.cur === x) xsubText(x, o.t, o.tr); }, function (e) {
    if (S.cur !== x || S.trEmb) return;
    var m = String(e && e.message || e || ''), msg = /bulunamad/.test(m) ? 'Bu içerik için hiçbir dilde altyazı bulunamadı' : /sınır|limit|quota|download|allowed/i.test(m) ? 'Bugünkü altyazı hakkı doldu (günde 100)' : /anahtar/.test(m) ? 'Altyazı anahtarı geçersiz (' + m + ')' : 'Altyazı sunucusuna bağlanılamadı (' + m + ')';
    subStat(msg); osd(msg);
  });
}
/* ---------- koleksiyonlar: Belgesel ve Spor ---------- */
var COLL = {
  kore: { name: 'Kore', cls: 'ckore', desc: 'Kore dizileri ve filmleri tek yerde: K-drama, romantik, aksiyon, gerilim. Türkçe dublaj ve altyazılılar önde.',
    rx: /kore|korea|k-?drama|k-?dizi|uzak ?doğu|asya|asian|(^|[^a-z])kr([^a-z]|$)|asya diz|asian drama|güney kore|seoul|seul([^a-z]|$)/,
    subs: [['Romantik ve komedi', /roman|aşk|love|komedi|comedy/], ['Aksiyon ve gerilim', /aksiyon|action|gerilim|thriller|suç|crime|polis/], ['Tarihi (Joseon) diziler', /tarih|joseon|historical|saray|kral|king/], ['Fantastik ve korku', /fantas|zombi|zombie|korku|horror|doğaüstü/]] },
  arch: { name: 'Klasik Sinema', cls: 'carch', desc: 'Internet Archive\'dan yasal, ücretsiz ve reklamsız klasik filmler. Telif süresi dolmuş, herkese açık sinema eserleri.' },
  doc: { name: 'Belgesel', cls: 'cdoc', desc: 'Doğa, tarih, bilim, uzay… bütün belgesel kanalları, filmleri ve dizileri tek yerde.',
    rx: /belgesel|documentar|docu(mentary|series|drama)?([^a-z]|$)|nat ?geo|national geographic|discovery|animal planet|history channel|(^|[^a-z])history([^a-z]|$)|bbc earth|love nature|viasat (explore|history|nature)|da ?vinci|(^|[^a-z])nature([^a-z]|$)|yaban hayat|wildlife|smithsonian|curiosity|planet earth|cosmos|ted talks/,
    subs: [['Doğa ve hayvanlar', /doğa|dog[aă]|nature|animal|hayvan|wild|vahşi|earth|ocean|okyanus|planet/], ['Tarih', /tarih|history|savaş|war([^a-z]|$)|antik|ancient|osmanl|imparator/],
      ['Bilim, uzay ve teknoloji', /bilim|science|uzay|space|cosmos|evren|teknoloji|tech|da ?vinci|curiosity|mühendis|engineer/], ['Gerçek suç ve olaylar', /suç|crime|cinayet|murder|dosya|dedektif|true story/],
      ['Seyahat, yemek ve yaşam', /seyahat|travel|gezi|yemek|food|mutfak|cook|yaşam|life/]] },
  spor: { name: 'Spor', cls: 'cspor', desc: 'Canlı maçlar, spor kanalları, futbol, basketbol, motor sporları ve daha fazlası.',
    rx: /spor|sport|futbol|football|soccer|basket|(^|[^a-z])nba([^a-z]|$)|euroleague|tenis|tennis|formula ?1|(^|[^a-z])f1([^0-9a-z]|$)|motogp|(^|[^a-z])ufc|boks|boxing|(^|[^a-z])wwe|(^|[^a-z])golf|voleybol|volleyball|bein|eurosport|espn|dazn|(^|[^a-z])(nfl|nhl|mlb)([^a-z]|$)|süper ?lig|super ?lig|premier league|la ?liga|serie a|bundesliga|champions league|şampiyonlar|uefa|(^|[^a-z])maç|derbi|olimpi|olympic|güreş|wrestling|(^|[^a-z])mma([^a-z]|$)|darts|snooker|bisiklet|cycling|rall(y|i)|nascar|atletizm|athletic/,
    subs: [['Futbol', /futbol|football|soccer|lig([^a-z]|$)|league|liga|bundesliga|serie a|uefa|şampiyonlar|champions|maç|derbi|gol/], ['Basketbol', /basket|nba|euroleague|potada/],
      ['Motor sporları', /formula|f1|motogp|rall|nascar|motor|araba yarış|racing/], ['Dövüş sporları', /boks|boxing|ufc|mma|wwe|güreş|wrestling|kick|dövüş|fight/],
      ['Tenis, voleybol ve diğerleri', /tenis|tennis|voley|volley|golf|darts|snooker|atlet|athletic|bisiklet|cycling|olimpi|olympic|yüzme|kayak/]] }
};
function collOf(x) {
  if (x._c !== undefined) return x._c;
  var t = nz(x.cat) + ' ' + nz(x.name) + ' ' + nz(x.genre), r = '';
  if (COLL.spor.rx.test(t)) r = 'spor'; else if (COLL.kore.rx.test(t)) r = 'kore'; else if (COLL.doc.rx.test(t)) r = 'doc';
  return (x._c = r);
}
function collData(k) {
  var I = S.items, f = function (x) { return collOf(x) === k; };
  var tr = function (l) { return l.slice().sort(function (a, b) { return (itemLang(a) === 'tr' ? 0 : 1) - (itemLang(b) === 'tr' ? 0 : 1); }); };
  return { live: tr(I.live.filter(f)), movie: I.movie.filter(f), series: I.series.filter(f) };
}
function collItems() {
  var arch = S.prof === 'main' || !S.prof ? [{ k: 'plat', coll: 'arch', id: 'c_arch', name: COLL.arch.name, plat: { name: COLL.arch.name, live: [], movie: ARCH.items || [], series: [] } }] : [];
  return ['kore', 'doc', 'spor'].map(function (k) { var d = collData(k); return { k: 'plat', coll: k, id: 'c_' + k, name: COLL[k].name, plat: { name: COLL[k].name, live: d.live, movie: d.movie, series: d.series } }; })
    .filter(function (c) { return c.plat.live.length + c.plat.movie.length + c.plat.series.length; }).concat(arch);
}
function collRows(k, add) {
  var d = collData(k), C = COLL[k], all = d.series.concat(d.movie), allL = all.concat(d.live);
  function sub(list, rx) { return list.filter(function (x) { return rx.test(nz(x.cat) + ' ' + nz(x.name) + ' ' + nz(x.genre)); }); }
  if (k === 'kore') {
    var ks = d.series, km = d.movie;
    add('Yeni Kore dizileri', newest(ks, 60));
    add('KBS World • tam bölüm Kore dizileri (İngilizce altyazı)', YTL.koreKBS, 'yt');
    add('SBS World • efsane Kore dizileri (tam bölüm)', YTL.koreSBS, 'yt');
    add('KBS Drama Special • tek bölümlük Kore filmleri', YTL.koreSP, 'yt');
    add('Türkçe dublaj', dubList(all, 'dub'));
    add('Türkçe altyazılı', dubList(all, 'sub'));
    add('En sevilen 10 Kore dizisi', top10(ks), 'top');
    add('Kore filmleri', newest(km, 60));
    C.subs.forEach(function (s) { add(s[0], newest(sub(all, s[1]), 60)); });
    add('Kore kanalları', d.live.slice(0, 40));
  } else if (k === 'spor') {
    add('Canlı spor kanalları', d.live.slice(0, 80));
    C.subs.forEach(function (s) { add(s[0], sub(d.live, s[1]).concat(newest(sub(all, s[1]), 40))); });
    add('Spor belgeselleri ve filmleri', newest(all, 60));
  } else {
    add('Belgesel kanalları', d.live.slice(0, 60));
    add('Yeni eklenen belgeseller', newest(all, 40));
    add('Türkçe belgeseller', dubList(all, 'dub'));
    add('Belgesel dizileri', newest(d.series, 60));
    add('Belgesel filmleri', newest(d.movie, 60));
    docYtRows(add);
    C.subs.forEach(function (s) { add(s[0], newest(sub(allL, s[1]), 60)); });
  }
  var seen = {}; allL.forEach(function (x) { seen[x.k + '|' + x.cat] = (seen[x.k + '|' + x.cat] || []).concat([x]); });
  Object.keys(seen).sort(function (a, b) { return langRank(a.split('|')[1]) - langRank(b.split('|')[1]); }).slice(0, 30)
    .forEach(function (key) { var p = key.split('|'); add(p[1] + (p[0] === 'live' ? ' • Kanal' : p[0] === 'series' ? ' • Dizi' : ' • Film'), seen[key]); });
}
function dubList(list, kind, n) { return newest(list.filter(function (x) { return dubSub(x) === kind; }), n || 60); }
function uniqT(l) { var seen = {}; return l.filter(function (x) { var k = normT(x.name); if (!k || seen[k]) return false; seen[k] = 1; return true; }); }
/* canlı etkinlik / maç kayıtları (WWE, UFC, "Netflix Etkinlik"...) — afişsiz oldukları için vitrin sıralarına girmez */
var EVT_RX = /\bwwe\b|\bufc\b|etkinlik|\bevent\b|smackdown|monday night raw|\bnxt\b|wrestl|güreş|\bboks\b|boxing|\bvs\.?\b|\bmaç\b|\bpay ?per ?view\b/i;
function isEvent(x) { if (x._ev === undefined) x._ev = EVT_RX.test(nz(x.name) + ' | ' + nz(x.cat)); return x._ev; }
function yerli(x) { return itemLang(x) === 'tr' || /yerli|türk|turk/.test(nz(x.cat)); }
function top10(list) { var pics = list.filter(function (x) { return !isEvent(x) && x.logo; }); if (pics.length >= 5) list = pics; else list = list.filter(function (x) { return !isEvent(x); }); var t = newest(list, 80).sort(function (a, b) { return (b.logo ? 1 : 0) - (a.logo ? 1 : 0) || (b.rating || 0) - (a.rating || 0); }).slice(0, 10); t.forEach(function (x) { TOPSET[x.id] = 1; }); return t; }
function buildRows(tab) { TOPSET = {};
  var R = [], I = S.items, bc = S.byCat;
  function add(title, items, style) { if (items && items.length > 1 && (!style || style === 'poster') && items[0].k !== 'live' && items[0].k !== 'yt') { var a = [], b = []; items.forEach(function (x) { (x.logo && !isEvent(x) ? a : b).push(x); }); items = a.concat(b); } if (items && items.length) R.push({ title: title, items: items, style: style || (items[0].k === 'live' ? 'wide' : 'poster') }); }
  function cats(k, max) { var pl = null; S.cats[k].slice(0, max || 999).forEach(function (c) { var l = langOf(c); add((l !== pl ? '【' + langName(l) + '】  ' : '') + c, bc[k][c]); pl = l; }); }
  if (tab === 'home' && S.prof === 'kids') {
    var allK = I.series.concat(I.movie);
    add('Kaldığın yerden devam et', contItems(), 'cont');
    add('Yeni bölüm geldi', newEpItems());
    add('Çizgi film dizileri • tam bölüm', YTL.kids, 'yt');
    add('Çocuk kanalları', I.live.slice(0, 40));
    add('Yerli çizgi filmler', newest(kidPick(allK, KG.yerli), 60));
    add('Okul öncesi (minikler için)', newest(kidPick(allK, KG.okul), 60));
    add('Yeni çizgi diziler', newest(I.series));
    add('En sevilen 10 film', top10(I.movie), 'top');
    add('Disney, Pixar ve DreamWorks', newest(kidPick(allK, KG.disney), 60));
    add('Yeni animasyon filmleri', newest(I.movie));
    add('Öğren ve eğlen', newest(kidPick(allK.concat(I.live), KG.egitim), 40));
    add('Listem', S.fav.filter(function (x) { return x.k !== 'live'; }));
    add('En sevilen 10 dizi', top10(I.series), 'top');
    var km = S.cats.movie, ks = S.cats.series;
    for (var j = 0; j < Math.max(km.length, ks.length); j++) { if (ks[j]) add(ks[j], bc.series[ks[j]]); if (km[j]) add(km[j], bc.movie[km[j]]); }
  } else if (tab === 'home' && S.prof === 'sonic') {
    var allS = I.series.concat(I.movie);
    add('Kaldığın yerden devam et', contItems(), 'cont');
    add('Yeni bölüm geldi', newEpItems());
    add('Listendeki bütün Sonic filmleri ve dizileri', sonicBox(I));
    add('Sonic dizileri • tam bölümler', YTL.sonicSeries, 'yt');
    add('Resmi Sonic animasyonları', YTL.sonicAnim, 'yt');
    SONIC_SHOWS.forEach(function (s) { var p = dubFirst(showPick(allS, s[1])); var tr = p.filter(function (x) { return dubSub(x) === 'dub'; }).length; add(s[0] + (tr ? '  •  Türkçe dublaj önde' : ''), p); });
    add('Türkçe dublaj', dubList(allS, 'dub'));
    add('Sonic filmleri', dubFirst(I.movie));
    add('Sonic dizileri', dubFirst(I.series));
    add('Web\'den Sonic (YouTube)', YT, 'yt');
    ytFeedRows(add);
    add('Sonic oyunları ve müzikleri', YTL.sonicGame, 'yt');
    add('Türkçe altyazılı', dubList(allS, 'sub'));
    add('Sonic kanalları', I.live.slice(0, 40));
    add('Listem', S.fav.filter(function (x) { return x.k !== 'live'; }));
    S.cats.series.forEach(function (c) { add(c, bc.series[c]); });
    S.cats.movie.forEach(function (c) { add(c, bc.movie[c]); });
  } else if (tab === 'yt') {
    add('Sonic dizileri • tam bölümler', YTL.sonicSeries, 'yt');
    add('Resmi Sonic animasyonları', YTL.sonicAnim, 'yt');
    add('Web\'den Sonic (YouTube)', YT, 'yt');
    ytFeedRows(add);
    add('Sonic oyunları ve müzikleri', YTL.sonicGame, 'yt');
  } else if (tab === 'home' && S.prof === 'x18') {
    add('Kaldığın yerden devam et', contItems(), 'cont');
    add('Yeni eklenen filmler', newest(I.movie));
    add('Yeni eklenen diziler', newest(I.series));
    add('Kanallar', I.live.slice(0, 40));
    S.cats.movie.forEach(function (c) { add(c, bc.movie[c]); });
    S.cats.series.forEach(function (c) { add(c, bc.series[c]); });
    S.cats.live.forEach(function (c) { add(c, bc.live[c]); });
  } else if (tab === 'home') {
    /* Baki'nin isteği: en üstte yeni eklenen filmler, hemen altında yeni eklenen diziler (aynı yapımın kopyaları tek kart) */
    var nwM = uniqT(newest(I.movie.filter(function (x) { return !isEvent(x); }), 400)), nwS = uniqT(newest(I.series.filter(function (x) { return !isEvent(x); }), 400));
    /* yeni gelenler 1, 2, 3 … numaralı (1 = en yeni), Türkçe dublaj > altyazılı > orijinal sürüm seçili */
    add('Yeni gelen filmler', newRanked(I.movie), 'top');
    add('Yeni gelen diziler', newRanked(I.series), 'top');
    add('Kaldığın yerden devam et', contItems(), 'cont');
    try { recoRows(add); } catch (e) {}
    add('Yeni bölümü çıkan dizilerin', newEpItems());
    add('Yeni eklenen yerli filmler', nwM.filter(yerli).slice(0, 40));
    add('Yeni eklenen yerli diziler', nwS.filter(yerli).slice(0, 40));
    add('Yeni eklenen yabancı filmler', nwM.filter(function (x) { return !yerli(x); }).slice(0, 40));
    add('Yeni eklenen yabancı diziler', nwS.filter(function (x) { return !yerli(x); }).slice(0, 40));
    nfTopRows(add);
    GENRES.forEach(function (g) { var r = nwM.concat(nwS).filter(function (x) { return g[1].test(genreOf(x)); }); if (r.length >= 6) add('Yeni eklenenler • ' + g[0], r.sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 40)); });
    add('Bugün öne çıkan 10 film', top10(dubList(I.movie, 'dub', 200).length > 9 ? dubList(I.movie, 'dub', 200) : I.movie), 'top');
    add('Keşfet: Kore, Belgesel, Spor, Klasik', collItems(), 'plat');
    add('Platformlar', platItems(), 'plat');
    add('Kuz TV Arşivi • efsane diziler ve Yeşilçam', YTL.diziTr.slice(0, 9).concat(YTL.filmTr.slice(0, 4)), 'yt');
    add('Listem', S.fav.filter(function (x) { return x.k !== 'live'; }));
    add('Türkçe dublaj filmler', dubList(I.movie, 'dub'));
    add('Türkçe dublaj diziler', dubList(I.series, 'dub'));
    add('Öne çıkan 10 dizi', top10(I.series), 'top');
    add('Favori kanalların', S.fav.filter(function (x) { return x.k === 'live'; }));
    var lg = liveGuide(); add('Ulusal kanallar', (lg.th.ulusal || []).slice(0, 40)); add('Spor kanalları', (lg.th.spor || []).slice(0, 40));
  } else if (tab.indexOf('live') === 0 && S.prof !== 'x18') { liveRows(tab, add); }
  else if (tab === 'live') { add('Favori kanalların', S.fav.filter(function (x) { return x.k === 'live'; })); add('⏪ Geri sarılabilen kanallar', arcList(I.live)); cats('live'); }
  else if (tab === 'movie') { add('Öne çıkan 10 film', top10(I.movie), 'top'); add('Türkçe dublaj', dubList(I.movie, 'dub')); if (S.prof === 'main') add('Yeşilçam ve Türk filmleri • ücretsiz arşiv', YTL.filmTr, 'yt'); add('Türkçe altyazılı', dubList(I.movie, 'sub')); add('Yeni eklenenler', newest(I.movie)); add('En yüksek puanlılar', I.movie.filter(function (x) { return x.rating; }).sort(function (a, b) { return b.rating - a.rating; }).slice(0, 40)); cats('movie'); }
  else if (tab === 'series') { add('Öne çıkan 10 dizi', top10(I.series), 'top'); add('Türkçe dublaj', dubList(I.series, 'dub')); if (S.prof === 'main') add('Efsane Türk dizileri • tam bölüm arşiv', YTL.diziTr, 'yt'); add('Türkçe altyazılı', dubList(I.series, 'sub')); add('Yeni eklenenler', newest(I.series)); add('En yüksek puanlılar', I.series.filter(function (x) { return x.rating; }).sort(function (a, b) { return b.rating - a.rating; }).slice(0, 40)); cats('series'); }
  else if (tab === 'plat') {
    add('Platformlar', platItems(), 'plat');
    (S.plats || []).forEach(function (p) { add(p.name + ' • Yeni eklenenler', newest(p.series.concat(p.movie), 30)); });
  } else if (tab.indexOf('p:') === 0) {
    platRows(tab.slice(2), add);
  } else if (tab === 'doc' || tab === 'spor' || tab === 'kore') {
    collRows(tab, add);
  } else if (tab === 'apps') {
    appRows(add);
  } else if (tab === 'arch') {
    archRows(add);
  } else if (tab === 'fav') {
    add('Filmler', S.fav.filter(function (x) { return x.k === 'movie'; }));
    add('Diziler', S.fav.filter(function (x) { return x.k === 'series'; }));
    add('Kanallar', S.fav.filter(function (x) { return x.k === 'live'; }));
  }
  return R;
}

var EAGER = 9;
/* Netflix tarzı rozetler: alt ortada kırmızı şerit (Yeni Bölüm / Yeni Sezon / Yeni Eklendi), sol üstte TOP 10 */
var TOPSET = {};
/* Afiş açılmazsa: önce sunucunun film/dizi bilgisinden (TMDB) gerçek afişi dene, olmazsa adının yazdığı kart */
var POSTER = {};
function itemOfTile(t) {
  try { var r = t.closest('.brow'), i = +t.dataset.i; if (r && B.rows[+r.dataset.r]) return B.rows[+r.dataset.r].items[i]; if (G && G.list) return G.list[i]; } catch (e) {}
  return null;
}
function altPoster(x) {
  if (!x) return Promise.reject();
  if (POSTER[x.id] !== undefined) return POSTER[x.id] ? Promise.resolve(POSTER[x.id]) : Promise.reject();
  var p;
  if (x.k === 'movie' && x.vid) p = xtApi('get_vod_info', '&vod_id=' + x.vid).then(function (r) { var i = (r && r.info) || {}; return i.movie_image || i.cover_big || arr(i.backdrop_path)[0] || ''; });
  else if (x.k === 'series' && x.sid) p = xtApi('get_series_info', '&series_id=' + x.sid).then(function (r) { var i = (r && r.info) || {}; return i.cover || arr(i.backdrop_path)[0] || ''; });
  else return Promise.reject();
  return p.then(function (u) { POSTER[x.id] = u && u !== x.logo ? u : ''; if (!POSTER[x.id]) throw 0; x.logo = u; return u; });
}
/* TV güvenlik kuralı (CSP) HTML içine yazılmış style="" ve onerror="" kodlarını engeller.
   Bu yüzden stiller data-st ile yazılır ve buradan uygulanır; resim hataları tek bir yerden yakalanır. */
function applySt(root) {
  if (!root || !root.querySelectorAll) return;
  if (root.getAttribute && root.getAttribute('data-st') != null) { root.style.cssText += ';' + root.getAttribute('data-st'); root.removeAttribute('data-st'); }
  var L = root.querySelectorAll('[data-st]'); for (var i = 0; i < L.length; i++) { L[i].style.cssText += ';' + L[i].getAttribute('data-st'); L[i].removeAttribute('data-st'); }
}
try { new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) { var n = ms[i].addedNodes; for (var j = 0; j < n.length; j++) if (n[j].nodeType === 1) applySt(n[j]); } }).observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
/* ---------- orijinal kanal logoları (Kuz TV sunucusunda, Türk kanalları) ---------- */
var LOGOS = {"24":"24","360":"360","4eylul":"4eylul","ahaber":"ahaber","anews":"anews","apara":"apara","aspor":"aspor","a2":"a2","adatv":"adatv","agrotv":"agrotv","akittv":"akittv","aksutv":"aksutv","altastv":"altastv","anadoludernek":"anadoludernek","atvavrupa":"atvavrupa","atv":"atv","baharturk":"baharturk","bbnturk":"bbnturk","beinboxoffice1":"beinboxoffice1","beinboxoffice2":"beinboxoffice2","beinboxoffice3":"beinboxoffice3","beinsportshaber":"beinsportshaber","benguturk":"benguturk","berattv":"berattv","beyaztv":"beyaztv","beykenttv":"beykenttv","bizimevtv":"bizimevtv","bloomberght":"bloomberght","brt1":"brt1","brt2":"brt2","brt3":"brt3","brtv":"brtv","bursasportv":"bursasportv","caytv":"caytv","cemtv":"cemtv","ciftcitv":"ciftcitv","cnbce":"cnbce","cnnturk":"cnnturk","cocuksmart":"cocuksmart","disneychannel":"disneychannel","diyanettv":"diyanettv","diyartv":"diyartv","dizismartmax":"dizismartmax","dizismartpremium":"dizismartpremium","dosttv":"dosttv","dreamturk":"dreamturk","drtdenizli":"drtdenizli","ebatvilkokul":"ebatvilkokul","ebatvlise":"ebatvlise","ebatvortaokul":"ebatvortaokul","edessatv":"edessatv","egetv":"egetv","ekintvturk":"ekintvturk","ekoturk":"ekoturk","estv":"estv","eurod":"eurod","eurostar":"eurostar","fashiononetv":"fashiononetv","fenerbahcetv":"fenerbahcetv","filmbox":"filmbox","flashtv":"flashtv","fmtv":"fmtv","foxcrime":"foxcrime","fox":"now","fx":"fx","galatasaraytv":"galatasaraytv","gaziantepolaytv":"gaziantepolaytv","guneydogutv":"guneydogutv","haberglobal":"haberglobal","haberturk":"haberturk","halktv":"halktv","hrtakdeniz":"hrtakdeniz","hthayat":"hthayat","kadirga":"kadirga","kanal15":"kanal15","kanal16":"kanal16","kanal23":"kanal23","kanal26":"kanal26","kanal33":"kanal33","kanal42":"kanal42","kanal58":"kanal58","kanal7avrupa":"kanal7avrupa","kanal7":"kanal7","kanalavrupa":"kanalavrupa","kanalb":"kanalb","kanald":"kanald","kanalege":"kanalege","kanalfirat":"kanalfirat","kanalsim":"kanalsim","kanalt":"kanalt","kanalurfa":"kanalurfa","kanalv":"kanalv","kanalz":"kanalz","kanal3":"kanal3","kardelentv":"kardelentv","kentturk":"kentturk","kocaelitv":"kocaelitv","kontv":"kontv","koytv":"koytv","kozatv":"kozatv","kralpop":"kralpop","kraltv":"kraltv","krt":"krt","lalegultv":"lalegultv","linetv":"linetv","manisatv":"manisatv","mavikaradeniz":"mavikaradeniz","mercantv":"mercantv","milyontv":"milyontv","minikacocuk":"minikacocuk","minikago":"minikago","moviesmartaction":"moviesmartaction","moviesmartclassic":"moviesmartclassic","moviesmartfamily":"moviesmartfamily","moviesmartfest":"moviesmartfest","moviesmartgold":"moviesmartgold","moviesmartplatin":"moviesmartplatin","moviesmartplatin2":"moviesmartplatin2","moviesmartpremium":"moviesmartpremium","moviesmartpremium2":"moviesmartpremium2","moviesmartturk":"moviesmartturk","now":"now","nr1ask":"nr1ask","nr1damar":"nr1damar","nr1dance":"nr1dance","nr1":"nr1","nr1turk":"nr1turk","ntv":"ntv","on4tv":"on4tv","pamukkaletv":"pamukkaletv","planetcocuk":"planetcocuk","planetpembe":"planetpembe","planetsinema":"planetsinema","planetturk":"planetturk","planettv":"planettv","powertv":"powertv","powerturk":"powerturk","rehbertv":"rehbertv","rumelitv":"rumelitv","ssport2":"ssport2","ssportplus":"ssportplus","ssport":"ssport","sat7turk":"sat7turk","semerkandtv":"semerkandtv","showmax":"showmax","show":"show","showturk":"showturk","sinema1001":"sinema1001","sinema1002":"sinema1002","sinemaaile":"sinemaaile","sinemaaile2":"sinemaaile2","sinemaaksiyon":"sinemaaksiyon","sinemaaksiyon2":"sinemaaksiyon2","sinemakomedi":"sinemakomedi","sinemakomedi2":"sinemakomedi2","sinematv":"sinematv","sinematv2":"sinematv2","sinemayerli":"sinemayerli","sinemayerli2":"sinemayerli2","sportstv":"sportstv","startv":"startv","stingrayambiance4k":"stingrayambiance4k","stingrayambiance":"stingrayambiance","tarimturk":"tarimturk","tarimtv":"tarimtv","tatlisestv":"tatlisestv","taytv":"taytv","tbmmtv":"tbmmtv","tekrumeli":"tekrumeli","tele1":"tele1","tempotv":"tempotv","teve2":"teve2","tgrtbelgesel":"tgrtbelgesel","tgrteu":"tgrteu","tgrthaber":"tgrthaber","tivi6":"tivi6","tjktv":"tjktv","tmb":"tmb","topraktv":"topraktv","tr35":"tr35","trt1":"trt1","trt2":"trt2","trt3spor":"trt3spor","trt3":"trt3","trt4k":"trt4k","trtarabi":"trtarabi","trtavaz":"trtavaz","trtbelgesel":"trtbelgesel","trtcocuk":"trtcocuk","trtgenc":"trtgenc","trthaber":"trthaber","trtkurdi":"trtkurdi","trtmuzik":"trtmuzik","trtspor2":"trtspor2","trtspor":"trtspor","trtsporyildiz":"trtsporyildiz","trtturk":"trtturk","trtworld":"trtworld","turkhaber":"turkhaber","tv35":"tv35","tvden":"tvden","tvkayseri":"tvkayseri","tv1":"tv1","tv100":"tv100","tv2":"tv2","tv264":"tv264","tv4":"tv4","tv5":"tv5","tv52":"tv52","tv8int":"tv8int","tv8":"tv8","tv85":"tv85","tvnet":"tvnet","ucankus":"ucankus","ulketv":"ulketv","ulusaltv":"ulusaltv","uzayhaber":"uzayhaber","uzaytv":"uzaytv","vatantv":"vatantv","vavtv":"vavtv","vizyon58":"vizyon58","vizyonturk":"vizyonturk","yaban":"yaban","yildizentv":"yildizentv","yoltv":"yoltv","zaroktv":"zaroktv","beingurmehd":"beingurmehd","beingurme":"beingurmehd","beinhandehd":"beinhandehd","beinhande":"beinhandehd","beinhd":"beinhd","bein":"beinhd","beinizhd":"beinizhd","beiniz":"beinizhd","beinmoviesaction2hd":"beinmoviesaction2hd","beinmoviesaction2":"beinmoviesaction2hd","beinmoviesactionhd":"beinmoviesactionhd","beinmoviesaction":"beinmoviesactionhd","beinmoviesfamilyhd":"beinmoviesfamilyhd","beinmoviesfamily":"beinmoviesfamilyhd","beinmoviespremiere2hd":"beinmoviespremiere2hd","beinmoviespremiere2":"beinmoviespremiere2hd","beinmoviespremierehd":"beinmoviespremierehd","beinmoviespremiere":"beinmoviespremierehd","beinmoviesstarshd":"beinmoviesstarshd","beinmoviesstars":"beinmoviesstarshd","beinmoviesturkhd":"beinmoviesturkhd","beinmoviesturk":"beinmoviesturkhd","beinseriescomedyhd":"beinseriescomedyhd","beinseriescomedy":"beinseriescomedyhd","beinseriesdramahd":"beinseriesdramahd","beinseriesdrama":"beinseriesdramahd","beinseriesscifihd":"beinseriesscifihd","beinseriesscifi":"beinseriesscifihd","beinseriesvicehd":"beinseriesvicehd","beinseriesvice":"beinseriesvicehd","brt1hd":"brt1hd","brt2hd":"brt2hd","cocuksmarthd":"cocuksmarthd","dizismartmaxhd":"dizismartmaxhd","dizismartpremiumhd":"dizismartpremiumhd","filmboxhd":"filmboxhd","kontvhd":"kontvhd","kraltvhd":"kraltvhd","moviesmartactionhd":"moviesmartactionhd","moviesmartclassichd":"moviesmartclassichd","moviesmartfamilyhd":"moviesmartfamilyhd","moviesmartfesthd":"moviesmartfesthd","moviesmartgoldhd":"moviesmartgoldhd","moviesmartplatinhd":"moviesmartplatinhd","moviesmartplatin2hd":"moviesmartplatin2hd","moviesmartpremiumhd":"moviesmartpremiumhd","moviesmartpremium2hd":"moviesmartpremium2hd","moviesmartturkhd":"moviesmartturkhd","nr1askhd":"nr1askhd","nr1damarhd":"nr1damarhd","nr1dancehd":"nr1dancehd","nr1hd":"nr1hd","nr1turkhd":"nr1turkhd","powertvhd":"powertvhd","sporsmarthd":"sporsmarthd","sporsmart":"sporsmarthd","trt1hd":"trt1hd","trthaberhd":"trthaberhd","trtsporhd":"trtsporhd","trtworldhd":"trtworldhd","tgrt":"tgrthaber","foxtv":"now"}, LOGO_FB = {};
function logoFor(k) {
  var f = foldT(k).replace(/[^a-z0-9]/g, ''); if (!f) return '';
  var n = LOGOS[f] || LOGOS[f.replace(/tv$/, '')] || LOGOS[f + 'tv'] || LOGOS[f.replace(/turk$/, '')];
  return n ? (UPD.base || 'https://bakiserious.github.io/kuztv/') + 'logos/' + n + '.png' : '';
}
document.addEventListener('error', function (e) {
  var im = e.target; if (!im || im.tagName !== 'IMG') return;
  var fb = LOGO_FB[im.getAttribute('src')]; if (fb) { im.setAttribute('src', fb); return; }
  var k = im.getAttribute('data-err');
  if (k === 'tile') imgFail(im);
  else if (k === 'ytbg') { if (im.parentNode) im.parentNode.classList.remove('hasbg'); if (im.parentNode) im.parentNode.removeChild(im); }
  else if (k === 'hide') im.style.visibility = 'hidden';
}, true);
/* TV'de bazı kırık resimlerde hata olayı gelmeyebilir: düzenli kontrol et */
setInterval(function () {
  var L = document.querySelectorAll('.tile img'); for (var i = 0; i < L.length; i++) { var im = L[i]; if (im.complete && !im.naturalWidth && im.getAttribute('src') && im.style.display !== 'none') imgFail(im); }
}, 5000);
function imgFail(im) {
  var t = im.closest ? im.closest('.tile') : im.parentNode;
  im.style.display = 'none'; if (t) t.classList.add('noimg');
  if (im.dataset.alt) return; im.dataset.alt = '1';
  altPoster(t && itemOfTile(t)).then(function (u) { im.onload = function () { im.style.display = ''; if (t) t.classList.remove('noimg'); }; im.src = u; }, function () {});
}
function badgeOf(x) {
  var b = '';
  if (TOPSET[x.id]) b += '<b class="t10">TOP<br>10</b>';
  var rt = x.k !== 'live' && rateOf(x); if (rt >= 1) b += '<b class="imdb' + (rt >= 8 ? ' hi' : '') + '">★ ' + rt.toFixed(1) + '</b>';
  var ne = newEp(x), now = Date.now() / 1000;
  if (ne) b += '<b class="nb">' + (/sezon/i.test(String(ne)) ? 'Yeni Sezon' : 'Yeni Bölüm') + '</b>';
  else if (x.added && now - x.added < 14 * 86400 && x.k !== 'live') b += '<b class="nb">Yeni Eklendi</b>';
  return b;
}
function tileHtml(x, style, i) {
  var sa = i < EAGER ? 'src' : 'data-src';
  var img = x.logo ? '<img alt="" ' + sa + '="' + esc(devImg(x.logo)) + '" decoding="async" data-err="tile">' : '';
  if (style === 'yt') { var yv = ytVid(x); return '<button class="tile plat yt ' + x.cls + (yv ? ' hasbg' : '') + '" data-i="' + i + '">' + (yv ? '<img class="ytbg" src="https://i.ytimg.com/vi/' + yv + '/mqdefault.jpg" data-err="ytbg">' : '') + '<span class="ytp"></span><span class="pn">' + esc(x.name) + '</span><span class="pc">' + esc(x.sub) + '</span></button>'; }
  if (style === 'pnav') return '<button class="tile pnav' + (x.on ? ' on' : '') + '" data-i="' + i + '">' + esc(x.name) + '</button>';
  if (style === 'app') { var f = appFind(x), st = window.tizen ? (f ? 'TV\'de yüklü  •  OK ile aç' : 'Yüklü değil') : 'Sitesini açar'; return '<button class="tile plat appt" data-st="background:linear-gradient(135deg,' + x.col + ',#111 85%)" data-i="' + i + '"><span class="pn">' + esc(x.name) + '</span><span class="pc">' + esc(x.sub) + '</span><span class="pc ps">' + st + '</span></button>'; }
  if (style === 'plat' && x.coll === 'arch') return '<button class="tile plat coll carch" data-i="' + i + '"><span class="ci"></span><span class="pn">Klasik Sinema</span><span class="pc">Yasal • Ücretsiz • Reklamsız</span></button>';
  if (style === 'plat' && x.coll) return '<button class="tile plat coll ' + COLL[x.coll].cls + '" data-i="' + i + '"><span class="ci"></span><span class="pn">' + esc(x.name) + '</span><span class="pc">' + x.plat.live.length + ' kanal  •  ' + x.plat.series.length + ' dizi  •  ' + x.plat.movie.length + ' film</span></button>';
  if (style === 'plat' && x.plat && x.plat.box) return '<button class="tile plat fbox" data-i="' + i + '"><span class="pn">TÜM FİLM<br>VE DİZİLER</span><span class="pc">' + x.plat.series.length + ' dizi  •  ' + x.plat.movie.length + ' film</span></button>';
  if (style === 'plat') return '<button class="tile plat" data-i="' + i + '"><span class="pn">' + esc(x.name) + '</span><span class="pc">' + x.plat.series.length + ' dizi  •  ' + x.plat.movie.length + ' film</span></button>';
  if (style === 'top') return '<button class="tile top' + (x.logo ? '' : ' noimg') + '" data-i="' + i + '"><span class="num' + (i >= 9 ? ' n2' : '') + '">' + (i + 1) + '</span>' + (x.logo ? '<img alt="" ' + (i < EAGER ? 'src' : 'data-src') + '="' + esc(devImg(x.logo)) + '" decoding="async" data-err="tile">' : '') + '<span class="tp">' + esc(x.name) + '</span>' + '<span class="nm">' + esc(x.name) + '</span></button>';
  var cls = 'tile' + (style === 'wide' ? ' wide' : style === 'cont' ? ' wide cont' : style === 'big' ? ' big' : '') + (x.logo ? '' : ' noimg');
  var pb = style === 'cont' && x.dur ? '<div class="pb"><i data-st="width:' + Math.round(100 * x.pos / x.dur) + '%"></i></div>' : '';
  return '<button class="' + cls + '" data-i="' + i + '">' + img + (isFav(x) ? '<b class="fv">♥</b>' : '') + (x.k === 'live' && x.arc && x.xc ? '<b class="arcb">⏪</b>' : '') + badgeOf(x) + '<span class="nm">' + esc(x.name) + '</span>' + pb + '</button>';
}
function rowHtml(r, ri) {
  var shown = r.items.slice(0, PER_ROW);
  var more = r.items.length > PER_ROW ? '<button class="tile more' + (r.style !== 'poster' ? ' wide' : '') + '" data-i="' + shown.length + '">Tümünü gör<br>(' + r.items.length + ')</button>' : '';
  return '<div class="brow" data-r="' + ri + '"><h3>' + esc(r.title) + '</h3><button class="ra ral" data-d="L" tabindex="-1">‹</button><button class="ra rar" data-d="R" tabindex="-1">›</button><div class="strip">' + shown.map(function (x, i) { return tileHtml(x, r.style, i); }).join('') + more + '</div></div>';
}
function renderRows(upto) {
  var el = $('#rows'), html = '';
  for (var i = B.rendered; i < Math.min(upto, B.rows.length); i++) html += rowHtml(B.rows[i], i);
  if (html) el.insertAdjacentHTML('beforeend', html);
  B.rendered = Math.max(B.rendered, Math.min(upto, B.rows.length));
}
function pnavFocus() {
  /* platform sekmesi açılınca: varsa ikinci seçim satırına (ör. "Puan seç"), yoksa üst sekmelere; seçili düğmenin üstünde dur */
  var r = B.rows[1] && B.rows[1].style === 'pnav' ? 1 : B.rows[0] && B.rows[0].style === 'pnav' ? 0 : -1; if (r < 0) return false;
  var on = 0; B.rows[r].items.forEach(function (z, i) { if (z.on) on = i; }); B.row = r; B.cols[r] = on;
  if (r === 1) { var on0 = 0; B.rows[0].items.forEach(function (z, i) { if (z.on) on0 = i; }); B.cols[0] = on0; }
  return true;
}
function setTab(t) {
  var heavy = /^p:/.test(t) && !PRC[t] && !(t.split('|')[1] === 'fav') && S.tabNow !== t;
  S.tabNow = null;
  if (heavy && !S.tabWait) {
    S.tabWait = t; $('#hero-t').textContent = t.slice(2).split('|')[0]; $('#hero-m').innerHTML = '<span class="tag">YÜKLENİYOR</span><span>İçerikler hazırlanıyor…</span>'; $('#hero-p').textContent = '';
    var inRows = B.row >= 0; B.tab = t; B.rows = []; B.cols = []; B.row = -1;
    $('#rows').innerHTML = '<div class="rload"><i></i></div>'; $('#rows').style.transform = '';
    setTimeout(function () { var w = S.tabWait; S.tabWait = null; if (w !== t) return; S.tabNow = t; setTab(t); if (inRows && B.rows.length) { if (!pnavFocus()) B.row = 0; updBrowse(); } }, 40); return;
  }
  if (t === 'search') { openGrid('Ara', [], true); return; }
  if (t === 'settings') { show('settings'); focusFirst(); return; }
  if (t === 'prof') { openProfiles(); return; }
  B.tab = t; B.rows = buildRows(t); B.cols = B.rows.map(function () { return 0; }); B.rendered = 0;
  $('#rows').innerHTML = ''; $('#rows').style.transform = '';
  renderRows(5);
  var rw = $('#rows'); rw.classList.remove('anim'); void rw.offsetWidth; rw.classList.add('anim');
  var navT = t.indexOf('p:') === 0 ? 'plat' : t.indexOf('live|') === 0 ? 'live' : /^(doc|spor|kore|arch)$/.test(t) ? 'home' : t;
  document.querySelectorAll('.nv').forEach(function (n) { n.classList.toggle('on', n.dataset.tab === navT); });
  B.row = -1; B.nav = Array.prototype.map.call(document.querySelectorAll('.nv'), function (n) { return n.dataset.tab; }).indexOf(navT);
  if (B.nav < 0) B.nav = 0;
  if (!B.rows.length) heroFor({ name: t === 'fav' ? 'Listen henüz boş' : 'Burada henüz bir şey yok', plot: t === 'fav' ? 'Bir film veya dizinin sayfasında "Listeme ekle"ye bas. Kanallar için Yeşil tuşu kullan.' : '' });
  else heroFor(B.rows[0].items[0]);
  updBrowse();
}
var heroRot = 0;
setInterval(function () {
  if (S.view !== 'browse' || B.row >= 0 || !B.rows.length || document.body.classList.contains('playing')) return;
  var src = B.rows.filter(function (r) { return r.style === 'top' || r.style === 'poster'; })[0]; if (!src) return;
  heroRot = (heroRot + 1) % Math.min(10, src.items.length); heroFor(src.items[heroRot]);
}, 8000);
function openBrowse() { S.stack = []; show('browse', false); setTab('home'); }
function refreshContRow() {
  if (B.tab !== 'home') return;
  var keepRow = B.row; B.rows = buildRows('home'); B.cols = B.rows.map(function (_, i) { return B.cols[i] || 0; }); B.rendered = 0;
  $('#rows').innerHTML = ''; renderRows(Math.max(5, keepRow + 4)); B.row = Math.min(keepRow, B.rows.length - 1);
}
function curItem() {
  if (B.row < 0) return null; var r = B.rows[B.row]; if (!r) return null;
  var c = B.cols[B.row]; return c >= Math.min(r.items.length, PER_ROW) ? { more: true } : r.items[c];
}
function loadImgs(strip, upto) {
  if (!strip) return; var t = strip.children;
  for (var i = 0; i < Math.min(t.length, upto); i++) { var im = t[i].querySelector('img[data-src]'); if (im) { im.src = im.getAttribute('data-src'); im.removeAttribute('data-src'); } }
}
var heroDT = null;
function updBrowse() {
  if (S.focusEl) S.focusEl.classList.remove('focus');
  var navs = document.querySelectorAll('.nv');
  if (B.row < 0) {
    $('#rows').style.transform = 'translateY(0)';
    Array.prototype.forEach.call($('#rows').children, function (r) { r.classList.remove('dim'); r.classList.remove('gone'); });
    S.focusEl = navs[B.nav] || navs[0]; if (S.focusEl) S.focusEl.classList.add('focus');
    return;
  }
  renderRows(B.row + 4);
  var rowEl = $('#rows').children[B.row], strip = rowEl.querySelector('.strip'), tiles = strip.children, c = Math.min(B.cols[B.row], tiles.length - 1);
  B.cols[B.row] = c;
  $('#rows').style.transform = 'translateY(' + (-rowEl.offsetTop) + 'px)';
  Array.prototype.forEach.call($('#rows').children, function (r, i) { r.classList.toggle('dim', i > B.row); r.classList.toggle('gone', i < B.row); });
  var step = tiles.length > 1 ? tiles[1].offsetLeft - tiles[0].offsetLeft : 0;
  strip.style.transform = 'translateX(' + (-Math.max(0, c - 1) * step) + 'px)';
  S.focusEl = tiles[c]; S.focusEl.classList.add('focus');
  loadImgs(strip, c + 10);
  var nr = $('#rows').children[B.row + 1]; if (nr) loadImgs(nr.querySelector('.strip'), 9);
  var x = curItem(); clearTimeout(heroDT);
  if (x && !x.more) heroDT = setTimeout(function () { if (curItem() === x) heroFor(x); }, 160);
}
var heroT = null, heroInfoT = null;
/* ---------- Netflix gibi hareketli tanıtım: kartın üstünde 2,5 sn durunca filmin kendisinden kısa bir bölüm oynar ---------- */
var PV = { t: null, x: null, on: false, end: null, muted: false };
function prevMode() { return store('prev_mode') || DEV.set.prev || 'on'; }
function prevText() { var m = prevMode(); return 'Hareketli tanıtım: ' + (m === 'on' ? 'Açık (sesli)' : m === 'mute' ? 'Açık (sessiz)' : 'Kapalı'); }
function prevOk(x) {
  if (!x || S.view !== 'browse' || prevMode() === 'off' || S.prof === 'x18') return null;
  var f = x.cont ? (findItem(x) || x) : x;
  if (!f || f.k === 'live' || f.k === 'yt' || f.k === 'plat' || f.k === 'pnav' || f.k === 'app' || f.arch) return null;
  if (!(f.k === 'series' && f.sid && !f.ep) && !/^https?:/i.test(f.url || '')) return null;
  if (f.k === 'series' && f.sid && !f.ep) return f;                    /* dizi: tanıtım için ilk bölümden bir sahne açılır */
  if (f.k !== 'movie' && !f.ep) return null;
  if (!AV && !/\.mp4(\?|$)/i.test(f.url)) return null;           /* bilgisayar/telefon tarayıcısı sadece mp4 oynatır */
  if (badSrc(f.url)) return null;
  return f;
}
function prevSched(x) {
  prevStop();
  var f = prevOk(x); if (!f) return;
  PV.x = x; PV.t = setTimeout(function () { if (PV.x === x) prevEp(f, x); }, 2200);
}
/* dizinin tanıtımı: bölüm listesini al, 1. sezonun 2. bölümünden (yoksa 1.) bir sahne oynat */
function prevEp(f, x) {
  if (!(f.k === 'series' && !f.ep)) return prevStart(f, x);
  var go = function () {
    if (PV.x !== x || !f.seasons || !f.seasonKeys || !f.seasonKeys.length) return;
    var L = f.seasons[String(f.seasonKeys[0])] || [], e = L[1] || L[0];
    if (!e || !/^https?:/i.test(e.url || '') || (!AV && !/\.mp4(\?|$)/i.test(e.url)) || badSrc(e.url)) return;
    prevStart(e, x);
  };
  if (f.seasons) return go();
  xtApi('get_series_info', '&series_id=' + f.sid).then(function (info) { try { buildSeasons(f, info); } catch (e) {} go(); }, function () {});
}
function prevStart(f, x) {
  probeSrc(f.url).then(function (r) {
    if (PV.x !== x || S.view !== 'browse' || r === 'bad' || r === 'busy') { if (r === 'bad') markBad(f.url); return; }
    PV.on = true; PV.f = f;
    var mute = prevMode() === 'mute';
    if (AV) {
      try { AV.stop(); AV.close(); } catch (e) {}
      try {
        AV.open(f.url);
        var hr = document.getElementById('hero').getBoundingClientRect(), z = 1;
        AV.setDisplayRect(Math.round(1920 - 1250), 0, 1250, Math.round(hr.height || 640));
        try { AV.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN'); } catch (e) {}
        AV.setListener({ onerror: function () { prevStop(); }, onstreamcompleted: function () { prevStop(); } });
        if (mute) { try { tizen.tvaudiocontrol.setMute(true); PV.muted = true; } catch (e) {} }
        AV.prepareAsync(function () {
          if (!PV.on || PV.f !== f) { try { AV.stop(); AV.close(); } catch (e) {} return; }
          var d = 0; try { d = AV.getDuration(); } catch (e) {}
          var at = d > 0 ? Math.min(Math.round(d * (f.ep ? 0.15 : 0.22)), 25 * 60000) : 0;
          try { if (at) AV.seekTo(at); } catch (e) {}
          AV.play();
          setTimeout(function () { if (PV.on && PV.f === f) { document.body.classList.add('prevon'); document.documentElement.classList.add('prevon'); } }, 700);
        }, function () { prevStop(); });
      } catch (e) { prevStop(); return; }
    } else {
      var v = document.getElementById('pvid');
      if (!v) { v = document.createElement('video'); v.id = 'pvid'; v.setAttribute('playsinline', ''); var h = $('#hero'); h.insertBefore(v, $('#hero-fade')); }
      v.muted = mute; v.src = f.url; v.preload = 'auto';
      v.onloadedmetadata = function () { var d = v.duration || 0; if (d > 60) v.currentTime = Math.min(d * (f.ep ? 0.15 : 0.22), 1500); };
      v.onplaying = function () { if (PV.on && PV.f === f) document.body.classList.add('prevon'); };
      v.onerror = function () { prevStop(); };
      var p = v.play(); if (p && p.catch) p.catch(function () { if (!mute) { v.muted = true; v.play().catch(function () { prevStop(); }); } });
    }
    PV.end = setTimeout(prevStop, 45000);                              /* 45 sn sonra resme geri dön */
  });
}
function prevStop() {
  clearTimeout(PV.t); clearTimeout(PV.end); PV.x = null;
  if (!PV.on) return;
  PV.on = false; PV.f = null;
  document.body.classList.remove('prevon'); document.documentElement.classList.remove('prevon');
  if (AV) { try { AV.stop(); AV.close(); } catch (e) {} }
  var v = document.getElementById('pvid'); if (v) { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {} }
  if (PV.muted) { PV.muted = false; try { tizen.tvaudiocontrol.setMute(false); } catch (e) {} }
}
document.addEventListener('visibilitychange', function () { if (document.hidden) prevStop(); });
function heroFor(x) {
  prevSched(x);
  if (!x) return;
  clearTimeout(heroT); clearTimeout(heroInfoT);
  if (x.k === 'pnav' && x.live) { var g0 = liveGuide(), sb = x.tab.split('|')[1] || '', n0 = !sb ? g0.all.length : sb === 'cats' ? S.cats.live.length : (sb.indexOf('l:') === 0 ? g0.langs[sb.slice(2)] : g0.th[sb] || []).length;
    $('#hero-t').textContent = 'Canlı TV' + (x.name === 'Tümü' ? '' : ' • ' + x.name); $('#hero-m').innerHTML = '<span class="tag">CANLI</span><span>' + n0 + (sb === 'cats' ? ' kategori' : ' kanal') + '</span>';
    $('#hero-p').textContent = isTouch() ? 'Kanala dokun, hemen açılsın.' : 'Türler arasında geçmek için sağ/sol, açmak için OK. Aynı kanalın HD/FHD/SD kopyaları tek kanalda birleşti; biri açılmazsa yedeği kendiliğinden denenir.'; heroImg('', false); return; }
  if (x.k === 'pnav') { var pp = findPlat(x.tab.slice(2).split('|')[0]); $('#hero-t').textContent = (pp ? pp.name : '') + (x.name === 'Ana Sayfa' ? '' : ' • ' + x.name); $('#hero-m').innerHTML = '<span class="tag">PLATFORM</span><span>' + (pp ? pp.series.length + ' dizi  •  ' + pp.movie.length + ' film' : '') + '</span>'; $('#hero-p').textContent = 'Diziler, Filmler, Yeni ve Popüler ve Listem arasında geçmek için sağ/sol, açmak için OK.'; heroImg('', false); return; }
  if (x.k === 'app') { var fa = appFind(x); $('#hero-t').textContent = x.name; $('#hero-m').innerHTML = '<span class="tag">UYGULAMA</span><span>' + esc(x.sub) + '</span>'; $('#hero-p').textContent = window.tizen ? (fa ? 'OK ile TV\'deki ' + x.name + ' uygulaması açılır. Çıkınca Kuz TV\'ye geri dönersin.' : x.name + ' bu TV\'de yüklü değil. TV\'nin uygulama mağazasından yükleyince buradan tek tuşla açılır.') : 'OK ile ' + x.name + ' sitesi tarayıcıda açılır.'; heroImg('', false); return; }
  if (x.k === 'yt') {
    $('#hero-t').textContent = x.name; $('#hero-m').innerHTML = '<span class="tag">' + (x.list ? 'TAM BÖLÜMLER' : 'VİDEO') + '</span><span>' + esc(x.sub || '') + '</span>';
    $('#hero-p').textContent = (window.tizen ? 'OK ile izle (YouTube uygulamasında açılır, Geri ile Kuz TV\'ye dönersin).' : 'OK ile Kuz TV\'de izle.') + (x.vid ? '' : ' Bölüm bitince sıradaki kendiliğinden başlar.'); heroImg(x.vid ? 'https://i.ytimg.com/vi/' + x.vid + '/maxresdefault.jpg' : ytVid(x) ? 'https://i.ytimg.com/vi/' + ytVid(x) + '/hqdefault.jpg' : '', false); return;
  }
  if (x.k === 'plat') {
    var ht0 = $('#hero-txt'); ht0.classList.add('swap'); void ht0.offsetWidth; ht0.classList.remove('swap');
    var pp = x.plat, pick = pp.series.concat(pp.movie).filter(function (y) { return y.backdrop || y.logo; })[0];
    $('#hero-t').textContent = x.name;
    if (x.coll === 'arch') { $('#hero-m').innerHTML = '<span class="tag">INTERNET ARCHIVE</span><span>Yasal • Ücretsiz • Reklamsız</span>'; $('#hero-p').textContent = COLL.arch.desc + ' Açmak için OK\'e bas.'; heroImg('', false); return; }
    $('#hero-m').innerHTML = x.coll ? '<span class="tag">KOLEKSİYON</span><span>' + pp.live.length + ' kanal</span><span>' + pp.series.length + ' dizi</span><span>' + pp.movie.length + ' film</span>'
      : '<span class="tag">PLATFORM</span><span>' + pp.series.length + ' dizi</span><span>' + pp.movie.length + ' film</span>';
    $('#hero-p').textContent = x.coll ? COLL[x.coll].desc + ' Açmak için OK\'e bas.' : (x.plat && x.plat.box ? 'Listendeki bütün film ve diziler tek yerde: yeni eklenenler, İlk 10\'lar, türler, yerli ve yabancı. Açmak için OK\'e bas.' : 'Yalnızca ' + x.name + ' yapımları: dizileri, filmleri ve yeni eklenenleri. Açmak için OK\'e bas.');
    clearTimeout(heroT); heroT = setTimeout(function () { heroImg(pick ? (pick.backdrop || pick.logo) : '', false); }, 220);
    return;
  }
  var ht = $('#hero-txt'); ht.classList.add('swap'); void ht.offsetWidth; ht.classList.remove('swap');
  $('#hero-t').textContent = x.sname || x.name || '';
  var m = [];
  if (x.k === 'live') m.push('<span class="tag">CANLI</span>');
  if (x.k === 'series' || x.ep) m.push('<span class="tag">DİZİ</span>');
  if (x.k === 'movie' && !x.ep) m.push('<span class="tag">FİLM</span>');
  if (x.year) m.push('<span>' + esc(x.year) + '</span>');
  if (x.rating) m.push('<span class="star">★ ' + (+x.rating).toFixed(1) + '</span>');
  if (x.th) m.push('<span>' + (x.no ? 'Kanal ' + x.no + '  •  ' : '') + esc((LV_TH.filter(function (t) { return t[0] === x.th; })[0] || ['', ''])[1]) + (x.alts && x.alts.length ? '  •  ' + (x.alts.length + 1) + ' yayın kaynağı' : '') + '</span>');
  else if (x.cat) m.push('<span>' + esc(x.k === 'live' ? lvCatTitle(x.cat) : x.cat) + '</span>');
  if (x.cont && x.dur) m.push('<span>' + Math.round((x.dur - x.pos) / 60000) + ' dk kaldı</span>');
  $('#hero-m').innerHTML = m.join('');
  var inf = S.info[x.id] || {};
  $('#hero-p').textContent = x.plot || inf.plot || '';
  clearTimeout(heroT);
  heroT = setTimeout(function () { heroImg(x.backdrop || inf.backdrop || x.logo, x.k === 'live'); }, 220);
  clearTimeout(heroInfoT);
  if (x.k === 'movie' && x.vid && !S.info[x.id] && S.cfg.type === 'xtream') {
    heroInfoT = setTimeout(function () {
      movieInfo(x).then(function () { var c = curItem(); if (c && c.id === x.id) heroFor(x); });
    }, 700);
  }
  if (x.k === 'live') {
    heroInfoT = setTimeout(function () {
      epgFor(x).then(function (v) { var c = curItem(); if (v && c && c.id === x.id) $('#hero-p').textContent = epgText(v); });
    }, 450);
  }
}
/* ---------- yayın akışı (EPG) ---------- */
var EPG = {};
function b64(t) { try { return decodeURIComponent(escape(atob(t || ''))); } catch (e) { return t || ''; } }
function hm(ts) { var d = new Date(ts * 1000); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
/* yayın akışı: kanalın HD/FHD/SD kopyalarından hangisinde varsa onu kullan */
function epgTry(x, lim) {
  var ids = (x.eids && x.eids.length ? x.eids : [x.id.slice(1)]).slice(0, 4), i = 0, now = Date.now() / 1000;
  function one() {
    if (i >= ids.length) return Promise.resolve(null);
    var id = ids[i++];
    return xtApi('get_short_epg', '&stream_id=' + id + '&limit=' + lim).then(function (r) {
      var ok = arr(r && r.epg_listings).some(function (e) { return +e.stop_timestamp > now && +e.start_timestamp <= now + 7200; });
      return ok || i >= ids.length ? r : one();
    }, function () { return one(); });
  }
  return one();
}
function epgFor(x) {
  if (!S.cfg || S.cfg.type !== 'xtream' || !x || x.k !== 'live') return Promise.resolve(null);
  var sid = x.id.slice(1), c = EPG[sid];
  if (c && Date.now() - c.t < 300000 && (!c.v || c.v.now.e > Date.now() / 1000)) return Promise.resolve(c.v);
  return epgTry(x, 6).then(function (r) {
    var now = Date.now() / 1000, l = arr(r && r.epg_listings).map(function (e) {
      return { title: b64(e.title), desc: b64(e.description), s: +e.start_timestamp, e: +e.stop_timestamp };
    }).filter(function (e) { return e.e > now && e.title; });
    l.sort(function (a, b) { return a.s - b.s; });
    var ni = -1; for (var q = 0; q < l.length; q++) if (l[q].s <= now) { ni = q; break; }
    var v = ni >= 0 ? { now: l[ni], next: l[ni + 1] || null } : null; EPG[sid] = { t: Date.now(), v: v }; return v;
  }, function () { EPG[sid] = { t: Date.now(), v: null }; return null; });
}
function epgText(v) {
  if (!v) return '';
  return 'Şimdi: ' + v.now.title + '   ' + hm(v.now.s) + ' – ' + hm(v.now.e) + (v.next ? '\nSonra: ' + v.next.title + '   ' + hm(v.next.s) : '') + (v.now.desc ? '\n' + v.now.desc : '');
}
var heroCur = '', heroSide = 0;
function heroImg(u, contain) {
  if ((u || '') === heroCur) return; heroCur = u || '';
  var show = function () {
    heroSide = 1 - heroSide;
    var on = $(heroSide ? '#hero-b' : '#hero-a'), off = $(heroSide ? '#hero-a' : '#hero-b');
    on.style.transition = 'none'; on.classList.remove('on');
    on.style.backgroundImage = u ? 'url("' + u.replace(/"/g, '%22') + '")' : 'none';
    on.style.backgroundSize = contain ? 'contain' : 'cover';
    void on.offsetWidth; on.style.transition = ''; on.classList.add('on'); off.classList.remove('on');
  };
  if (!u) return show();
  var im = new Image(); im.onload = function () { if (heroCur === u) show(); }; im.onerror = function () { if (heroCur === u) { u = ''; show(); } }; im.src = u;
}
function movieInfo(x) {
  if (S.info[x.id]) return Promise.resolve(S.info[x.id]);
  return xtApi('get_vod_info', '&vod_id=' + x.vid).then(function (r) {
    var i = (r && r.info) || {};
    S.info[x.id] = { plot: i.plot || i.description || '', backdrop: arr(i.backdrop_path)[0] || '', year: year(i.releasedate || i.release_date), dur: i.duration || '', genre: i.genre || '', tmdb: i.tmdb_id || i.tmdb || '' };
    S.info[x.id].raw = i;
    if (i.tmdb_id || i.tmdb) x.tmdb = i.tmdb_id || i.tmdb;
    if (!x.year && S.info[x.id].year) x.year = S.info[x.id].year;
    return S.info[x.id];
  }, function () { S.info[x.id] = {}; return {}; });
}
function browseKey(k) {
  if (B.row < 0) {
    var n = document.querySelectorAll('.nv').length;
    if (k === KEY.L) B.nav = Math.max(0, B.nav - 1);
    else if (k === KEY.R) B.nav = Math.min(n - 1, B.nav + 1);
    else if (k === KEY.D) { if (B.rows.length) B.row = 0; }
    else if (k === KEY.OK) { setTab(document.querySelectorAll('.nv')[B.nav].dataset.tab); return; }
    else return false;
    updBrowse(); return true;
  }
  var r = B.rows[B.row], max = Math.min(r.items.length, PER_ROW) + (r.items.length > PER_ROW ? 1 : 0) - 1;
  if (k === KEY.L) { if (B.cols[B.row] > 0) B.cols[B.row]--; }
  else if (k === KEY.R) { if (B.cols[B.row] < max) B.cols[B.row]++; }
  else if (k === KEY.U) B.row--;
  else if (k === KEY.D) { if (B.row < B.rows.length - 1) B.row++; }
  else if (k === KEY.OK) {
    var x = curItem();
    if (x.more) openGrid(r.title, r.items);
    else openItem(x, r.items);
    return true;
  } else if (k === KEY.GREEN || k === KEY.RED || k === 70) {
    var y = curItem(); toggleFav(y);
    var t = S.focusEl, b = t.querySelector('.fv'); if (b) b.remove(); else if (isFav(y)) t.insertAdjacentHTML('afterbegin', '<b class="fv">♥</b>');
    return true;
  } else return false;
  updBrowse(); return true;
}

/* ---------- ızgara (Tümünü gör / Ara) ---------- */
var G = { list: [], shown: 0 };
function openGrid(title, list, search, scope) {
  show('grid'); G.scope = scope || null;
  $('#grid-t').textContent = title;
  G.search = !!search; S.q = '';
  $('#v-grid').classList.toggle('srch', G.search);
  $('#q').classList.toggle('hide', !search); $('#kb').classList.toggle('hide', !search);
  srchInfo('');
  if (search) { buildKb(); qInit(); showQ(); }
  if (search && !list.length) srchSuggest(); else setGrid(list);
  if (search) { if (isTouch()) { setFocus($('#q')); setTimeout(function () { try { $('#q').focus(); } catch (e) {} }, 80); } else setFocus($('#kb .key')); } else focusFirst();
}
function setGrid(list, anim) {
  G.list = list; G.shown = 0; $('#grid').innerHTML = ''; $('#grid-sc').scrollTop = 0;
  if (!list.length && G.search && S.q.trim().length >= 2) $('#grid').innerHTML = '<p class="msg">"' + esc(S.q.trim()) + '" için sonuç yok.<br><small>Türkçe ya da orijinal adını dene, kelimeyi kısalt.</small></p>';
  moreGrid();
  var g = $('#grid'); g.classList.remove('anim'); if (anim !== false) { void g.offsetWidth; g.classList.add('anim'); }
}
function gridImgs() { document.querySelectorAll('#v-grid img[data-src]').forEach(function (im) { im.src = im.getAttribute('data-src'); im.removeAttribute('data-src'); }); }
function moreGrid() {
  var part = G.list.slice(G.shown, G.shown + CHUNK), start = G.shown;
  $('#grid').insertAdjacentHTML('beforeend', part.map(function (x, i) { return tileHtml(x, x.k === 'live' ? 'wide' : 'poster', start + i).replace('class="tile', 'class="f tile'); }).join(''));
  G.shown += part.length; gridImgs();
}
var KEYS = 'A B C Ç D E F G Ğ H I İ J K L M N O Ö P Q R S Ş T U Ü V W X Y Z 1 2 3 4 5 6 7 8 9 0'.split(' ');
function buildKb() {
  if ($('#kb').childNodes.length) return;
  $('#kb').innerHTML = KEYS.map(function (k) { return '<button class="f key" data-k="' + k + '">' + k + '</button>'; }).join('') +
    '<button class="f key w2" data-k=" ">Boşluk</button><button class="f key w2" data-k="DEL">⌫ Sil</button><button class="f key w2" data-k="CLR">Temizle</button>';
  $('#kb').querySelectorAll('.key').forEach(function (b) {
    b.onclick = function () {
      var k = b.dataset.k;
      if (k === 'DEL') S.q = S.q.slice(0, -1); else if (k === 'CLR') S.q = ''; else S.q = (S.q + k).slice(0, 40);
      showQ(); clearTimeout(G.t); G.t = setTimeout(doSearch, 250);
    };
  });
}
/* arama kutusu: telefon/PC/TV kutusunda klavyeyle yazma + yapıştırma; Samsung TV'de ekran klavyesi */
function isTouch() { try { return !window.tizen && window.matchMedia && matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } }
function qInit() {
  var e = $('#q'); if (e._ok) return; e._ok = 1;
  {
    e.classList.add('f');
    if (window.tizen) e.placeholder = 'Harflere bas • ya da buraya gelip OK ile klavyeyi aç';
    var upd = function () { if (S.q === e.value) return; S.q = e.value.slice(0, 60); clearTimeout(G.t); G.t = setTimeout(doSearch, 200); };
    e.addEventListener('input', upd); e.addEventListener('change', upd); e.addEventListener('keyup', upd);
    e.addEventListener('paste', function () { setTimeout(upd, 0); });
    e.addEventListener('focus', function () { setFocus(e); });
  }
}
function showQ() { var e = $('#q'); if (e.value !== S.q) e.value = S.q || ''; e.classList.toggle('ph', !S.q); }
/* Türkçe harf/büyük-küçük/noktalama farkını yok say: "cikolata" = "Çikolata", "notre dame in" = "Notre Dame'ın" */
function foldT(t) {
  return String(t || '').toLocaleLowerCase('tr').replace(/[çÇ]/g, 'c').replace(/ğ/g, 'g').replace(/[ıİi̇]/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/[âàáä]/g, 'a').replace(/[êéèë]/g, 'e').replace(/[îíì]/g, 'i').replace(/[ôóò]/g, 'o').replace(/[ûúù]/g, 'u').replace(/[^a-z0-9]+/g, ' ').trim();
}
/* yazım hatası payı: iki kelime en fazla "lim" harf farklıysa true */
function levLim(a, b, lim) {
  if (a === b) return true; var n = a.length, m = b.length; if (Math.abs(n - m) > lim) return false;
  var prev = [], cur = [], i, j; for (j = 0; j <= m; j++) prev[j] = j;
  for (i = 1; i <= n; i++) { cur = [i]; var best = i;
    for (j = 1; j <= m; j++) { var c = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); cur[j] = c; if (c < best) best = c; }
    if (best > lim) return false; prev = cur; }
  return prev[m] <= lim;
}
function srchAll() { return G.scope ? G.scope.series.concat(G.scope.movie, G.scope.live || []) : S.items.movie.concat(S.items.series, S.items.live); }
function srchInfo(t) { var e = $('#gcount'); if (e) { e.textContent = t || ''; e.classList.toggle('hide', !t); } }
function srchSuggest() {
  var sc = G.scope || { movie: S.items.movie, series: S.items.series };
  var l = uniqT(newest(sc.movie, 40).concat(newest(sc.series, 40))).sort(function (a, b) { return (b.added || 0) - (a.added || 0); }).slice(0, 60);
  srchInfo(l.length ? 'Yeni eklenenler • aramak için yazmaya başla' : ''); setGrid(l, true);
}
function doSearch() {
  var q = foldT(S.q);
  if (q.length < 2) return srchSuggest();
  var words = q.split(' '), qj = q.replace(/ /g, '');
  var all = srchAll();
  var hits = [];
  for (var i = 0; i < all.length; i++) {
    var x = all[i], n = x._f || (x._f = foldT(x.name)), sc = -1;
    if (n.indexOf(q) === 0) sc = 3; else if ((' ' + n).indexOf(' ' + q) >= 0) sc = 2; else if (n.indexOf(q) >= 0) sc = 1;
    else if (words.every(function (w) { return n.indexOf(w) >= 0; })) sc = 0.5;
    else if (qj.length >= 4 && n.replace(/ /g, '').indexOf(qj) >= 0) sc = 0.4;
    if (sc >= 0) hits.push([sc, x]);
  }
  var fuzzy = false;
  if (!hits.length && q.replace(/ /g, '').length >= 4) {
    var seen = {}; hits.forEach(function (h) { seen[h[1].id] = 1; });
    var qw = words.filter(function (w) { return w.length >= 3; });
    for (var j = 0; j < all.length && hits.length < 300; j++) {
      var y = all[j]; if (seen[y.id]) continue;
      var yw = y._fw || (y._fw = (y._f || (y._f = foldT(y.name))).split(' '));
      var ok = qw.length && qw.every(function (w) { var lim = w.length >= 7 ? 2 : 1; return yw.some(function (v) { return Math.abs(v.length - w.length) <= lim && levLim(w, v, lim) || (v.length > w.length && levLim(w, v.slice(0, w.length), lim)); }); });
      if (ok) { hits.push([0.1, y]); fuzzy = true; }
    }
  }
  hits.sort(function (a, b) { return b[0] - a[0] || (b[1].added || 0) - (a[1].added || 0); });
  if (fuzzy && hits.every(function (h) { return h[0] <= 0.1; })) { srchInfo('Tam eşleşme yok • yakın sonuçlar (' + hits.length + ')'); setGrid(hits.slice(0, 300).map(function (h) { return h[1]; }), true); return; }
  srchInfo(hits.length ? hits.length + (hits.length > 300 ? '+' : '') + ' sonuç' + (G.scope ? ' • ' + G.scope.name + ' içinde' : '') : '');
  setGrid(hits.slice(0, 300).map(function (h) { return h[1]; }), true);
}

/* ---------- detay sayfası ---------- */
function openItem(x, list) {
  if (x.k === 'app') return openApp(x);
  if (x.k === 'yt') return openYT(x);
  if (x.k === 'pnav' && x.tab === 'guide') { var gs = B.tab.indexOf('live|') === 0 && S.lvSubList; return openGuide(gs || null, gs ? 'Program rehberi • ' + (S.lvSubName || '') : 'Program rehberi'); }
  if (x.k === 'pnav' && /\|search$/.test(x.tab)) { var sp = findPlat(x.tab.slice(2).split('|')[0]); if (sp) openGrid(sp.name + ' içinde ara', [], true, sp); return; }
  if (x.k === 'pnav') { var ci = B.cols[B.row] || 0, wasRow = B.row; setTab(x.tab); if (B.rows.length) { if (B.rows[1] && B.rows[1].style === 'pnav') pnavFocus(); else { B.row = B.rows.length > 1 ? 1 : 0; B.cols[0] = wasRow === 0 ? ci : B.cols[0]; } updBrowse(); } return; }
  if (x.arch && !x.url) { loading(true); archUrl(x).then(function () { loading(false); openDetail(x); }, function () { loading(false); toast('Bu film şu an açılamıyor'); }); return; }
  if (x.k === 'plat' && x.coll) { setTab(x.coll); if (B.rows.length) { B.row = 0; updBrowse(); } return; }
  if (x.k === 'plat') { platIntro(x.plat || findPlat(x.name), function () { setTab('p:' + x.name); if (B.rows.length) { B.row = 0; updBrowse(); } }); return; }
  if (x.cont) { var full = findItem(x) || x; if (x.ep) return play(full, [full], 0, x.pos); return play(full, [full], 0, x.pos); }
  if (x.k === 'live') { var l = list && list.length ? list.filter(function (y) { return y.k === 'live'; }) : S.byCat.live[x.cat] || [x]; return play(x, l, Math.max(0, l.indexOf(x)), 0); }
  openDetail(x);
}
function findItem(h) { var all = S.items[h.k] || []; for (var i = 0; i < all.length; i++) if (all[i].id === h.id) return all[i]; return null; }
/* dizi bilgisinden sezon/bölüm listesi (detay sayfası ve otomatik sonraki bölüm için) */
function buildSeasons(x, info) {
  var inf = (info && info.info) || {};
  var c = S.cfg, base = c.server + '/series/' + encodeURIComponent(c.user) + '/' + encodeURIComponent(c.pass) + '/';
  var eps = (info && info.episodes) || {}, seasons = Object.keys(eps).sort(function (a, b) { return a - b; });
  x.seasons = {};
  seasons.forEach(function (s) {
        x.seasons[s] = arr(eps[s]).map(function (e) {
          var ei = e.info || {};
          return { k: 'movie', ep: true, sid: x.sid, sname: x.name, season: s, epn: +e.episode_num || 0, tmdb: inf.tmdb || inf.tmdb_id || x.tmdb || '', id: 'e' + e.id, cat: x.cat,
            name: s + '. Sezon ' + e.episode_num + '. Bölüm' + (e.title && !/S\d+E\d+/i.test(e.title) ? ' – ' + e.title : ''),
            title: e.title, plot: ei.plot || '', logo: ei.movie_image || x.logo, dur: ei.duration || '',
            url: base + e.id + '.' + (e.container_extension || 'mp4') };
        });
      });
  x.seasonKeys = seasons; if (x.sid) SERBY[x.sid] = x;
  return seasons;
}
function openDetail(x) {
  S.det = x;
  $('#d-bg').classList.remove('on');
  var vd = $('#v-detail'); vd.classList.add('pre');
  show('detail');
  setTimeout(function () { vd.classList.remove('pre'); }, 40);
  $('#d-sc').scrollTop = 0;
  $('#d-t').textContent = x.name;
  $('#d-p').textContent = x.plot || '';
  $('#d-seasons').innerHTML = ''; $('#d-eps').innerHTML = '';
  setBg(x.backdrop || x.logo);
  detailMeta(x, {});
  detailButtons(x);
  if (S.cfg.type !== 'xtream') return;
  if (x.k === 'movie' && x.vid) movieInfo(x).then(function (i) { if (S.det !== x) return; if (i.plot) $('#d-p').textContent = i.plot; if (i.backdrop) setBg(i.backdrop); detailMeta(x, i); });
  if (x.k === 'series' && x.sid) {
    loading(true);
    xtApi('get_series_info', '&series_id=' + x.sid).then(function (info) {
      loading(false); if (S.det !== x) return;
      var inf = (info && info.info) || {};
      if (inf.plot) $('#d-p').textContent = inf.plot;
      if (arr(inf.backdrop_path)[0]) setBg(arr(inf.backdrop_path)[0]);
      var seasons = buildSeasons(x, info);
      (function () { var L0 = x.seasons[seasons[0]] || [], e0 = L0[0]; if (!e0) return;
        probeSrc(e0.url).then(function (r) { if (r === 'bad' && S.det === x) { var w = document.createElement('div'); w.className = 'badwarn'; w.textContent = '⚠ Bu dizinin bölümleri IPTV sağlayıcında şu an bozuk görünüyor; açılmayabilir. Kuz TV açarken yedek kaynak arar.'; var p = $('#d-p'); if (p && !$('#v-detail .badwarn')) p.parentNode.insertBefore(w, p); } }); })();
      if (!seasons.length) { $('#d-eps').innerHTML = '<p class="msg">Bu dizide bölüm bulunamadı.</p>'; return; }
      detailButtons(x);
      var last = lastEpisode(x), start = last ? last.season : seasons[0];
      $('#d-seasons').innerHTML = seasons.length > 1 ? seasons.map(function (s) { return '<button class="f btn" data-s="' + s + '">' + s + '. Sezon</button>'; }).join('') : '';
      $('#d-seasons').querySelectorAll('button').forEach(function (b) { b.onclick = function () { showSeason(x, b.dataset.s); }; });
      showSeason(x, start, true);
      focusFirst();
    }, function (e) { loading(false); $('#d-eps').innerHTML = '<p class="msg">' + esc(e.message) + '</p>'; });
  }
  focusFirst();
}
function setBg(u) {
  var b = $('#d-bg');
  if (!u) { b.classList.remove('on'); b.style.backgroundImage = 'none'; return; }
  var im = new Image(); im.onload = function () { b.style.transition = 'none'; b.classList.remove('on'); b.style.backgroundImage = 'url("' + u.replace(/"/g, '%22') + '")'; void b.offsetWidth; b.style.transition = ''; b.classList.add('on'); }; im.src = u;
}
function detailMeta(x, i) {
  var m = [];
  m.push('<span class="tag">' + (x.k === 'series' ? 'DİZİ' : 'FİLM') + '</span>');
  if (x.year || i.year) m.push('<span>' + esc(x.year || i.year) + '</span>');
  if (x.rating) m.push('<span class="star">★ ' + (+x.rating).toFixed(1) + '</span>');
  if (i.dur) m.push('<span>' + esc(i.dur) + '</span>');
  if (x.genre || i.genre) m.push('<span>' + esc(x.genre || i.genre) + '</span>'); else if (x.cat) m.push('<span>' + esc(x.cat) + '</span>');
  $('#d-m').innerHTML = m.join('');
}
function lastEpisode(x) {
  if (!x.seasons) return null;
  var h = S.hist.filter(function (y) { return y.sid === x.sid; })[0]; if (!h) return null;
  for (var s in x.seasons) { var l = x.seasons[s]; for (var i = 0; i < l.length; i++) if (l[i].id === h.id) {
    if (h.dur && h.pos >= h.dur * 0.95) { if (l[i + 1]) return l[i + 1]; var ks = Object.keys(x.seasons).sort(function (a, b) { return a - b; }), nx = x.seasons[ks[ks.indexOf(s) + 1]]; return nx ? nx[0] : l[i]; }
    return l[i]; } }
  return null;
}
function detailButtons(x) {
  var b = [], el = $('#d-btns');
  if (x.k === 'movie' || !x.sid) {
    var r = resumePos(x);
    b.push(['play', r ? '▶ Devam et (' + Math.round(((histOf(x).dur || 0) - r) / 60000) + ' dk kaldı)' : '▶ Oynat', 'white']);
    if (r) b.push(['restart', '↺ Baştan başla']);
  } else if (x.seasons) {
    var e = lastEpisode(x);
    b.push(['eplay', e ? '▶ Devam et: ' + e.season + '. Sezon ' + e.name.split('Sezon ')[1].split('.')[0] + '. Bölüm' : '▶ 1. Bölümü oynat', 'white']);
  }
  b.push(['fav', isFav(x) ? '✓ Listemde' : '+ Listeme ekle']);
  el.innerHTML = b.map(function (a) { return '<button class="f btn ' + (a[2] || '') + '" data-a="' + a[0] + '">' + a[1] + '</button>'; }).join('');
  el.querySelectorAll('button').forEach(function (btn) {
    btn.onclick = function () {
      var a = btn.dataset.a;
      if (a === 'play') play(x, [x], 0, resumePos(x));
      else if (a === 'restart') play(x, [x], 0, 0);
      else if (a === 'eplay') { var e = lastEpisode(x) || x.seasons[Object.keys(x.seasons).sort(function (p, q) { return p - q; })[0]][0]; var l = x.seasons[e.season]; play(e, l, l.indexOf(e), resumePos(e)); }
      else if (a === 'fav') { toggleFav(x); btn.textContent = isFav(x) ? '✓ Listemde' : '+ Listeme ekle'; }
    };
  });
}
function showSeason(x, s, keepFocus) {
  var list = x.seasons[s];
  $('#d-seasons').querySelectorAll('button').forEach(function (b) { b.classList.toggle('red', b.dataset.s === String(s)); });
  $('#d-eps').innerHTML = list.map(function (e, i) {
    var h = histOf(e), pb = h && h.dur ? '<div class="pb"><i data-st="width:' + Math.min(100, Math.round(100 * h.pos / h.dur)) + '%"></i></div>' : '';
    return '<button class="f ep" data-i="' + i + '"><img src="' + esc(e.logo || '') + '" data-err="hide"><div><div class="en">' + esc(e.name) + '</div>' +
      (e.plot ? '<div class="ed">' + esc(e.plot) + '</div>' : (e.dur ? '<div class="ed">' + esc(e.dur) + '</div>' : '')) + pb + '</div></button>';
  }).join('');
  $('#d-eps').querySelectorAll('.ep').forEach(function (b) { b.onclick = function () { var e = list[+b.dataset.i]; play(e, list, +b.dataset.i, resumePos(e)); }; });
  if (!keepFocus) setFocus($('#d-eps .ep'));
}

/* ---------- oynatıcı ---------- */
var AV = null, osdTimer = null, tick = null, html5 = $('#vid');
try { if (window.webapis && webapis.avplay) AV = webapis.avplay; } catch (e) { AV = null; }
function stopHp() { if (S.hp) { try { S.hp.destroy(); } catch (e) {} S.hp = null; } }
/* ---------- bozuk kaynak tespiti ---------- */
function badMap() { try { return JSON.parse(localStorage.getItem('badsrc') || '{}'); } catch (e) { return {}; } }
function badSrc(u) { var m = badMap(), t = m[u]; return t && Date.now() - t < 6 * 3600000; }
function markBad(u) { var m = badMap(), now = Date.now(); m[u] = now; Object.keys(m).forEach(function (k) { if (now - m[k] > 86400000) delete m[k]; }); try { localStorage.setItem('badsrc', JSON.stringify(m)); } catch (e) {} }
/* ilk 2 KB'ı ister: video geliyorsa 'ok', sunucu boş sayfa/hata dönüyorsa 'bad', cevap yoksa 'unk' */
function probeSrc(u) {
  return new Promise(function (ok) {
    var done = false, to = setTimeout(function () { if (!done) { done = true; ok('unk'); } }, 7000);
    try {
      fetch(u, { headers: { Range: 'bytes=0-2047' } }).then(function (r) {
        if (done) return; done = true; clearTimeout(to);
        var ct = (r.headers.get('content-type') || '').toLowerCase();
        /* 401/403/429/458/509: hesap aynı anda tek bağlantıya izin veriyor ve hat meşgul — kaynak bozuk değil */
        var busy = /^(401|403|429|458|509)$/.test(String(r.status));
        var bad = !busy && (r.status >= 400 || /text\/html|text\/plain|application\/json/.test(ct));
        try { r.body && r.body.cancel && r.body.cancel(); } catch (e) {}
        ok(busy ? 'busy' : bad ? 'bad' : 'ok');
      }, function () { if (done) return; done = true; clearTimeout(to); ok('unk'); });
    } catch (e) { done = true; clearTimeout(to); ok('unk'); }
  });
}
function normT(n) { return cleanTitle(n).toLocaleLowerCase('tr').replace(/[^a-z0-9çğıöşü]+/g, ''); }
/* aynı film/dizinin katalogdaki başka bir kopyası */
function altSource(x) {
  if (!x.ep) {
    var k = normT(x.name); if (!k) return Promise.resolve(null);
    var c = (S.items.movie || []).filter(function (y) { return y !== x && y.id !== x.id && y.url !== x.url && normT(y.name) === k && !badSrc(y.url); })[0];
    return Promise.resolve(c ? { x: c, list: [c], i: 0 } : null);
  }
  var sk = normT(x.sname), cands = (S.items.series || []).filter(function (s) { return s.sid != x.sid && normT(s.name) === sk; });
  var tryOne = function (i) {
    if (i >= cands.length) return Promise.resolve(null);
    var s = cands[i];
    return xtApi('get_series_info', '&series_id=' + s.sid).then(function (info) {
      buildSeasons(s, info); var L = (s.seasons && s.seasons[String(x.season)]) || [];
      var e = L.filter(function (y) { return y.epn === x.epn && !badSrc(y.url); })[0];
      return e ? { x: e, list: L, i: L.indexOf(e) } : tryOne(i + 1);
    }, function () { return tryOne(i + 1); });
  };
  return tryOne(0);
}
/* hat meşgul: başka cihazda açık ya da önceki yayın sunucuda henüz kapanmadı */
function busyRetry(x) {
  S.busyN = (S.busyN || 0) + 1;
  if (S.busyN > 4) { osd('IPTV hesabın aynı anda tek bağlantıya izin veriyor ve hat dolu. Başka bir cihazda (telefon, bilgisayar) Kuz TV açıksa kapat, sonra tekrar dene.', true); return; }
  osd('Hat meşgul (hesabın tek bağlantılık). Önceki yayın kapanıyor, ' + (S.busyN * 3) + ' sn sonra yeniden deneniyor… (' + S.busyN + '/4)', true);
  var t = times(); clearTimeout(S.rt);
  S.rt = setTimeout(function () { if (S.cur === x && S.view === 'player') { S.probedFail = false; S.busyChk = false; x._pkT = Date.now(); play(x, S.playList, S.playIdx, x.k === 'live' ? 0 : (t.pos || resumePos(x))); } }, S.busyN * 3000);
}
function handleBad(x, list, idx, startMs) {
  markBad(x.url);
  osd('Bu kaynak IPTV sağlayıcında bozuk • yedek kaynak aranıyor…', true);
  altSource(x).then(function (a) {
    if (S.cur !== x || S.view !== 'player') return;
    if (a) { toast('Yedek kaynaktan açılıyor'); a.x._pkT = 0; play(a.x, a.list, a.i, startMs || resumePos(a.x)); return; }
    osd((x.ep ? 'Bu bölüm' : 'Bu film') + ' IPTV sağlayıcının sunucusunda şu an bozuk: video yerine boş sayfa geliyor. Kuz TV bunu onaramaz, sağlayıcı düzeltince açılır. Geri ile çık' + (x.ep && nextEpOf(x) ? ' ya da sağ ok ile sonraki bölümü dene.' : '.'), true);
  });
}
function failPlay(x, why) {
  if (S.cur !== x || S.view !== 'player') return;
  /* desteklenmeyen biçim / bağlantı: önce kaynağı yokla, bozuksa diğer oynatıcıyı boşuna deneme */
  if (x.k !== 'live' && !S.probedFail && /NOT_SUPPORTED|CONNECTION|INVALID|NETWORK/i.test(String(why || ''))) {
    S.probedFail = true;
    probeSrc(x.url).then(function (r) {
      if (S.cur !== x) return;
      if (r === 'bad') return handleBad(x, S.playList, S.playIdx, 0);
      if (r === 'busy') return busyRetry(x);
      failPlay(x, 'retry');
    });
    return;
  }
  if (x.k === 'live' && /CONNECTION|NETWORK/i.test(String(why || '')) && !S.busyChk) {
    S.busyChk = true;
    probeSrc(x.url).then(function (r) { if (S.cur !== x) return; if (r === 'busy') busyRetry(x); else failPlay(x, 'retry'); });
    return;
  }
  S.retry = (S.retry || 0) + 1;
  if (x.k === 'live' && S.retry >= 2 && x.alts && x.alts.length) { x.url = x.alts.shift(); S.retry = 0; osd('Kanalın yedek yayını deneniyor…', true); clearTimeout(S.rt);
    S.rt = setTimeout(function () { if (S.cur === x && S.view === 'player') play(x, S.playList, S.playIdx, 0); }, 600); return; }
  if (AV && !S.useH5 && S.retry >= 2 && !/\.(mkv|avi)(\?|$)/i.test(x.url || '')) { S.useH5 = true; S.retry = 0; osd('Diğer oynatıcı deneniyor…', true); var t0 = times(); clearTimeout(S.rt);
    S.rt = setTimeout(function () { if (S.cur === x && S.view === 'player') play(x, S.playList, S.playIdx, x.k === 'live' ? 0 : t0.pos); }, 800); return; }
  if (S.retry <= 3) {
    osd('Bağlantı koptu, yeniden bağlanılıyor… (' + S.retry + '/3)', true);
    var t = times(); clearTimeout(S.rt);
    S.rt = setTimeout(function () { if (S.cur === x && S.view === 'player') play(x, S.playList, S.playIdx, x.k === 'live' ? 0 : t.pos); }, 2500);
  } else osd('Bu yayın şu an açılmıyor. Başka kanal/film dene ya da Geri ile çık.', true);
}
function play(x, list, idx, startMs) {
  if (PV.on || PV.t) prevStop();
  stallClear();
  if (x !== S.cur) {
    if (S.cur && S.cur.k === 'live' && x.k === 'live') S.prevCh = { x: S.cur, l: S.playList, i: S.playIdx };
    S.ts = null; S.lp = null; S.tsPend = null; S.stallN = 0;
    SUBST.t = '';
    S.endRetry = 0; S.lastPos = startMs || 0; S.lastX = x;
    var pt = S.view === 'browse' || S.stack.some(function (s) { return s.v === 'browse'; }) ? B.tab : '';
    var h0 = histOf(x) || (x.sid && S.hist.filter(function (y) { return y.sid == x.sid; })[0]);
    S.curSrc = /^p:/.test(pt) ? pt.slice(2).split('|')[0] : (h0 && h0.src) || '';
  }
  if (S.cur !== x) { S.retry = 0; S.useH5 = false; S.probedFail = false; S.busyChk = false; S.busyN = 0; S.nextCancel = false; S.nextOn = false; setTimeout(function () { ensureEpList(x); }, 300); }
  document.documentElement.classList.add('playing');
  clearTimeout(S.rt);
  S.cur = x; S.playList = list && list.length ? list : [x]; S.playIdx = idx > -1 ? idx : 0;
  if (S.view !== 'player') show('player');
  document.body.classList.add('playing');
  osd('Yükleniyor…');
  /* film/bölüm: önce kaynağı yokla; sağlayıcıda bozuksa boşuna bekletme, yedeğe geç ya da sebebini söyle */
  if (x.k !== 'live' && !x.arch && /^https?:/i.test(x.url || '') && (!x._pkT || Date.now() - x._pkT > 600000)) {
    var bd = badSrc(x.url);
    if (bd) { x._pkT = Date.now(); return handleBad(x, list, idx, startMs); }
    probeSrc(x.url).then(function (r) {
      if (S.cur !== x || S.view !== 'player') return;
      x._pkT = Date.now();
      if (r === 'bad') handleBad(x, list, idx, startMs);
      else if (r === 'busy') { osd('Önceki yayın kapanıyor…', true); setTimeout(function () { if (S.cur === x && S.view === 'player') play(x, list, idx, startMs); }, 2500); }
      else play(x, list, idx, startMs);
    });
    return;
  }
  if (AV && !S.useH5) {
    $('#vid').classList.remove('on'); stopHp();
    $('#av').classList.add('on');
    try { AV.stop(); AV.close(); } catch (e) {}
    try {
      AV.open(srcUrl(x));
      AV.setDisplayRect(0, 0, 1920, 1080);
      try { AV.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (e) {}
      try { AV.setStreamingProperty('ADAPTIVE_INFO', 'STARTBITRATE=HIGHEST'); } catch (e) {}
      try { AV.setBufferingParam('PLAYER_BUFFER_FOR_PLAY', 'PLAYER_BUFFER_SIZE_IN_SECOND', devBuf(x.k === 'live' ? 6 : 4));
        AV.setBufferingParam('PLAYER_BUFFER_FOR_RESUME', 'PLAYER_BUFFER_SIZE_IN_SECOND', 5); } catch (e) {}
      AV.setListener({
        onbufferingstart: function () { osd('Yükleniyor…', true); stallArm(x); },
        onbufferingcomplete: function () { stallClear(); osd(''); },
        onstreamcompleted: function () { streamEnd(x); },
        onerror: function (t) { failPlay(x, t); },
        onsubtitlechange: function (duration, text) {
          if (XS.cues) return; /* dış altyazı varsa onu kullan */
          var el = $('#subs'), raw = String(text || '').replace(/<[^>]+>/g, ''), show = function (t) { el.innerHTML = subWrap(t); clearTimeout(subT); subT = setTimeout(function () { el.innerHTML = ''; }, +duration || 3000); };
          if (S.trEmb && TRS.on) trText(raw).then(show); else show(raw);
        }
      });
      AV.prepareAsync(function () {
        if (startMs) { try { AV.seekTo(startMs); } catch (e) {} }
        AV.play(); osd(S.retry ? 'Yeniden bağlandı' : startMs ? 'Kaldığın yerden devam ediliyor' : '');
        setTimeout(function () { if (S.cur === x) S.retry = 0; }, 20000);
        if (x.k !== 'live') autoTracks();
        if (x.ep) introAuto(x, startMs);
      }, function () { failPlay(x); });
    } catch (e) { failPlay(x); }
  } else {
    if (AV) { try { AV.stop(); AV.close(); } catch (e) {} $('#av').classList.remove('on'); }
    html5.classList.add('on');
    stopHp();
    var u = srcUrl(x), isHls = /\.m3u8(\?|$)/i.test(u), isTs = !isHls && (/\.ts(\?|$)/i.test(u) || x.k === 'live');
    if (isTs && window.mpegts && mpegts.getFeatureList().mseLivePlayback) {
      var mp = mpegts.createPlayer({ type: 'mpegts', isLive: x.k === 'live', url: u }, { enableWorker: true, enableStashBuffer: true, stashInitialSize: DEV.set.buf ? Math.round(1024 * 1024 * devBuf(6) / 6) : 1024 * 1024, liveBufferLatencyChasing: false, liveSync: false, lazyLoad: false, autoCleanupSourceBuffer: true });
      mp.attachMediaElement(html5); mp.load();
      mp.on(mpegts.Events.ERROR, function () { failPlay(x); });
      S.hp = { destroy: function () { try { mp.pause(); mp.unload(); mp.detachMediaElement(); mp.destroy(); } catch (e) {} } };
    } else if (isHls && window.Hls && Hls.isSupported()) {
      var hl = new Hls(); hl.loadSource(u); hl.attachMedia(html5);
      hl.on(Hls.Events.ERROR, function (ev, d) { if (d && d.fatal) failPlay(x); });
      S.hp = hl;
    } else html5.src = u;
    html5.onwaiting = function () { stallArm(x); };
    html5.onplaying = function () { stallClear(); };
    html5.onloadedmetadata = function () { if (startMs) html5.currentTime = startMs / 1000; if (x.ep) introAuto(x, startMs); };
    html5.onended = function () { streamEnd(x); };
    html5.onerror = function () { failPlay(x); };
    html5.play().catch(function () {});
  }
  clearInterval(tick);
  $('#nextcard').classList.add('hide'); S.nextOn = false;
  tick = setInterval(function () {
    var t = times(); S.tc = (S.tc || 0) + 1; if (!S.stallT && S.tc % 120 === 0) S.stallN = 0; if (t.pos > 0) { if (S.endRetry && t.pos > (S.retryPos || 0) + 120000) S.endRetry = 0; if (t.pos > (S.lastPos || 0) || x !== S.lastX) { S.lastPos = t.pos; S.lastX = x; } } if ((t.dur || x.k === 'live') && S.tc % 5 === 0) saveHist(t.pos, t.dur); updBar();
    var nn = x.ep && !S.nextCancel && t.dur > 600000 ? nextEpOf(x) : null, left = t.dur - t.pos;
    /* jenerik: son 60 sn'de kart çıkar, 15 sn geri sayım sonunda sıradaki bölüm başlar */
    if (nn && left < 60000 && left > 0) {
      if (!S.nextOn) { S.nextOn = true; S.nextAt = Date.now() + 15000; $('#nextcard').classList.remove('hide'); }
      var sec = Math.max(0, Math.ceil((S.nextAt - Date.now()) / 1000));
      $('#next-t').textContent = nn.x.name; var sm = $('#nextcard small'); if (sm) sm.textContent = nn.x.season != x.season ? 'Yeni sezon başlıyor' : 'Sonraki bölüm';
      $('#next-s').innerHTML = '<b class="nc-n">' + sec + '</b> sn  •  Geri: izlemeye devam';
      $('#nextcard').style.setProperty('--p', Math.min(1, 1 - sec / 15));
      if (sec <= 0) goNextEp();
    } else if (S.nextOn) { S.nextOn = false; $('#nextcard').classList.add('hide'); }
  }, 1000);
  if (x.k === 'live') {
    saveHist(0, 0); S.epg = null;
    epgFor(x).then(function (v) { if (S.cur === x) { S.epg = v; osd(''); } });
  }
  $('#subs').innerHTML = ''; closeTracks();
  TRS.off = 0;
  if (x.arch) setTimeout(function () { if (S.cur === x) xsubStart(x); }, 1500); else { xsubStop(); setTimeout(function () { if (S.cur === x) trSubStart(x); }, 1200); }
}
function times() {
  try {
    if (AV) return { pos: AV.getCurrentTime() || 0, dur: AV.getDuration() || 0 };
    return { pos: (html5.currentTime || 0) * 1000, dur: isFinite(html5.duration) ? html5.duration * 1000 : 0 };
  } catch (e) { return { pos: 0, dur: 0 }; }
}
function updBar() {
  var t = times(), live = S.cur && S.cur.k === 'live', p = 0, txt = '';
  if (live && (S.ts && S.ts.x === S.cur || S.lp)) {
    var bh = Math.max(0, srvNow() - watchAt()), e0 = S.epg && S.epg.now, wa = watchAt() / 1000;
    p = e0 && e0.e > e0.s && wa >= e0.s ? Math.max(0, Math.min(1, (wa - e0.s) / (e0.e - e0.s))) : 1;
    txt = (S.lp ? '⏸  ' : '⏪  ') + 'Canlıdan ' + dkTxt(bh) + ' geride';
  } else if (live) {
    var e = S.epg && S.epg.now;
    if (e && e.e > e.s) { p = Math.max(0, Math.min(1, (Date.now() / 1000 - e.s) / (e.e - e.s))); txt = hm(e.s) + ' – ' + hm(e.e); }
    else { p = 1; txt = 'CANLI'; }
  } else { p = t.dur ? Math.min(1, t.pos / t.dur) : 0; txt = t.dur ? fmt(t.pos) + ' / ' + fmt(t.dur) : ''; }
  $('#osd-b').style.transform = 'scaleX(' + p + ')';
  $('#osd-time').textContent = txt;
}
function osd(s, stay) {
  var x = S.cur || {};
  $('#osd-t').textContent = (x.k === 'live' ? (S.playIdx + 1) + '   ' : '') + (x.ep && x.sname ? x.sname + ' — ' + x.name : x.name || '');
  var extra = x.k === 'live'
    ? (S.ts && S.ts.x === x ? 'Sol/Sağ: 1 dk geri/ileri   •   ⏪/⏩: 10 dk   •   Yeşil: canlıya dön'
      : isTouch() ? (S.epg ? 'Şimdi: ' + S.epg.now.title + (S.epg.next ? '   •   Sonra: ' + S.epg.next.title + ' (' + hm(S.epg.next.s) + ')' : '') : 'Ekrana dokun: düğmeleri aç/kapat')
      : (x.arc && x.xc ? 'Sol ok: geri sar   •   Yeşil: programı baştan   •   ' : '') + (S.epg ? 'Şimdi: ' + S.epg.now.title + (S.epg.next ? '   •   Sonra: ' + S.epg.next.title + ' (' + hm(S.epg.next.s) + ')' : '') : 'OK: kanal listesi   •   Yukarı/Aşağı veya numara: kanal değiştir   •   0: önceki kanal'))
    : (x.ep ? 'Sağ/Sol: sar   •   P+ / N: sonraki bölüm   •   P− / P: önceki bölüm   •   Aşağı: ses ve altyazı' : 'Aşağı: ses ve altyazı   •   Sağ/Sol: ileri/geri sar');
  $('#osd-s').textContent = s || extra;
  updBar(); epButtons();
  $('#osd').classList.remove('off'); document.body.classList.add('osdon');
  clearTimeout(osdTimer);
  if (!stay) osdTimer = setTimeout(function () { $('#osd').classList.add('off'); document.body.classList.remove('osdon'); }, 4000);
}
/* ses / altyazı */
var subT = null;
var LANG = { tur: 'Türkçe', tr: 'Türkçe', eng: 'İngilizce', en: 'İngilizce', ger: 'Almanca', deu: 'Almanca', de: 'Almanca', fre: 'Fransızca', fra: 'Fransızca', fr: 'Fransızca',
  ara: 'Arapça', ar: 'Arapça', rus: 'Rusça', ru: 'Rusça', spa: 'İspanyolca', es: 'İspanyolca', ita: 'İtalyanca', it: 'İtalyanca', kor: 'Korece', jpn: 'Japonca', hin: 'Hintçe', und: 'Bilinmiyor' };
function tracks() {
  var out = { a: [], s: [] };
  try {
    arr(AV.getTotalTrackInfo()).forEach(function (t) {
      var ex = {}; try { ex = JSON.parse(t.extra_info || '{}'); } catch (e) {}
      var lg = String(ex.language || ex.track_lang || '').toLowerCase(), item = { idx: t.index, lang: lg, name: LANG[lg] || (lg ? lg.toUpperCase() : 'Parça ' + (t.index + 1)) };
      if (t.type === 'AUDIO') out.a.push(item); else if (t.type === 'TEXT') out.s.push(item);
    });
  } catch (e) {}
  return out;
}
function setSub(idx) {
  try {
    if (idx < 0) { AV.setSilentSubtitle(true); $('#subs').innerHTML = ''; }
    else { AV.setSilentSubtitle(false); AV.setSelectTrack('TEXT', idx); }
  } catch (e) {}
  S.subIdx = idx;
}
function autoTracks() {
  S.audIdx = null; S.subIdx = -1;
  try { AV.setSilentSubtitle(true); } catch (e) {}
  setTimeout(function () {
    var t = tracks(), tr = function (x) { return x.lang === 'tur' || x.lang === 'tr'; };
    var ta = t.a.filter(tr)[0], ts = t.s.filter(tr)[0];
    S.trEmb = false;
    /* bu dizide daha önce ses/altyazı seçildiyse aynısını uygula */
    var pf = trkPref(); if (pf && (pf.a || pf.s)) {
      var pa = pf.a && t.a.filter(function (y) { return y.lang === pf.a; })[0];
      if (pa) { try { AV.setSelectTrack('AUDIO', pa.idx); S.audIdx = pa.idx; } catch (e) {} }
      if (pf.s === 'off') { if (pa || !ta) return; }
      else if (pf.s) { var ps = t.s.filter(function (y) { return y.lang === pf.s; })[0]; if (ps) { setSub(ps.idx); osd('Bu dizide seçtiğin altyazı açıldı (' + ps.name + ')'); return; } }
      if (pa) return;
    }
    if (ta) { try { AV.setSelectTrack('AUDIO', ta.idx); S.audIdx = ta.idx; } catch (e) {} }
    else if (ts) { setSub(ts.idx); osd('Türkçe altyazı açıldı'); }
    else if (TRS.on && t.s.length && !XS.cues) {
      var en = t.s.filter(function (x) { return /^(en|eng)$/.test(x.lang); })[0] || t.s[0];
      S.trEmb = true; setSub(en.idx); osd('Altyazı otomatik Türkçeye çevriliyor');
    }
  }, 1500);
}
var TK = { col: 0, row: 0, t: null };
function openTracks() {
  if (!AV) { osd('T: Türkçe altyazı aç/kapat   •   [ ve ]: altyazıyı 0,5 sn kaydır'); return; }
  TK.t = tracks(); TK.col = 0; TK.row = 0;
  S.trkOpen = true; $('#trk').classList.remove('hide'); renderTracks();
}
function renderTracks() {
  var a = TK.t.a, sb = [{ idx: -1, name: 'Kapalı' }].concat(TK.t.s).concat([{ idx: 'tr', name: 'Türkçe çeviri: ' + (TRS.on ? 'Açık' : 'Kapalı') }].concat(SUBST.t && TRS.on ? [{ idx: 'i', name: 'ⓘ ' + SUBST.t }] : []).concat([{ idx: 'g', name: 'Ekran testi: Kuz TV katmanını 15 sn gizle' }, { idx: 'f', name: 'Altyazıyı yeniden ara' }, { idx: 'm', name: 'Altyazı 0,5 sn erken' }, { idx: 'p', name: 'Altyazı 0,5 sn geç' }]));
  if (!a.length) a = [{ idx: null, name: 'Varsayılan' }];
  function col(list, c, cur) {
    return list.map(function (x, i) { return '<div class="ti' + (TK.col === c && TK.row === i ? ' focus' : '') + (x.idx === cur ? ' on' : '') + '">' + esc(x.name) + '</div>'; }).join('');
  }
  $('#trk-a').innerHTML = col(a, 0, S.audIdx == null ? a[0].idx : S.audIdx);
  $('#trk-s').innerHTML = col(sb, 1, S.subIdx == null ? -1 : S.subIdx);
  TK.lists = [a, sb];
}
function trackKey(k) {
  var L = TK.lists[TK.col];
  if (k === KEY.U) TK.row = Math.max(0, TK.row - 1);
  else if (k === KEY.D) TK.row = Math.min(L.length - 1, TK.row + 1);
  else if (k === KEY.L || k === KEY.R) { TK.col = k === KEY.L ? 0 : 1; TK.row = Math.min(TK.row, TK.lists[TK.col].length - 1); }
  else if (k === KEY.OK) {
    var x = L[TK.row];
    if (TK.col === 0 && x.idx != null) { try { AV.setSelectTrack('AUDIO', x.idx); S.audIdx = x.idx; } catch (e) {} trkSave('a', x.lang); }
    if (TK.col === 1 && (x.idx === -1 || typeof x.idx === 'number')) trkSave('s', x.idx === -1 ? 'off' : x.lang);
    if (TK.col === 1) { if (x.idx === 'i') return; if (x.idx === 'g') { closeTracks(); ghostTest(); return; } if (x.idx === 'f') { try { localStorage.removeItem('sub_' + S.cur.id); } catch (e) {} XS.cues = null; $('#subs').innerHTML = ''; if (!TRS.on) { TRS.on = true; store('trsub_on', true); } trSubStart(S.cur, true); } else if (x.idx === 'tr') trToggle(); else if (x.idx === 'm') trShift(-500); else if (x.idx === 'p') trShift(500); else setSub(x.idx); }
  } else { closeTracks(); return; }
  renderTracks();
}
function closeTracks() { S.trkOpen = false; $('#trk').classList.add('hide'); }

/* kanal listesi ve numarayla geçiş */
function openCh() { S.chScrolled = false; S.chOpen = true; S.chSel = S.playIdx; $('#chlist').classList.remove('hide'); renderCh(); $('#osd').classList.add('off'); document.body.classList.remove('osdon'); }
function closeCh() { S.chOpen = false; $('#chlist').classList.add('hide'); }
function renderCh() {
  var L = S.playList, n = L.length, sel = S.chSel, tch = isTouch(), win = tch ? 300 : 11, st = Math.max(0, Math.min(sel - (tch ? 20 : 5), n - win)), h = '';
  for (var i = st; i < Math.min(n, st + win); i++) {
    var x = L[i];
    h += '<div class="ch' + (i === sel ? ' focus' : '') + (i === S.playIdx ? ' cur' : '') + '" data-i="' + i + '"><span class="no">' + (i + 1) + '</span>' +
      (x.logo ? '<img src="' + esc(x.logo) + '" data-err="hide">' : '<i class="noimg"></i>') + '<span class="cn">' + esc(x.k === 'live' ? lvClean(x.name) : x.name) + '</span>' + (x.arc && x.xc ? '<b class="charc">⏪</b>' : '') + '</div>';
  }
  $('#ch-items').innerHTML = h;
  if (tch) { var fo = document.querySelector('#ch-items .ch.focus'); if (fo && !S.chScrolled) { S.chScrolled = true; try { fo.scrollIntoView({ block: 'center' }); } catch (e) {} } }
  var fx = L[sel], fe = document.querySelector('#ch-items .ch.focus');
  if (fx && fe && fx.k === 'live') {
    clearTimeout(S.chEpgT);
    S.chEpgT = setTimeout(function () {
      epgFor(fx).then(function (v) {
        if (!v || !v.now || S.chSel !== sel || !S.chOpen) return;
        var e2 = document.querySelector('#ch-items .ch.focus'); if (!e2 || e2.querySelector('.cepg')) return;
        e2.insertAdjacentHTML('beforeend', '<span class="cepg">Şimdi: ' + esc(v.now.title) + (v.next ? '  •  Sonra ' + hm(v.next.s) + ': ' + esc(v.next.title) : '') + '</span>');
      });
    }, 350);
  }
  $('#ch-title').textContent = (S.playList[0] && S.playList[0].th ? (LV_TH.filter(function (t) { return t[0] === S.playList[0].th; })[0] || ['', 'Kanallar'])[1] : S.playList[0] && lvCatTitle(S.playList[0].cat)) || 'Kanallar';
}
function chKey(k) {
  var n = S.playList.length;
  if (k === KEY.U || k === KEY.CHUP) S.chSel = (S.chSel - 1 + n) % n;
  else if (k === KEY.D || k === KEY.CHDN) S.chSel = (S.chSel + 1) % n;
  else if (k === KEY.OK) { closeCh(); if (S.chSel !== S.playIdx) play(S.playList[S.chSel], S.playList, S.chSel, 0); return; }
  else { closeCh(); return; }
  renderCh();
}
var numT = null;
function numKey(d) {
  S.numBuf = ((S.numBuf || '') + d).slice(-4);
  var el = $('#chnum'); el.textContent = S.numBuf; el.classList.remove('hide');
  clearTimeout(numT);
  numT = setTimeout(function () {
    var n = parseInt(S.numBuf, 10); S.numBuf = ''; el.classList.add('hide');
    if (n === 0) { prevChannel(); return; }
    if (n >= 1 && n <= S.playList.length) play(S.playList[n - 1], S.playList, n - 1, 0);
    else toast('Bu listede ' + S.playList.length + ' kanal var');
  }, 1400);
}
function togglePause() {
  try {
    if (AV) { if (AV.getState() === 'PLAYING') { AV.pause(); osd('⏸ Duraklatıldı', true); } else { AV.play(); osd(''); } }
    else { if (html5.paused) { html5.play(); osd(''); } else { html5.pause(); osd('⏸ Duraklatıldı', true); } }
  } catch (e) {}
}

/* ---------- takılma koruması: yayın uzun süre beklerse kendiliğinden yeniden bağlan ---------- */
function stallClear() { clearTimeout(S.stallT); S.stallT = null; }
function stallArm(x) {
  if (S.stallT) return;
  S.stallT = setTimeout(function () {
    S.stallT = null;
    if (S.cur !== x || S.view !== 'player' || S.lp || PZ.on) return;
    try { if (AV ? AV.getState() === 'PAUSED' : html5.paused && html5.readyState > 2) return; } catch (e) {}
    S.stallN = (S.stallN || 0) + 1;
    if (S.stallN > 4) { osd('Yayın sürekli takılıyor: internet bağlantını ya da başka kanalı dene.', true); return; }
    var t = times();
    osd('Yayın takıldı, yeniden bağlanılıyor…', true);
    play(x, S.playList, S.playIdx, x.k === 'live' ? 0 : Math.max(0, (t.pos || S.lastPos || 0) - 3000));
  }, x.k === 'live' ? 12000 : 20000);
}
/* ---------- CANLI GERİ SARMA (IPTV sağlayıcının arşivi / catch-up) ----------
   Arşivi olan kanallarda canlı yayın geri sarılır, duraklatılır, program baştan izlenir.
   Sunucu saati ve saat dilimi Xtream bilgisinden alınır. */
function srvClock(si) {
  if (!si) return;
  var ts = +si.timestamp_now, m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(String(si.time_now || ''));
  if (!ts) return;
  var o = { skew: ts * 1000 - Date.now(), tz: m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - ts * 1000 : null };
  if (o.tz != null) o.tz = Math.round(o.tz / 900000) * 900000;
  S.srv = o; try { store('kz_srv', o); } catch (e) {}
}
function srvInfo() { if (!S.srv) { try { S.srv = store('kz_srv') || null; } catch (e) {} } return S.srv || { skew: 0, tz: null }; }
function srvNow() { return Date.now() + (srvInfo().skew || 0); }
function watchAt() {
  if (S.lp) return S.lp.at;
  if (S.ts && S.ts.x === S.cur) return S.ts.at + (Date.now() - S.ts.t0);
  return srvNow();
}
function dkTxt(ms) { var m = Math.round(ms / 60000); if (m < 60) return m + ' dk'; return Math.floor(m / 60) + ' sa ' + (m % 60) + ' dk'; }
function tsUrl(x, at) {
  var c = x.xc, inf = srvInfo(), tz = inf.tz != null ? inf.tz : -new Date().getTimezoneOffset() * 60000;
  var d = new Date(at + tz), z = function (n) { return ('0' + n).slice(-2); };
  var start = d.getUTCFullYear() + '-' + z(d.getUTCMonth() + 1) + '-' + z(d.getUTCDate()) + ':' + z(d.getUTCHours()) + '-' + z(d.getUTCMinutes());
  var dur = Math.max(1, Math.floor((srvNow() - at) / 60000));
  return c.b + '/timeshift/' + c.u + '/' + c.p + '/' + dur + '/' + start + '/' + c.id + '.ts';
}
function srcUrl(x) {
  if (x && x.k === 'live' && x.xc && S.ts && S.ts.x === x) {
    var at = Math.floor(S.ts.at / 60000) * 60000;     /* sunucu dakika başından başlatır */
    S.ts.at = at; S.ts.t0 = Date.now();
    return tsUrl(x, at);
  }
  return x.url;
}
function tsLive() {
  var x = S.cur; if (!x) return;
  S.ts = null; S.lp = null; S.tsPend = null; clearTimeout(S.tsT);
  osd('Canlı yayına dönülüyor…', true); play(x, S.playList, S.playIdx, 0);
}
function arcList(l) { return (l || []).filter(function (y) { return y.k === 'live' && y.arc && y.xc; }); }
function noArc() {
  var n = arcList((S.full || S).items.live).length;
  osd(n ? 'Bu kanalda geri sarma yok. Geri sarılabilen ' + n + ' kanal var: Canlı TV › “⏪ Geri sarılabilen kanallar”.' : 'IPTV sağlayıcın hiçbir kanal için arşiv tutmuyor, bu yüzden geri sarma yapılamıyor.');
}
function liveSeek(sec) {
  var x = S.cur; if (!x || x.k !== 'live') return;
  if (!x.arc || !x.xc) { noArc(); return; }
  var max = x.arc * 86400000 - 120000;
  if (S.tsPend == null) S.tsPend = srvNow() - watchAt();
  S.tsPend = Math.max(0, Math.min(max, S.tsPend - sec * 1000));
  var go = S.tsPend;
  $('#osd-s').textContent = go < 60000 ? '⏩  Canlı yayın' : (sec < 0 ? '⏪  ' : '⏩  ') + 'Canlıdan ' + dkTxt(go) + ' geride';
  $('#osd').classList.remove('off'); document.body.classList.add('osdon'); clearTimeout(osdTimer);
  clearTimeout(S.tsT);
  S.tsT = setTimeout(function () {
    S.tsPend = null; if (S.cur !== x || S.view !== 'player') return;
    if (go < 60000) { if (S.ts || S.lp) tsLive(); else osd('Zaten canlı yayındasın'); return; }
    S.lp = null; S.ts = { x: x, at: srvNow() - go, t0: Date.now() };
    osd('Arşivden açılıyor…', true); play(x, S.playList, S.playIdx, 0);
  }, 900);
}
/* Yeşil tuş: canlıdaysa programı baştan izle, geri sarılmışsa canlıya dön */
function liveGreen() {
  var x = S.cur; if (!x || x.k !== 'live') return;
  if ((S.ts && S.ts.x === x) || S.lp) { tsLive(); return; }
  if (!x.arc || !x.xc) { noArc(); return; }
  var e = S.epg && S.epg.now;
  if (!e || !e.s) { osd('Programın başlangıç saati bilinmiyor. Sol ok ile geri sarabilirsin.'); return; }
  var go = srvNow() - e.s * 1000;
  if (go < 60000) { osd('Program yeni başladı'); return; }
  go = Math.min(go, x.arc * 86400000 - 120000);
  S.ts = { x: x, at: srvNow() - go, t0: Date.now() };
  osd('“' + e.title + '” baştan açılıyor…', true); play(x, S.playList, S.playIdx, 0);
}
/* fare ile ilerleme çubuğuna tıklayınca oraya atla */
function seekTo(e) {
  var bar = $('#osd .bar'), r = bar.getBoundingClientRect(), t = times(); if (!t.dur || r.width <= 0) return;
  var f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), target = f * t.dur;
  try { if (AV) AV.seekTo(Math.floor(target)); else html5.currentTime = target / 1000; } catch (er) {
    try { var d = (target - t.pos) / 1000; if (d > 0) AV.jumpForward(d * 1000); else AV.jumpBackward(-d * 1000); } catch (er2) {} }
  var m = Math.floor(target / 60000), s = Math.floor(target / 1000) % 60; osd('↦ ' + m + ':' + (s < 10 ? '0' : '') + s);
}
function seek(sec) {
  if (!S.cur || S.cur.k === 'live') return;
  if (S.cur.ep && S.introFrom == null && sec > 0) { var t0 = times(); if (t0.pos < 120000) S.introFrom = Math.max(0, t0.pos - 3000); }
  try { if (AV) { if (sec > 0) AV.jumpForward(sec * 1000); else AV.jumpBackward(-sec * 1000); } else html5.currentTime += sec; } catch (e) {}
  osd((sec > 0 ? '» +' : '« ') + sec + ' sn');
  introLearn();
}
/* ---- dizi hafızası: ses/altyazı tercihi ve jenerik (giriş) atlama noktası, dizi başına ---- */
function trkPref() { var x = S.cur; return x && x.sid ? (store('trk_' + x.sid) || null) : null; }
function trkSave(k, v) { var x = S.cur; if (!x || !x.sid || !v) return; var p = store('trk_' + x.sid) || {}; p[k] = v; store('trk_' + x.sid, p); }
function introLearn() {
  var x = S.cur; if (!x || !x.ep || !x.sid) return;
  clearTimeout(S.introT);
  S.introT = setTimeout(function () {
    if (S.cur !== x) return;
    var t = times(); if (S.introFrom == null) return;
    /* bölümün ilk 8 dakikasında, baştan başlayıp 40 sn ile 4 dk arası ileri sarıldıysa: bu dizinin jeneriği burada bitiyor */
    var from = S.introFrom, to = t.pos;
    if (from < 120000 && to > from + 30000 && to < 480000 && to - from < 240000) { store('intro_' + x.sid, { from: from, to: to }); osd('Kuz TV bunu öğrendi: bu dizinin sonraki bölümlerinde jenerik kendiliğinden atlanacak'); }
    S.introFrom = null;
  }, 3500);
}
function introAuto(x, startMs) {
  S.introFrom = null;
  var it = x.sid && store('intro_' + x.sid); if (!it || (startMs || 0) > it.to) return;
  var wait = Math.max(0, it.from - (startMs || 0));
  clearTimeout(S.introA);
  S.introA = setTimeout(function () {
    if (S.cur !== x || S.view !== 'player') return;
    var t = times(); if (t.pos > it.to || t.pos < it.from - 5000) return;
    S.introSkip = { x: x, to: it.to, at: Date.now() };
    osd('Jenerik atlanıyor…   (Geri: atlama, 3 sn)', true);
    S.introA = setTimeout(function () {
      if (!S.introSkip || S.cur !== x) return; S.introSkip = null;
      try { if (AV) AV.seekTo(it.to); else html5.currentTime = it.to / 1000; } catch (e) {}
      osd('Jenerik atlandı');
    }, 3000);
  }, wait + 500);
}
/* dizide bölüm atla: d=1 sonraki, d=-1 önceki */
function epJump(d) {
  if (!S.cur || !S.cur.ep) { osd(d > 0 ? 'Bu bir dizi bölümü değil' : ''); return; }
  var t = times(); if (d > 0 && t.dur) saveHist(t.dur, t.dur); else if (t.dur) saveHist(t.pos, t.dur);
  if (!next(d)) osd(d > 0 ? 'Bu son bölüm' : 'Bu ilk bölüm');
}
function epButtons() {
  var lnv = $('#livenav'); if (lnv) { var lv0 = S.cur && S.cur.k === 'live', lc = lv0 && S.cur.arc && S.cur.xc; lnv.classList.toggle('hide', !lv0); lnv.classList.toggle('noarc', !lc); var pb = $('#ln-prev'); if (pb) pb.disabled = !S.prevCh; if (lc) { var lv = $('#ln-g'); if (lv) lv.textContent = S.ts && S.ts.x === S.cur || S.lp ? 'Canlıya dön' : 'Programı baştan'; } }
  var b = $('#epnav'); if (!b) return;
  var ep = S.cur && S.cur.ep, L = S.playList || [], i = S.playIdx;
  b.classList.toggle('hide', !ep);
  if (!ep) return;
  $('#ep-prev').disabled = !(i > 0); $('#ep-next').disabled = !(i < L.length - 1);
  var nx = L[i + 1]; $('#ep-next').textContent = nx ? 'Sonraki bölüm  ›' : 'Son bölüm';
}
/* Sunucu bağlantıyı kesince TV bunu "bitti" diye bildirir: gerçekten sona gelmediyse kaldığı yerden yeniden bağlan */
function streamEnd(x) {
  if (S.cur !== x || S.view !== 'player') return;
  var t = times(), live = x.k === 'live', nearEnd = t.dur > 0 && t.pos >= t.dur - 150000;
  if (live && S.ts && S.ts.x === x) {
    if (srvNow() - watchAt() < 90000) { tsLive(); return; }
    if (Date.now() - S.ts.t0 > 20000) S.endRetry = 0;
  }
  if (live || !nearEnd) {
    S.endRetry = (S.endRetry || 0) + 1;
    if (S.endRetry <= 5) {
      var at = live ? 0 : Math.max(0, (t.pos || S.lastPos || 0) - 5000); S.retryPos = at;
      osd('Bağlantı kesildi, kaldığı yerden devam ediliyor… (' + S.endRetry + '/5)', true); clearTimeout(S.rt);
      S.rt = setTimeout(function () { if (S.cur === x && S.view === 'player') play(x, S.playList, S.playIdx, at); }, 1500);
      return;
    }
    osd('Yayın sunucusu bağlantıyı kesiyor. Biraz sonra tekrar dene; başka bir cihazda aynı hesapla izleniyorsa onu kapat.', true); return;
  }
  saveHist(t.dur, t.dur);
  if (x.ep && !S.nextCancel && goNextEp()) return;       /* dizide sıradaki bölüm (sezon geçişi dahil) */
  osd(x.ep ? 'Dizinin son bölümü bitti' : 'Film bitti', true);
  setTimeout(function () { if (S.cur === x && S.view === 'player') back(); }, 2500);
}
/* sıradaki bölüm: aynı sezonda yoksa sonraki sezonun ilk bölümü */
var SERBY = {};
function seriesOf(x) {
  if (!x || !x.sid) return null;
  if (SERBY[x.sid] && SERBY[x.sid].seasons) return SERBY[x.sid];
  var L = S.items.series || [], first = null;
  for (var i = 0; i < L.length; i++) if (L[i].sid == x.sid) { if (L[i].seasons) return (SERBY[x.sid] = L[i]); if (!first) first = L[i]; }
  return SERBY[x.sid] || first;
}
function nextEpOf(x) {
  if (!x || !x.ep) return null;
  var nx = S.playList[S.playIdx + 1]; if (nx && nx.ep) return { x: nx, list: S.playList, i: S.playIdx + 1 };
  var sr = seriesOf(x); if (!sr || !sr.seasons || !sr.seasonKeys) return null;
  var k = sr.seasonKeys.indexOf(String(x.season)); var ns = k >= 0 ? sr.seasonKeys[k + 1] : null;
  if (ns && sr.seasons[ns] && sr.seasons[ns].length) return { x: sr.seasons[ns][0], list: sr.seasons[ns], i: 0 };
  return null;
}
/* "Kaldığın yerden" ile tek bölüm açıldıysa bölüm listesini arkada yükle */
function ensureEpList(x) {
  if (!x || !x.ep || !x.sid) return;
  var sr = seriesOf(x) || (SERBY[x.sid] = { sid: x.sid, name: x.sname, cat: x.cat, logo: x.logo });
  var fill = function () {
    if (S.cur !== x || !sr.seasons) return;
    var L = sr.seasons[String(x.season)] || [], idx = -1;
    for (var i = 0; i < L.length; i++) if (L[i].id === x.id) { idx = i; break; }
    if (idx >= 0 && S.playList.length <= 1) { L[idx] = x; S.playList = L; S.playIdx = idx; }
  };
  if (sr.seasons) return fill();
  xtApi('get_series_info', '&series_id=' + x.sid).then(function (info) { buildSeasons(sr, info); fill(); }, function () {});
}
function goNextEp() {
  var n = nextEpOf(S.cur); if (!n) return false;
  var t0 = times(); if (t0.dur) saveHist(t0.dur, t0.dur);
  S.nextCancel = false; n.x._pkT = Date.now(); play(n.x, n.list, n.i, resumePos(n.x)); return true;
}
function next(d) {
  var i = S.playIdx + d;
  if (i < 0 || i >= S.playList.length) return false;
  var x = S.playList[i]; play(x, S.playList, i, resumePos(x)); return true;
}
function prevChannel() {
  var p = S.prevCh; if (!p || !p.x) { osd('Önceki kanal yok'); return; }
  toast('↺ ' + lvClean(p.x.name)); play(p.x, p.l, p.i, 0);
}
function stopPlay() {
  S.ts = null; S.lp = null; S.tsPend = null; clearTimeout(S.tsT); stallClear();
  pzClose(true); skipHide(); clearInterval(S.introA);
  var t = times(); if (S.cur && S.cur.k !== 'live' && t.dur) saveHist(t.pos, t.dur);
  clearInterval(tick); clearTimeout(S.rt);
  try { if (AV) { AV.stop(); AV.close(); } } catch (e) {}
  stopHp(); html5.pause(); html5.removeAttribute('src'); try { html5.load(); } catch (e) {}
  $('#av').classList.remove('on'); html5.classList.remove('on'); $('#nextcard').classList.add('hide'); S.nextOn = false;
  xsubStop(); closeCh(); closeTracks(); $('#subs').innerHTML = ''; $('#chnum').classList.add('hide');
  document.body.classList.remove('playing'); document.documentElement.classList.remove('playing');
  if (S.stack.length && S.stack[S.stack.length - 1].v === 'detail' && S.det) { detailButtons(S.det); if (S.det.seasons) { detailEpText(S.det); var cs = $('#d-seasons .red'); if (cs) showSeason(S.det, cs.dataset.s, true); } }
}

/* ---------- genel kumanda gezintisi (giriş, ızgara, detay, ayarlar) ---------- */
function visible(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.closest('.hide'); }
function focusables() { return Array.prototype.filter.call($('#v-' + S.view).querySelectorAll('.f'), visible); }
function setFocus(e) {
  if (!e) return;
  if (S.focusEl) S.focusEl.classList.remove('focus');
  S.focusEl = e; e.classList.add('focus');
  var box = e.closest('.scroll');
  if (box) {
    var top = 0, n = e; while (n && n !== box) { top += n.offsetTop; n = n.offsetParent; }
    if (top - 40 < box.scrollTop) box.scrollTop = Math.max(0, top - 40);
    else if (top + e.offsetHeight + 40 > box.scrollTop + box.clientHeight) box.scrollTop = top + e.offsetHeight - box.clientHeight + 40;
  }
  if (S.view === 'grid' && e.dataset.i && +e.dataset.i > G.shown - 14 && G.shown < G.list.length) moreGrid();
}
function focusFirst() { var f = focusables(); if (f.length) setFocus(f[0]); }
function move(dir) {
  var cur = S.focusEl; if (!cur || !visible(cur) || focusables().indexOf(cur) < 0) return focusFirst();
  var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, best = null, bs = 1e9;
  focusables().forEach(function (e) {
    if (e === cur) return;
    var b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay, p, s;
    if (dir === 'L') { p = -dx; s = Math.abs(dy); } else if (dir === 'R') { p = dx; s = Math.abs(dy); }
    else if (dir === 'U') { p = -dy; s = Math.abs(dx); } else { p = dy; s = Math.abs(dx); }
    if (p <= 4) return;
    var sc = p + s * 3; if (sc < bs) { bs = sc; best = e; }
  });
  if (best) setFocus(best);
}

var lastArrow = 0;
function onKey(ev) {
  var k = ev.keyCode;
  if (S.view === 'yt') { ev.preventDefault(); if (k === 404) ytApp(S.ytCur); else if (k === 10009 || k === 8 || k === 27 || k === 461) back(); return; }
  if (k >= 37 && k <= 40 && S.view !== 'player') { var now = Date.now(); if (now - lastArrow < 85) { ev.preventDefault(); return; } lastArrow = now; }
  if (S.view === 'player') {
    if (S.chOpen) { chKey(k); ev.preventDefault(); return; }
    if (S.trkOpen) { trackKey(k); ev.preventDefault(); return; }
    var live = S.cur && S.cur.k === 'live';
    if ((k === KEY.BACK || k === KEY.ESC || k === 8) && S.introSkip) { S.introSkip = null; clearTimeout(S.introA); osd('Jenerik oynuyor'); ev.preventDefault(); return; }
    if ((k === KEY.BACK || k === KEY.ESC || k === 8) && S.nextOn) { S.nextCancel = true; S.nextOn = false; $('#nextcard').classList.add('hide'); osd('İzlemeye devam'); }
    else if (k === KEY.BACK || k === KEY.ESC || k === 8 || k === KEY.STOP) back();
    else if (live && k >= 48 && k <= 57) numKey(String(k - 48));
    else if (live && k === KEY.OK) openCh();
    else if (live && (k === KEY.L || k === KEY.R || k === KEY.RW || k === KEY.FF)) liveSeek(k === KEY.L ? -60 : k === KEY.R ? 60 : k === KEY.RW ? -600 : 600);
    else if (live && (k === KEY.GREEN || k === 71)) liveGreen();
    else if (live && (k === 10190 || k === 66)) prevChannel();
    else if (!live && k === KEY.D) openTracks();
    else if (k === KEY.OK && S.nextOn) goNextEp();
    else if (k === 84 || k === 406) trToggle();
    else if (k === 219 || k === 188) trShift(-500);
    else if (k === 221 || k === 190) trShift(500);
    else if (k === 405 || k === 89) cycleSleep();
    else if (k === KEY.OK || k === KEY.PP || k === KEY.PLAY || k === KEY.PAUSE) togglePause();
    else if (k === KEY.L || k === KEY.RW) seek(-10);
    else if (k === KEY.R || k === KEY.FF) seek(30);
    else if (k === KEY.U || k === KEY.CHUP) { if (S.cur.k === 'live') next(-1); else if (k === KEY.CHUP) epJump(1); else osd(''); }
    else if (k === KEY.D || k === KEY.CHDN) { if (S.cur.k === 'live') next(1); else if (k === KEY.CHDN) epJump(-1); else osd(''); }
    else if (k === 78 || k === 34 || k === 176) epJump(1);
    else if (k === 80 || k === 33 || k === 177) epJump(-1);
    else return;
    ev.preventDefault(); return;
  }
  var t = document.activeElement;
  if (S.view === 'grid' && G.search && t !== $('#q') && !(k >= 37 && k <= 40) && k !== 13 && ((ev.key && ev.key.length === 1 && !ev.altKey) || ((ev.ctrlKey || ev.metaKey) && /^v$/i.test(ev.key || '')))) {
    var qe = $('#q'); setFocus(qe); qe.focus(); return;
  }
  if (t && t.tagName === 'INPUT') {
    if (t.id === 'q' && (k === KEY.D || (k === KEY.OK && !isTouch() && !window.tizen))) { t.blur(); var g1 = window.tizen ? $('#kb .key') : document.querySelector('#grid .tile'); if (g1) setFocus(g1); ev.preventDefault(); return; }
    if (k === KEY.OK || k === KEY.BACK || k === KEY.ESC || k === 65376 || k === 65385) { t.blur(); ev.preventDefault(); }
    return;
  }
  if (S.view === 'browse') { if (k === KEY.BACK || k === KEY.ESC || k === 8) { back(); ev.preventDefault(); return; } if (browseKey(k)) ev.preventDefault(); return; }
  if (k === KEY.L) move('L'); else if (k === KEY.R) move('R'); else if (k === KEY.U) move('U'); else if (k === KEY.D) move('D');
  else if (k === KEY.OK) { var e = S.focusEl; if (e) { if (e.tagName === 'INPUT') e.focus(); else e.click(); } }
  else if (k === KEY.BACK || k === KEY.ESC || k === 8) back();
  else if ((k === KEY.GREEN || k === KEY.RED || k === 70) && S.view === 'grid' && S.focusEl && S.focusEl.dataset.i) {
    var x = G.list[+S.focusEl.dataset.i]; toggleFav(x);
    var b = S.focusEl.querySelector('.fv'); if (b) b.remove(); else if (isFav(x)) S.focusEl.insertAdjacentHTML('afterbegin', '<b class="fv">♥</b>');
  }
  else return;
  ev.preventDefault();
}

/* ---------- başlangıç ---------- */
var SLEEP = [0, 30, 60, 90, 120];
function sleepText() { return S.sleepMin ? 'Uyku zamanlayıcısı: ' + S.sleepMin + ' dk' : 'Uyku zamanlayıcısı: Kapalı'; }
function cycleSleep() {
  S.sleepMin = SLEEP[(SLEEP.indexOf(S.sleepMin || 0) + 1) % SLEEP.length];
  S.sleepAt = S.sleepMin ? Date.now() + S.sleepMin * 60000 : 0; S.sleepWarned = false;
  toast(sleepText()); var b = $('#s-sleep'); if (b) b.textContent = sleepText();
}
setInterval(function () {
  if (!S.sleepAt) return;
  var left = S.sleepAt - Date.now();
  if (left <= 60000 && !S.sleepWarned) { S.sleepWarned = true; toast('1 dakika sonra kapanacak • İptal: Sarı tuş'); }
  if (left <= 0) { S.sleepAt = 0; S.sleepMin = 0; if (S.view === 'player') stopPlay(); exitApp(); }
}, 15000);
setInterval(function () {
  if (!S.cfg || S.view === 'player' || S.view === 'yt' || S.refreshing) return;
  if (Date.now() - (S.lastLoad || 0) < 3 * 3600000) return;
  S.refreshing = true;
  loadAll(true).then(function () { S.refreshing = false; S.lastLoad = Date.now(); if (S.view === 'browse' && B.row < 0) setTab(B.tab); toast('Liste güncellendi'); }, function () { S.refreshing = false; S.lastLoad = Date.now(); });
}, 10 * 60000);
function exitApp() { try { tizen.application.getCurrentApplication().exit(); } catch (e) { try { window.close(); } catch (e2) {} } }
function startWith(cfg) {
  S.cfg = cfg; S.cfg.key = cfg.type === 'xtream' ? cfg.server + '|' + cfg.user : cfg.m3u;
  S.info = {}; S.prof = null;
  return DB.get(S.cfg.key).then(function (c) {
    if (c && c.items && c.cats) {
      S.items = c.items; S.cats = c.cats; indexCats(); snapFull(); openProfiles();
      var had = {}; ['movie', 'series', 'live'].forEach(function (k) { (c.items[k] || []).forEach(function (x) { had[k + x.id] = 1; }); });
      S.refreshing = true; archLoad();
      loadAll(true).then(function () {
        S.refreshing = false;
        var n = { movie: 0, series: 0, live: 0 };
        ['movie', 'series', 'live'].forEach(function (k) { S.full.items[k].forEach(function (x) { if (!had[k + x.id]) n[k]++; }); });
        var parts = []; if (n.movie) parts.push(n.movie + ' film'); if (n.series) parts.push(n.series + ' dizi'); if (n.live) parts.push(n.live + ' kanal');
        toast(parts.length ? 'Güncellendi: ' + parts.join(', ') + ' yeni eklendi' : 'Liste güncel');
        if (S.view === 'browse') { var r = B.row; setTab(B.tab); if (r >= 0) { B.row = Math.min(r, B.rows.length - 1); updBrowse(); } }
      }, function () { S.refreshing = false; toast('Sunucuya ulaşılamadı, kayıtlı liste kullanılıyor'); });
      return;
    }
    return loadAll().then(openProfiles);
  });
}
var APP_VER = '3.5.0';
function showVer() { var t = 'Kuz TV sürüm ' + APP_VER + (S.lastLoad ? '  •  Liste: ' + new Date(S.lastLoad).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : ''); ['#ver-p', '#ver-s'].forEach(function (q) { var e = $(q); if (e) e.textContent = t; }); }
setInterval(showVer, 5000);
/* TV uygulamayı arka planda uzun süre bekletip geri getirirse sayfayı tazele: yeni kurulan sürüm ve güncel liste gelsin */
(function () { var hid = 0; document.addEventListener('visibilitychange', function () {
  if (document.hidden) { hid = Date.now(); return; }
  if (hid && Date.now() - hid > 30 * 60000 && S.view !== 'player') { try { location.reload(); } catch (e) {} }
}); })();
/* fare tekerleği: aşağı/yukarı satır, Shift+tekerlek ya da yatay kaydırma: sağ/sol */
var wheelT = 0;
function onWheel(e) {
  if (S.view === 'player' && !S.chOpen) {
    e.preventDefault(); var n2 = Date.now(); if (n2 - wheelT < 250) return; wheelT = n2;
    if (S.cur && S.cur.k === 'live') { next(e.deltaY > 0 ? 1 : -1); return; }
    seek(e.deltaY > 0 ? 30 : -30); return;
  }
  var now = Date.now(); if (now - wheelT < 140) { e.preventDefault(); return; }
  var dx = e.deltaX, dy = e.deltaY; if (e.shiftKey) { dx = dy; dy = 0; }
  if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
  e.preventDefault(); wheelT = now; lastArrow = 0;
  var code = Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? KEY.D : KEY.U) : (dx > 0 ? KEY.R : KEY.L);
  onKey({ keyCode: code, preventDefault: function () {}, stopPropagation: function () {} });
}
/* fare: sağ tık ya da farenin yan "geri" tuşu = Geri; satır kenarındaki ‹ › okları = sağa/sola */
var mouseT = 0;
function fakeKey(c) { lastArrow = 0; onKey({ keyCode: c, preventDefault: function () {}, stopPropagation: function () {} }); }
function toggleFull() {
  try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch (e) {}
}
function mouseSetup() {
  var gb = document.createElement('button'); gb.id = 'mback'; gb.tabIndex = -1; gb.textContent = '‹ Geri'; document.body.appendChild(gb);
  gb.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fakeKey(KEY.ESC); }, true);
  var fb = document.createElement('button'); fb.id = 'mfull'; fb.tabIndex = -1; fb.textContent = '⛶ Tam ekran'; document.body.appendChild(fb);
  fb.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); toggleFull(); }, true);
  document.addEventListener('dblclick', function (e) { if (S.view === 'player') { e.preventDefault(); toggleFull(); } });
  document.addEventListener('fullscreenchange', function () { fb.textContent = document.fullscreenElement ? '⛶ Pencere' : '⛶ Tam ekran'; });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); fakeKey(KEY.ESC); });
  document.addEventListener('mouseup', function (e) { if (e.button === 3) { e.preventDefault(); fakeKey(KEY.ESC); } else if (e.button === 4) { e.preventDefault(); fakeKey(KEY.OK); } });
  document.addEventListener('mousemove', function () {
    document.body.classList.add('mouse'); clearTimeout(mouseT);
    mouseT = setTimeout(function () { document.body.classList.remove('mouse'); }, 4000);
  });
  document.addEventListener('click', function (e) {
    var ra = e.target.closest && e.target.closest('.ra'); if (!ra) return;
    e.preventDefault(); e.stopPropagation();
    var r = +ra.closest('.brow').dataset.r; if (S.view === 'browse') { B.row = r; updBrowse(); }
    fakeKey(ra.dataset.d === 'L' ? KEY.L : KEY.R);
  }, true);
}
function init() {
  devInit(); showVer(); mouseSetup();
  document.addEventListener('wheel', onWheel, { passive: false });
  setTimeout(function () { $('#splash').classList.add('out'); setTimeout(function () { $('#splash').classList.add('hide'); }, 600); }, 1100);
  ['PreviousChannel', 'MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward', 'MediaRewind', 'ColorF0Red', 'ColorF1Green', 'ChannelUp', 'ChannelDown', 'ColorF2Yellow', 'ColorF3Blue', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
    .forEach(function (n) { try { tizen.tvinputdevice.registerKey(n); } catch (e) {} });
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', function (e) {
    if (S.view === 'player') {
      if (PZ.on && e.target.closest && e.target.closest('#pz')) { pzClick(e); return; }
      if (e.target.closest && e.target.closest('#skipbtn')) { skipDo(); return; }
      var lb = e.target.closest && e.target.closest('#livenav button');
      if (lb) { var la = lb.dataset.a; if (la === 'pp') togglePause(); else if (la === 'g') liveGreen(); else if (la === 'prev') prevChannel(); else if (la === 'ch') openCh(); else if (la === 'back') back(); else liveSeek(+la); return; }
      var eb = e.target.closest && e.target.closest('#ep-prev,#ep-next,#nextcard');
      if (eb) { epJump(eb.id === 'ep-prev' ? -1 : 1); return; }
      var pl = e.target.closest && e.target.closest('.pline');
      if (pl && S.cur && S.cur.k !== 'live') { seekTo(e); return; }
      if (S.chOpen) {
        var ci = e.target.closest && e.target.closest('#ch-items .ch');
        if (ci) { var cn = +ci.dataset.i; closeCh(); if (cn !== S.playIdx && S.playList[cn]) play(S.playList[cn], S.playList, cn, 0); return; }
        if (!(e.target.closest && e.target.closest('#chlist'))) closeCh();
        return;
      }
      if (isTouch() && S.cur && S.cur.k === 'live' && !S.trkOpen) {
        if ($('#osd').classList.contains('off')) osd(''); else { clearTimeout(osdTimer); $('#osd').classList.add('off'); document.body.classList.remove('osdon'); }
        return;
      }
      if (!S.chOpen && !S.trkOpen) { if (S.cur && S.cur.k === 'live') openCh(); else togglePause(); } return; }
    if (S.view === 'guide') {
      var gb = e.target.closest && e.target.closest('.g-tch button');
      if (gb) { var gg = gb.dataset.g, now = Date.now() / 1000;
        if (gg === 'pu' || gg === 'pd') { var st = gg === 'pu' ? -GD.ROWS : GD.ROWS; GD.row = Math.max(0, Math.min(GD.list.length - 1, GD.row + st)); GD.top = Math.max(0, Math.min(GD.list.length - GD.ROWS, GD.top + st)); if (GD.row < GD.top || GD.row >= GD.top + GD.ROWS) GD.row = GD.top; guideRender(); }
        else if (gg === 'now') { GD.t = now; GD.t0 = Math.floor(now / 1800) * 1800; guideRender(); }
        else guideKey(gg === 'l' ? KEY.L : KEY.R);
        return; }
      var gr = e.target.closest && e.target.closest('.g-row');
      if (gr) { var ri = +gr.dataset.r; if (GD.list[ri]) { GD.row = ri; play(GD.list[ri], GD.list, ri, 0); } return; }
      return;
    }
    if (S.view === 'browse') {
      var nv = e.target.closest && e.target.closest('.nv'); if (nv) { setTab(nv.dataset.tab); return; }
      var tl = e.target.closest && e.target.closest('.tile'); if (tl) { B.row = +tl.closest('.brow').dataset.r; B.cols[B.row] = +tl.dataset.i; updBrowse(); browseKey(KEY.OK); }
      return;
    }
    var f = e.target.closest && e.target.closest('.f'); if (f) setFocus(f);
  }, true);
  $('#grid').addEventListener('click', function (e) {
    var tl = e.target.closest('.tile'); if (!tl) return;
    var x = G.list[+tl.dataset.i]; if (x) openItem(x, G.list.filter(function (y) { return y.k === x.k; }));
  });

  var type = 'xtream';
  document.querySelectorAll('.tab[data-t]').forEach(function (b) {
    b.onclick = function () {
      type = b.dataset.t;
      document.querySelectorAll('.tab[data-t]').forEach(function (x) { x.classList.toggle('on', x === b); });
      $('#lx').classList.toggle('hide', type !== 'xtream'); $('#lm').classList.toggle('hide', type !== 'm3u');
    };
  });
  document.querySelectorAll('input').forEach(function (i) { i.addEventListener('click', function () { i.focus(); }); });
  $('#b-save').onclick = function () {
    var cfg = { type: type };
    if (type === 'xtream') {
      cfg.server = $('#i-server').value; cfg.user = $('#i-user').value.trim(); cfg.pass = $('#i-pass').value.trim();
      if (!cfg.server.trim() || !cfg.user || !cfg.pass) return msg('#login-msg', 'Üç kutuyu da doldur.');
      cfg.server = normServer(cfg.server);
    } else {
      cfg.m3u = $('#i-m3u').value.trim();
      if (!/^https?:\/\//i.test(cfg.m3u)) return msg('#login-msg', 'Link http:// veya https:// ile başlamalı.');
    }
    msg('#login-msg', '');
    startWith(cfg).then(function () { store('cfg', cfg); }, function (e) { msg('#login-msg', e.message); });
  };
  $('#s-sleep').onclick = cycleSleep;
  $('#s-trsub').textContent = trSubLabel(); $('#s-trsub').onclick = trToggle;
  $('#s-oskey').value = store('os_key') || '';
  $('#s-ossave').onclick = function () { var v = $('#s-oskey').value.trim(); store('os_key', v); $('#s-trsub').textContent = trSubLabel(); msg('#set-msg', v ? 'OpenSubtitles anahtarı kaydedildi. Yabancı dizi ve filmlerde Türkçe altyazı otomatik gelecek.' : 'Anahtar silindi.'); };
  $('#s-cats').onclick = openCats;
  $('#s-refresh').onclick = function () { loadAll().then(function () { msg('#set-msg', 'Liste güncellendi.'); setTab(B.tab); }, function (e) { msg('#set-msg', e.message); }); };
  $('#s-clearhist').onclick = function () { S.hist = []; store('hist_' + pk(), []); msg('#set-msg', 'İzleme geçmişi temizlendi.'); };
  $('#s-logout').onclick = function () { store('cfg', null); S.stack = []; show('login', false); focusFirst(); };

  function clock() { var d = new Date(); $('#clock').textContent = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
  clock(); setInterval(clock, 10000);

  /* kayıtlı hesap varsa IPTV giriş kutusu hiç gösterilmez: bağlanamazsa sessizce tekrar dener */
  var saved = store('cfg');
  if (saved) bootStart(saved);
  else DB.get('__cfg').then(function (c) { if (c && (c.m3u || c.server)) { store('cfg', c); bootStart(c); } else { show('login', false); focusFirst(); } });
  try { localStorage.removeItem('ktv_upd_try'); } catch (e) {}
}
document.addEventListener('visibilitychange', function () {
  if (S.view !== 'player') return;
  try { if (document.hidden) { if (AV) AV.suspend(); else html5.pause(); } else if (AV) AV.restore(); } catch (e) {}
});
/* ---------- AÇILIŞ: Kuz TV'ye özgü kısa animasyon ve ses (yaklaşık 3 sn; herhangi bir tuş geçer) ---------- */
function introSound() {
  try {
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return; var ac = new C(), t = ac.currentTime + 0.05;
    var master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
    /* yankı */
    var dl = ac.createDelay(); dl.delayTime.value = 0.22; var fb = ac.createGain(); fb.gain.value = 0.32; dl.connect(fb); fb.connect(dl); dl.connect(master);
    function tone(f, at, len, type, vol, slide) {
      var o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + len);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(g); g.connect(master); g.connect(dl); o.start(at); o.stop(at + len + 0.05);
    }
    function whoosh(at, len, f0, f1, vol) {
      var n = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate), d = n.getChannelData(0); for (var i = 0; i < d.length; i++) { var p = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * p); }
      var ns = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain(); ns.buffer = n; bp.type = 'bandpass'; bp.Q.value = 1.2; bp.frequency.setValueAtTime(f0, at); bp.frequency.exponentialRampToValueAtTime(f1, at + len); ng.gain.value = vol;
      ns.connect(bp); bp.connect(ng); ng.connect(master); ng.connect(dl); ns.start(at);
    }
    /* ışık çizgisi: yükselen hışırtı */
    whoosh(t, 0.95, 300, 4200, 0.35);
    /* logonun gelişi: derin vuruş + parlak akor */
    tone(48, t + 1.0, 1.6, 'sine', 1.0, 32); tone(96, t + 1.0, 0.45, 'triangle', 0.4); tone(1800, t + 1.0, 0.25, 'square', 0.03, 600);
    tone(55, t + 1.32, 1.9, 'sine', 0.75, 38); tone(82.4, t + 1.32, 1.7, 'triangle', 0.28);
    [220, 277.2, 329.6, 440, 554.4].forEach(function (f, k) { tone(f, t + 1.4 + k * 0.04, 2.0, 'sawtooth', 0.035); tone(f * 2, t + 1.4 + k * 0.04, 1.5, 'sine', 0.045); });
    /* parıltı */
    [1318.5, 1760, 2093].forEach(function (f, k) { tone(f, t + 1.8 + k * 0.07, 0.5, 'sine', 0.05); });
    /* içine dalış */
    whoosh(t + 2.95, 0.8, 5000, 250, 0.3);
    setTimeout(function () { try { ac.close(); } catch (e) {} }, 5500);
  } catch (e) {}
}
var INTRO = { on: false };
function playIntro() {
  var el = document.getElementById('intro'); if (!el) return;
  if (store('intro_off')) { el.parentNode.removeChild(el); return; }
  INTRO.on = true; el.classList.add('go'); introSound();
  INTRO.t = setTimeout(endIntro, 3750);
}
function endIntro() {
  var el = document.getElementById('intro'); if (!el || !INTRO.on) return; INTRO.on = false; clearTimeout(INTRO.t);
  el.classList.add('out'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 700);
  setTimeout(function () { var r = document.querySelector('#intro'); if (r && r.parentNode) r.parentNode.removeChild(r); }, 4000);
}
document.addEventListener('keydown', function (e) { if (INTRO.on) { endIntro(); e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('click', function () { if (INTRO.on) endIntro(); }, true);

if (window.tizen) document.documentElement.classList.add('tizen');
if (isTouch()) document.documentElement.classList.add('touch');
playIntro();
init();
setTimeout(function () { var r = document.getElementById('intro'); if (r && !INTRO.on && r.parentNode) r.parentNode.removeChild(r); }, 8000);

/* ---------- profiller: Kuz TV / Çocuk / Gizli (şifreli) ---------- */
function pk() { if (S.prof === 'x18') return 'x18_' + S.cfg.key; var id = S.pid || S.prof || 'main'; return (id === 'main' ? '' : id === 'kids' ? 'kids_' : id === 'sonic' ? 'sonic_' : id + '_') + S.cfg.key; }
function snapFull() { S.full = { items: S.items, cats: S.cats, byCat: S.byCat }; }
var KID_RX = /çocuk|cocuk|kids|kid's|children|çizgi|cizgi|cartoon|animasyon|animation|disney( |$)|disney (junior|channel|jr)|pixar|dreamworks|illumination|nickelodeon|nick ?jr|boomerang|minika|cartoonito|baby ?tv|duck ?tv|da ?vinci|zoo ?moo|planet çocuk|trt çocuk|masal|yumurcak|pepee|rafadan|niloya|kukuli|keloğlan|aslan ?ailesi|elif'?in düşleri|kral şakir|peppa|paw patrol|pokemon|pokémon|sünger ?bob|spongebob|tom ve jerry|tom (&|and) jerry|caillou|şirinler|smurf|barbie|lego |ben ?10|scooby|looney|maşa|masha|cocomelon|bluey|teletubbies|heidi|pinokyo|pinocchio|minions|şirinler|okul öncesi|preschool/;
var NOKID_RX = /korku|horror|gerilim|thriller|savaş|war |suç|crime|mafya|gangster|rick and morty|family guy|simpsons|south park|futurama|bojack|archer|castlevania|invincible|attack on titan|berserk|anime 18/;
var X18_RX = /(^|[^0-9a-z])\+ ?18|18 ?\+|(^|[^a-z])xxx?([^a-z]|$)|(^|[^a-z])xxx|(^|[^a-z])adult|adultos|erwachsene|porn|erotik|erotic|yetişkin|yetiskin|(^|[^a-z])sex|hentai|playboy|brazzers|dorcel|hustler|onlyfans|private (gold|tv)|redlight|blue hustler|vivid|nsfw|(^|[^a-z])milf|(^|[^a-z])jav([^a-z]|$)|for adults|hot ?movies|(^|[^a-z])18 ?yaş/;
function lc(t) { return String(t || '').toLocaleLowerCase('tr'); }
/* büyük harf I sorunu: 'EROTIC' -> 'erotıc' olmasın diye iki türlü de bak */
function nz(t) { var s = lc(t); return s.indexOf('ı') < 0 ? s : s + ' ' + s.replace(/ı/g, 'i'); }
function catOv(c) { return (S.catOv || (S.catOv = store('cat_ov') || {}))[c]; }
function isAdult(x) { if (x._a === undefined) { var o = catOv(x.cat); x._a = o === 'x' ? true : o === 'n' ? false : X18_RX.test(nz(x.cat) + ' | ' + nz(x.name)); } return x._a; }
function isKid(x) {
  if (isAdult(x)) return false;
  var c = nz(x.cat), n = nz(x.name), g = nz(x.genre);
  if (catOv(x.cat) === 'k') return true;
  if (NOKID_RX.test(c) || NOKID_RX.test(n) || NOKID_RX.test(g)) return false;
  if (/disney ?\+|disney ?plus/.test(c) && !/çocuk|kids|animasyon|animation|junior|çizgi/.test(c)) return KID_RX.test(n) && !/disney/.test(n);
  return KID_RX.test(c) || KID_RX.test(n) || /animasyon|animation/.test(g);
}
function filterAll(fn) {
  var F = S.full;
  S.items = { live: F.items.live.filter(fn), movie: F.items.movie.filter(fn), series: F.items.series.filter(fn) };
  S.cats = { live: F.cats.live.slice(), movie: F.cats.movie.slice(), series: F.cats.series.slice() };
  indexCats();
}
function applyProfile() {
  if (!S.full) return;
  LOK_E++; PRC = {};
  if (S.prof === 'kids') { filterAll(function (x) { return langOk(x) && isKid(x); }); S.plats = []; S.box = null; }
  else if (S.prof === 'x18') { filterAll(isAdult); S.plats = []; S.box = null; }
  else if (S.prof === 'sonic') { filterAll(function (x) { return isSonic(x) && !isAdult(x); }); S.plats = []; S.box = null; }
  else { filterAll(function (x) { return (langOk(x) || (collOf(x) === 'kore' && ['ko', 'en', 'xx', 'tr'].indexOf(itemLang(x)) > -1)) && !isAdult(x); }); }
  sortCatsByLang(); indexCats();
  if (S.prof !== 'kids' && S.prof !== 'x18' && S.prof !== 'sonic') buildPlatforms();
  if (S.cfg) { S.fav = store('fav_' + pk()) || []; S.hist = store('hist_' + pk()) || []; S.seen = null; }
}

/* ---------- diller ---------- */
var LANGS = [
  ['tr', 'Türkçe', /^(tr|tur|trk|türk|turk)$/, /türk|turk(ish|ey|iye)?|yerli|ulusal|(^|[^a-zçğıöşü])tr([^a-zçğıöşü]|$)/],
  ['en', 'İngilizce', /^(en|eng|uk|us|usa|gb|ca|au)$/, /english|ingiliz|(^|[^a-z])(en|eng)([^a-z]|$)/],
  ['de', 'Almanca', /^(de|ger|deu|at|ch)$/, /german|deutsch|alman/],
  ['fr', 'Fransızca', /^(fr|fra|fre|be)$/, /french|fransız|france|français/],
  ['ar', 'Arapça', /^(ar|ara|arb|ae|sa|eg|ma|dz|tn|iq|sy|lb|jo|kw|qa)$/, /arab|عرب/],
  ['ku', 'Kürtçe', /^(ku|kur|krd)$/, /kurd|kürt/],
  ['az', 'Azerice', /^(az|aze)$/, /azer/],
  ['fa', 'Farsça', /^(fa|ir|irn|per)$/, /persian|iran|farsi/],
  ['ru', 'Rusça', /^(ru|rus)$/, /russia|rusça/],
  ['nl', 'Hollandaca', /^(nl|ned|dut)$/, /dutch|netherland|holland/],
  ['es', 'İspanyolca', /^(es|esp|spa|mx|latino)$/, /spanish|españ|latino/],
  ['it', 'İtalyanca', /^(it|ita)$/, /ital/],
  ['pt', 'Portekizce', /^(pt|por|br)$/, /portug|brasil/],
  ['al', 'Arnavutça', /^(al|alb|sq)$/, /alban|arnavut/],
  ['bg', 'Bulgarca', /^(bg|bul)$/, /bulgar/],
  ['ro', 'Romence', /^(ro|rou|rom)$/, /romania/],
  ['gr', 'Yunanca', /^(gr|gre|ell)$/, /greek|yunan/],
  ['pl', 'Lehçe', /^(pl|pol)$/, /polsk|polish/],
  ['in', 'Hintçe', /^(in|ind|hi|hin|pk|bd)$/, /india|hindi|pakistan/],
  ['ex', 'Eski Yugoslavya', /^(exyu|yu|rs|hr|ba|si|mk|srb|cro)$/, /ex ?yu|serbia|croat|bosn/],
  ['se', 'İskandinav', /^(se|swe|no|nor|dk|den|fi|fin|nordic)$/, /swed|norw|dan(ish|sk)|nordic|scandi/]
];
var LCACHE = {};
function langOf(cat) {
  if (LCACHE[cat]) return LCACHE[cat];
  var sp = langOf2(cat); if (sp !== 'xx') return (LCACHE[cat] = sp);
  var c = nz(cat), r = 'xx', m = /^[\s|\[\(★#\-•]*([a-zçğışöü]{2,5})\s*(?:[\]\)|:\-–•]|\s\|)/.exec(c);
  if (m) for (var i = 0; i < LANGS.length; i++) if (LANGS[i][2].test(m[1])) { r = LANGS[i][0]; break; }
  if (r === 'xx') for (var j = 0; j < LANGS.length; j++) if (LANGS[j][3].test(c)) { r = LANGS[j][0]; break; }
  return (LCACHE[cat] = r);
}
var SP_CODES = /^(tr|en|fr|de|ar|ru|es|nl|pl|pt|al|ku|az|gr|ro|bg)$/;
function langOf2(cat) {
  var c = nz(cat), m = /^[\s|\[\(★#\-•]*([a-z]{2,3})\s+[a-zçğışöü0-9]/.exec(c);
  if (m && SP_CODES.test(m[1])) for (var i = 0; i < LANGS.length; i++) if (LANGS[i][2].test(m[1])) return LANGS[i][0];
  return 'xx';
}
function itemLang(x) {
  if (x._l) return x._l;
  var l = langOf(x.cat);
  if (l === 'xx') {
    var n = nz(x.name), m = /[\[\(|]\s*(?:(?:19|20)\d\d\s*)?([a-z]{2,3})\s*[\]\)|]/.exec(n) || /^\s*([a-z]{2,3})\s*[:|\-–]/.exec(n);
    if (m) for (var i = 0; i < LANGS.length; i++) if (LANGS[i][2].test(m[1])) { l = LANGS[i][0]; break; }
  }
  return (x._l = l);
}
var DUB_RX = /dublaj|dubl|tr ?dub|türkçe ses|turkce ses|(^|[^a-z])dub([^a-z]|$)/, SUB_RX = /altyaz|alt yaz|subtit|(^|[^a-z])(tr ?)?sub([^a-z]|$)|altyazili/;
function dubSub(x) {
  if (x._d !== undefined) return x._d;
  var t = nz(x.cat) + ' ' + nz(x.name), r = '';
  if (DUB_RX.test(t)) r = 'dub'; else if (SUB_RX.test(t)) r = 'sub'; else if (itemLang(x) === 'tr') r = 'dub';
  return (x._d = r);
}
function langName(k) { for (var i = 0; i < LANGS.length; i++) if (LANGS[i][0] === k) return LANGS[i][1]; return 'Diğer / dilsiz'; }
function langOn() { return S.langOn || (S.langOn = store('lang_on') || ['tr', 'xx']); }
var LOK_E = 1;
function langOk(x) { if (x._loE === LOK_E) return x._lo; x._loE = LOK_E; return (x._lo = langOk0(x)); }
function langOk0(x) { var o = catOv(x.cat); if (o === 'h') return false; if (o === 'k' || o === 'x') return true; var t = nz(x.cat) + ' ' + nz(x.name); if (DUB_RX.test(t) || SUB_RX.test(t)) return true; return langOn().indexOf(itemLang(x)) > -1; }
function langRank(c) { var l = langOf(c), t = nz(c), d = DUB_RX.test(t) ? 0 : SUB_RX.test(t) ? 1 : 0.5; return (l === 'tr' ? 0 : l === 'xx' ? 10 : l === 'en' ? 20 : 30 + LANGS.map(function (z) { return z[0]; }).indexOf(l)) + d; }
function sortCatsByLang() {
  ['live', 'movie', 'series'].forEach(function (k) {
    var idx = {}; S.cats[k].forEach(function (c, i) { idx[c] = i; });
    S.cats[k] = S.cats[k].slice().sort(function (a, b) { return langRank(a) - langRank(b) || idx[a] - idx[b]; });
  });
}
/* ---------- dil ve kategori ayarları ekranı ---------- */
function ovTag(o, au) { return '<em class="o' + (o || (au ? 'x' : 'z')) + '">' + (!o && au ? '🔒 Gizli (otomatik)' : OVN[o]) + '</em>'; }
var OVN = { '': 'Normal', x: '🔒 Gizli bölüme taşı', k: '★ Çocuk', h: 'Gizle', n: 'Normal (+18 değil)' };
function openCats() {
  var F = S.full || { cats: S.cats, items: S.items }, cnt = {}, lc2 = {};
  ['live', 'movie', 'series'].forEach(function (k) { F.items[k].forEach(function (x) { var l = itemLang(x); cnt[l] = (cnt[l] || 0) + 1; lc2[x.cat] = (lc2[x.cat] || 0) + 1; }); });
  var langs = Object.keys(cnt).sort(function (a, b) { return (a === 'tr' ? -1 : 0) - (b === 'tr' ? -1 : 0) || cnt[b] - cnt[a]; });
  var on = langOn();
  var html = '<h1>Diller ve kategoriler</h1><div class="scroll" id="cat-sc"><div><h3 class="csh">Diller <small>(OK: göster / gizle — Türkçe her zaman önde)</small></h3><div class="clangs">' +
    langs.map(function (l) { return '<button class="f btn cl' + (on.indexOf(l) > -1 ? ' on' : '') + '" data-l="' + l + '">' + (on.indexOf(l) > -1 ? '✓ ' : '✗ ') + esc(langName(l)) + ' <small>' + cnt[l] + '</small></button>'; }).join('') +
    '</div><h3 class="csh">Kategoriler <small>(OK ile değiştir: 🔒 Gizli • ★ Çocuk • Gizle • Normal)</small></h3><div class="ccats">';
  ['live', 'movie', 'series'].forEach(function (k) {
    var nm = { live: 'Canlı TV', movie: 'Film', series: 'Dizi' }[k];
    F.cats[k].forEach(function (c) {
      if (!lc2[c]) return;
      var o = catOv(c) || '', au = X18_RX.test(nz(c));
      html += '<button class="f cc" data-c="' + esc(c) + '" data-a="' + (au ? 1 : '') + '"><span class="ck">' + nm + '</span><b>' + esc(c) + '</b>' + ovTag(o, au) + '</button>';
    });
  });
  html += '</div></div></div><p class="help">Ayar değişince Geri ile çıkman yeterli, liste kendini düzenler.</p>';
  $('#cats-body').innerHTML = html; show('cats'); focusFirst();
  document.querySelectorAll('.cl').forEach(function (b) { b.onclick = function () {
    var l = b.dataset.l, o = langOn(), i = o.indexOf(l); if (i < 0) o.push(l); else o.splice(i, 1); store('lang_on', o); S.catDirty = true;
    var on = o.indexOf(l) > -1; b.classList.toggle('on', on); b.innerHTML = (on ? '✓ ' : '✗ ') + esc(langName(l)) + ' <small>' + cnt[l] + '</small>';
  }; });
  var seq = ['', 'x', 'k', 'h', 'n'];
  document.querySelectorAll('.cc').forEach(function (b) { b.onclick = function () {
    var c = b.dataset.c, ov = S.catOv || (S.catOv = store('cat_ov') || {}), cur = ov[c] || '', nx = seq[(seq.indexOf(cur) + 1) % seq.length];
    if (nx) ov[c] = nx; else delete ov[c]; store('cat_ov', ov); S.catDirty = true;
    ['live', 'movie', 'series'].forEach(function (k) { (S.full || S).items[k].forEach(function (x) { if (x.cat === c) x._a = undefined; }); });
    b.querySelector('em').outerHTML = ovTag(nx, !!b.dataset.a);
  }; });
}
/* çocuk bölümü için akıllı gruplar */
var KG = {
  yerli: /pepee|rafadan|niloya|kukuli|keloğlan|aslan ?ailesi|elif'?in düşleri|kral şakir|maysa|bulmaca kulesi|nane ile limon|tospik|akıllı tavşan|trt çocuk|minika|yerli|türk/,
  okul: /okul öncesi|preschool|bebek|baby|cocomelon|teletubbies|peppa|bluey|caillou|junior|nick ?jr|cartoonito|duck ?tv|zoo ?moo|pepee|niloya|kukuli/,
  disney: /disney|pixar|dreamworks|illumination|minions|frozen|karlar ülkesi|oyuncak hikayesi|toy story|cars|arabalar/,
  egitim: /da ?vinci|bilim|science|eğitim|egitim|ingilizce|english|matematik|okul|learn/
};
function kidPick(list, rx) { return list.filter(function (x) { return rx.test(nz(x.cat) + ' ' + nz(x.name)); }); }
var NAVS = {
  main: [['home', 'Ana Sayfa'], ['live', 'Canlı TV'], ['series', 'Diziler'], ['movie', 'Filmler'], ['plat', 'Platformlar'], ['fav', 'Listem'], ['search', '⌕ Ara'], ['settings', '⚙'], ['prof', 'Profil']],
  kids: [['home', 'Ana Sayfa'], ['series', 'Çizgi Diziler'], ['movie', 'Filmler'], ['live', 'Kanallar'], ['fav', 'Listem'], ['search', '⌕ Ara'], ['prof', 'Profil']],
  sonic: [['home', 'Sonic TV'], ['movie', 'Filmler'], ['series', 'Diziler'], ['yt', 'YouTube'], ['fav', 'Listem'], ['search', '⌕ Ara'], ['prof', 'Profil']],
  x18: [['home', 'Ana Sayfa'], ['movie', 'Filmler'], ['series', 'Diziler'], ['live', 'Kanallar'], ['fav', 'Listem'], ['search', '⌕ Ara'], ['prof', 'Çıkış 🔒']]
};
function setNav() {
  var p = S.prof || 'main';
  var cp = p !== 'x18' ? profById(S.pid) : null;
  $('#tabs').innerHTML = (NAVS[p] || NAVS.main).map(function (n, i) { var lb = n[0] === 'prof' && cp ? '<i class="mav">' + avSvg(cp.av) + '</i>' + esc(cp.name) : n[1]; return '<button class="nv' + (n[0] === 'prof' ? ' pv' : '') + '" data-st="-webkit-animation-delay:' + (80 + i * 45) + 'ms;animation-delay:' + (80 + i * 45) + 'ms" data-tab="' + n[0] + '">' + lb + '</button>'; }).join('');
  $('#nav .logo').innerHTML = p === 'kids' ? 'KUZ<b>TV</b><i class="kbadge"><u>Ç</u><u>O</u><u>C</u><u>U</u><u>K</u></i>' : p === 'x18' ? 'KUZ<b>TV</b><i class="xbadge">🔒</i>' : p === 'sonic' ? 'SONIC<b>TV</b><i class="sbadge">⚡</i>' : 'KUZ<b>TV</b>';
}
/* ---------- PROFİLLER: Netflix gibi "Kim izliyor?" — ekle, düzenle, sil, resim seç; her profilin kendi Listem'i ve geçmişi ---------- */
var AVS = {
  k: ['#e50914', '#5a0207', '<text x="50" y="72" font-size="64" font-weight="900" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif">K</text>'],
  kid: ['#ffb100', '#ff5e9a', '<circle cx="50" cy="52" r="30" fill="#ffe27a"/><circle cx="39" cy="46" r="5" fill="#1b1b3a"/><circle cx="61" cy="46" r="5" fill="#1b1b3a"/><path d="M36 60 Q50 74 64 60" stroke="#1b1b3a" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="30" cy="58" r="5" fill="#ff8fb1"/><circle cx="70" cy="58" r="5" fill="#ff8fb1"/><circle cx="16" cy="16" r="7" fill="rgba(255,255,255,.4)"/><circle cx="84" cy="22" r="5" fill="rgba(255,255,255,.4)"/>'],
  son: ['#1565ff', '#071a66', '<path d="M56 10 L28 56 H48 L40 90 L74 40 H54 Z" fill="#ffd600" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'],
  fox: ['#ff7a1a', '#a63a00', '<path d="M22 24 L38 44 L62 44 L78 24 L74 62 Q50 92 26 62 Z" fill="#ff9a3d"/><path d="M34 62 Q50 84 66 62 Q50 70 34 62Z" fill="#fff"/><circle cx="40" cy="54" r="4" fill="#222"/><circle cx="60" cy="54" r="4" fill="#222"/><circle cx="50" cy="70" r="4" fill="#222"/>'],
  cat: ['#7c4dff', '#2a0f6b', '<path d="M26 30 L34 52 L66 52 L74 30 L76 66 Q50 90 24 66 Z" fill="#cfc3ff"/><circle cx="50" cy="62" r="24" fill="#cfc3ff"/><circle cx="41" cy="58" r="4" fill="#2a0f6b"/><circle cx="59" cy="58" r="4" fill="#2a0f6b"/><path d="M47 66 L53 66 L50 70Z" fill="#ff6fa8"/><path d="M28 66 H40 M28 72 H40 M60 66 H72 M60 72 H72" stroke="#2a0f6b" stroke-width="2"/>'],
  bear: ['#8d5a3b', '#3b2112', '<circle cx="30" cy="32" r="11" fill="#c08a63"/><circle cx="70" cy="32" r="11" fill="#c08a63"/><circle cx="50" cy="56" r="28" fill="#c08a63"/><ellipse cx="50" cy="66" rx="13" ry="10" fill="#f1d3b8"/><circle cx="40" cy="50" r="4" fill="#2b170c"/><circle cx="60" cy="50" r="4" fill="#2b170c"/><circle cx="50" cy="62" r="4" fill="#2b170c"/>'],
  panda: ['#00b894', '#00563f', '<circle cx="30" cy="32" r="10" fill="#222"/><circle cx="70" cy="32" r="10" fill="#222"/><circle cx="50" cy="56" r="28" fill="#fff"/><ellipse cx="40" cy="52" rx="7" ry="9" fill="#222"/><ellipse cx="60" cy="52" rx="7" ry="9" fill="#222"/><circle cx="41" cy="52" r="2.5" fill="#fff"/><circle cx="59" cy="52" r="2.5" fill="#fff"/><ellipse cx="50" cy="66" rx="5" ry="3.5" fill="#222"/>'],
  owl: ['#00897b', '#00332d', '<ellipse cx="50" cy="58" rx="30" ry="32" fill="#8d6e63"/><path d="M24 30 L36 40 M76 30 L64 40" stroke="#8d6e63" stroke-width="8" stroke-linecap="round"/><circle cx="38" cy="50" r="12" fill="#fff"/><circle cx="62" cy="50" r="12" fill="#fff"/><circle cx="38" cy="50" r="6" fill="#222"/><circle cx="62" cy="50" r="6" fill="#222"/><path d="M45 62 L55 62 L50 72Z" fill="#ffb300"/>'],
  robot: ['#455a64', '#10181c', '<line x1="50" y1="14" x2="50" y2="26" stroke="#90a4ae" stroke-width="4"/><circle cx="50" cy="12" r="5" fill="#ff5252"/><rect x="22" y="26" width="56" height="48" rx="10" fill="#b0bec5"/><rect x="32" y="40" width="12" height="12" rx="2" fill="#00e5ff"/><rect x="56" y="40" width="12" height="12" rx="2" fill="#00e5ff"/><rect x="36" y="60" width="28" height="6" rx="3" fill="#37474f"/>'],
  alien: ['#64dd17', '#1b5e20', '<ellipse cx="50" cy="52" rx="28" ry="34" fill="#b2ff59"/><ellipse cx="38" cy="50" rx="9" ry="13" fill="#111" transform="rotate(-20 38 50)"/><ellipse cx="62" cy="50" rx="9" ry="13" fill="#111" transform="rotate(20 62 50)"/><path d="M42 72 Q50 77 58 72" stroke="#1b5e20" stroke-width="3" fill="none"/>'],
  astro: ['#0d47a1', '#020b24', '<circle cx="18" cy="20" r="1.5" fill="#fff"/><circle cx="80" cy="14" r="1.5" fill="#fff"/><circle cx="86" cy="70" r="1.5" fill="#fff"/><circle cx="50" cy="52" r="30" fill="#eceff1"/><ellipse cx="50" cy="52" rx="21" ry="17" fill="#263238"/><path d="M38 46 Q46 40 54 44" stroke="#80deea" stroke-width="4" fill="none" stroke-linecap="round"/>'],
  lion: ['#ffa000', '#8a3c00', '<circle cx="50" cy="52" r="34" fill="#d35400"/><circle cx="50" cy="54" r="24" fill="#ffd54f"/><circle cx="41" cy="50" r="3.5" fill="#3e2723"/><circle cx="59" cy="50" r="3.5" fill="#3e2723"/><path d="M45 60 L55 60 L50 65Z" fill="#3e2723"/><path d="M44 68 Q50 72 56 68" stroke="#3e2723" stroke-width="2.5" fill="none"/>'],
  bunny: ['#ec407a', '#6a0f35', '<ellipse cx="38" cy="26" rx="8" ry="20" fill="#fff"/><ellipse cx="62" cy="26" rx="8" ry="20" fill="#fff"/><ellipse cx="38" cy="26" rx="4" ry="14" fill="#ffc1d9"/><ellipse cx="62" cy="26" rx="4" ry="14" fill="#ffc1d9"/><circle cx="50" cy="60" r="25" fill="#fff"/><circle cx="41" cy="56" r="3.5" fill="#333"/><circle cx="59" cy="56" r="3.5" fill="#333"/><circle cx="50" cy="64" r="3" fill="#ff80ab"/>'],
  frog: ['#26a69a', '#004d40', '<circle cx="35" cy="34" r="12" fill="#9ccc65"/><circle cx="65" cy="34" r="12" fill="#9ccc65"/><ellipse cx="50" cy="60" rx="32" ry="24" fill="#9ccc65"/><circle cx="35" cy="34" r="6" fill="#fff"/><circle cx="65" cy="34" r="6" fill="#fff"/><circle cx="35" cy="35" r="3" fill="#111"/><circle cx="65" cy="35" r="3" fill="#111"/><path d="M34 64 Q50 76 66 64" stroke="#33691e" stroke-width="4" fill="none" stroke-linecap="round"/>'],
  peng: ['#29b6f6', '#01427a', '<ellipse cx="50" cy="56" rx="28" ry="32" fill="#263238"/><ellipse cx="50" cy="62" rx="18" ry="22" fill="#fff"/><circle cx="42" cy="46" r="4" fill="#fff"/><circle cx="58" cy="46" r="4" fill="#fff"/><circle cx="42" cy="46" r="2" fill="#111"/><circle cx="58" cy="46" r="2" fill="#111"/><path d="M45 53 L55 53 L50 60Z" fill="#ffa726"/>'],
  ghost: ['#5e35b1', '#1a0b3d', '<path d="M26 82 V46 Q26 22 50 22 Q74 22 74 46 V82 L66 74 L58 82 L50 74 L42 82 L34 74 Z" fill="#f3e5f5"/><ellipse cx="41" cy="48" rx="4.5" ry="6.5" fill="#311b92"/><ellipse cx="59" cy="48" rx="4.5" ry="6.5" fill="#311b92"/><ellipse cx="50" cy="62" rx="5" ry="6" fill="#311b92"/>'],
  cool: ['#ffd600', '#e65100', '<circle cx="50" cy="52" r="30" fill="#ffeb3b"/><rect x="26" y="40" width="22" height="12" rx="5" fill="#111"/><rect x="52" y="40" width="22" height="12" rx="5" fill="#111"/><rect x="46" y="43" width="8" height="3" fill="#111"/><path d="M36 64 Q50 76 64 64" stroke="#5d4037" stroke-width="4" fill="none" stroke-linecap="round"/>'],
  lock: ['#2a2a2a', '#0d0d0d', '<rect x="30" y="46" width="40" height="32" rx="6" fill="#e0e0e0"/><path d="M38 46 V36 Q38 24 50 24 Q62 24 62 36 V46" stroke="#e0e0e0" stroke-width="7" fill="none"/><circle cx="50" cy="60" r="5" fill="#e50914"/><rect x="48" y="60" width="4" height="10" fill="#e50914"/>'],
  star: ['#ff4081', '#4a0072', '<path d="M50 14 L60 40 L88 40 L65 56 L74 84 L50 67 L26 84 L35 56 L12 40 L40 40 Z" fill="#ffe082"/><circle cx="43" cy="48" r="3.5" fill="#4a0072"/><circle cx="57" cy="48" r="3.5" fill="#4a0072"/><path d="M44 56 Q50 61 56 56" stroke="#4a0072" stroke-width="2.5" fill="none"/>']
};
var AV_ORDER = ['k', 'cool', 'fox', 'cat', 'bear', 'panda', 'owl', 'lion', 'robot', 'alien', 'astro', 'bunny', 'frog', 'peng', 'ghost', 'star', 'kid', 'son'];
var PTYPES = [['main', 'Herkes', 'Film, dizi, canlı TV'], ['kids', 'Çocuk', 'Sadece çocuk içerikleri'], ['sonic', 'Sonic TV', 'Sonic filmleri, dizileri, YouTube']];
var AVN = 0;
function avSvg(a) { var v = AVS[a] || AVS.k, g = 'g' + a + (++AVN); return '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="' + g + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + v[0] + '"/><stop offset="1" stop-color="' + v[1] + '"/></linearGradient></defs><rect width="100" height="100" fill="url(#' + g + ')"/>' + v[2] + '</svg>'; }
function ptypeName(t) { for (var i = 0; i < PTYPES.length; i++) if (PTYPES[i][0] === t) return PTYPES[i]; return PTYPES[0]; }
var PROFS = null;
function profs() {
  if (PROFS) return PROFS;
  PROFS = store('profs');
  if (!PROFS || !PROFS.length) PROFS = [{ id: 'main', name: 'Baki', type: 'main', av: 'k' }, { id: 'kids', name: 'Çocuk', type: 'kids', av: 'kid' }, { id: 'sonic', name: 'Sonic TV', type: 'sonic', av: 'son' }];
  return PROFS;
}
function profById(id) { var l = profs(); for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
function saveProfs() { store('profs', PROFS); }
var PE = { edit: false, cur: null, isNew: false, delArm: 0 };
function renderProfs() {
  var l = profs(), h = '', n = 0;
  var badge = function (t) { return t === 'kids' ? '<b class="pbadge">ÇOCUK</b>' : t === 'sonic' ? '<b class="pbadge ps2">SONIC</b>' : ''; };
  l.forEach(function (p) {
    h += '<button class="f prof' + (PE.edit ? ' editing' : '') + '" data-st="animation-delay:' + (60 + 70 * n++) + 'ms" data-pid="' + esc(p.id) + '"><span class="av avs">' + avSvg(p.av) + badge(p.type) + (PE.edit ? '<i class="pen">✎</i>' : '') + '</span><span class="pn">' + esc(p.name) + '</span></button>';
  });
  if (l.length < 6) h += '<button class="f prof padd" id="p-add" data-st="animation-delay:' + (60 + 70 * n++) + 'ms"><span class="av avadd"><i>+</i></span><span class="pn">Profil ekle</span></button>';
  var box = $('#profs'); box.innerHTML = h; box.classList.toggle('many', l.length >= 6);
  $('#pbar').innerHTML = '<button class="f pmanage' + (PE.edit ? ' on' : '') + '" id="p-edit">' + (PE.edit ? 'Bitti' : 'Profilleri Yönet') + '</button>' + (PE.edit ? '' : '<button class="f pmanage plock" id="p-x18">🔒  Gizli</button>');
  $('#v-profile h1').textContent = PE.edit ? 'Profilleri Yönet:' : 'Kim izliyor?';
  $('#v-profile').classList.toggle('editing', PE.edit);
  box.querySelectorAll('.prof[data-pid]').forEach(function (b) { b.onclick = function () { if (PE.edit) openPedit(b.dataset.pid); else chooseProfileId(b.dataset.pid); }; });
  if ($('#p-x18')) $('#p-x18').onclick = function () { openPin(); };
  if ($('#p-add')) $('#p-add').onclick = function () { openPedit(null); };
  $('#p-edit').onclick = function () { PE.edit = !PE.edit; renderProfs(); setFocus($('#p-edit')); };
}
function chooseProfileId(id) { var p = profById(id); if (!p) return; S.pid = p.id; chooseProfile(p.type); }
function openPedit(id) {
  var p = id ? profById(id) : null;
  PE.isNew = !p; PE.delArm = 0;
  PE.cur = p ? { id: p.id, name: p.name, type: p.type, av: p.av } : { id: 'u' + Date.now().toString(36), name: '', type: 'main', av: AV_ORDER[(profs().length * 3 + 1) % AV_ORDER.length] };
  $('#pe-h').textContent = PE.isNew ? 'Yeni profil' : 'Profili düzenle';
  $('#pe-name').value = PE.cur.name;
  $('#pe-del').style.display = PE.isNew || profs().length < 2 ? 'none' : '';
  $('#pe-types').innerHTML = PTYPES.map(function (t) { return '<button class="f ptype" data-t="' + t[0] + '"><b>' + t[1] + '</b><span>' + t[2] + '</span></button>'; }).join('');
  $('#pe-avs').innerHTML = AV_ORDER.map(function (a) { return '<button class="f pav" data-a="' + a + '"><span class="avs">' + avSvg(a) + '</span></button>'; }).join('');
  $('#pe-types').querySelectorAll('.ptype').forEach(function (b) { b.onclick = function () { PE.cur.type = b.dataset.t; peSync(); }; });
  $('#pe-avs').querySelectorAll('.pav').forEach(function (b) { b.onclick = function () { PE.cur.av = b.dataset.a; peSync(); }; });
  peSync(); msg('#pe-msg', '');
  show('pedit', false); setFocus($('#pe-name'));
}
function peSync() {
  $('#pe-av').innerHTML = avSvg(PE.cur.av);
  $('#pe-types').querySelectorAll('.ptype').forEach(function (b) { b.classList.toggle('on', b.dataset.t === PE.cur.type); });
  $('#pe-avs').querySelectorAll('.pav').forEach(function (b) { b.classList.toggle('on', b.dataset.a === PE.cur.av); });
}
function peSave() {
  var n = ($('#pe-name').value || '').replace(/\s+/g, ' ').trim().slice(0, 14);
  if (!n) { msg('#pe-msg', 'Önce bir isim yaz (OK ile kutuya gir, yaz, sonra OK).'); setFocus($('#pe-name')); return; }
  PE.cur.name = n;
  var l = profs();
  if (PE.isNew) l.push(PE.cur); else { var p = profById(PE.cur.id); p.name = n; p.type = PE.cur.type; p.av = PE.cur.av; }
  saveProfs(); openProfiles(PE.cur.id);
}
function peDel() {
  if (Date.now() - PE.delArm > 3000) { PE.delArm = Date.now(); msg('#pe-msg', '"' + PE.cur.name + '" silinecek. Emin isen Sil\'e tekrar bas.'); return; }
  PROFS = profs().filter(function (p) { return p.id !== PE.cur.id; }); saveProfs(); openProfiles();
}
/* profil ekranının arkasında: listenden öne çıkan bir film (Netflix/HBO gibi) */
var PHERO = { list: null, i: 0 };
function profHero() {
  var bg = $('#pbg'); if (!bg || !S.full) return;
  if (!PHERO.list) {
    var ok = function (x) { return !isAdult(x) && x.logo && catOv(x.cat) !== 'h'; };
    var L = NFTOP.lists || {}, t = [].concat(L.trM || [], L.glM || [], BOX_M.slice(0, 50));
    PHERO.list = boxMatch(S.full.items.movie.filter(ok), t).slice(0, 25);
    if (PHERO.list.length < 3) PHERO.list = newest(S.full.items.movie.filter(ok), 25);
    PHERO.i = Math.floor(Math.random() * Math.max(1, PHERO.list.length));
  }
  var x = PHERO.list[PHERO.i++ % Math.max(1, PHERO.list.length)]; if (!x) return;
  var put = function (img, wide) {
    var im = new Image();
    im.onload = function () {
      bg.classList.remove('on'); bg.classList.toggle('poster', !wide);
      setTimeout(function () { $('#pbg .pbg-i').style.backgroundImage = 'url("' + img + '")'; $('#pbg .pbg-t').innerHTML = '<b>KUZ TV\'DE ŞİMDİ</b><span>' + esc(cleanTitle(x.name)) + '</span>'; bg.classList.add('on'); }, 250);
    };
    im.src = img;
  };
  clearTimeout(PHERO.t); PHERO.t = setTimeout(function () { if (S.view === 'profile' && !PE.edit) profHero(); }, 12000);
  (x.vid ? movieInfo(x) : Promise.resolve({})).then(function (inf) { if (inf && inf.backdrop) put(inf.backdrop, true); else put(x.logo, false); }, function () { put(x.logo, false); });
}

function openProfiles(focusId) {
  if (S.view === 'player') stopPlay();
  S.stack = []; S.prof = null; document.body.classList.remove('kids'); document.body.classList.remove('x18');
  document.body.classList.remove('sonic');
  if (typeof focusId !== 'string') { focusId = null; PE.edit = false; }
  renderProfs();
  $('#v-profile').classList.remove('leaving');
  show('profile', false);
  var pv = $('#v-profile'); pv.classList.remove('anim'); void pv.offsetWidth; pv.classList.add('anim');
  var fid = focusId || S.pid || store('prof') || 'main', fe = document.querySelector('.prof[data-pid="' + fid + '"]') || document.querySelector('#profs .prof');
  setFocus(fe);
}
function chooseProfile(p) {
  if (p !== 'x18') { var cp = profById(S.pid); if (!cp || cp.type !== p) { var m = profs().filter(function (z) { return z.type === p; })[0]; S.pid = m ? m.id : p; } }
  var el = (p === 'x18' ? $('#p-x18') : document.querySelector('.prof[data-pid="' + S.pid + '"]')) || $('#v-profile');
  el.classList.add('picked'); $('#v-profile').classList.add('leaving');
  var go = $('#pgo'), cp0 = p === 'x18' ? null : profById(S.pid);
  $('#pgo .pgo-av').innerHTML = avSvg(cp0 ? cp0.av : 'lock');
  go.classList.add('show'); setTimeout(function () { go.classList.add('on'); }, 260);
  setTimeout(function () { setTimeout(function () { if (!go.classList.contains('on')) go.classList.remove('show'); }, 600); go.classList.remove('on'); var rw = $('#rows'); rw.classList.remove('anim'); void rw.offsetWidth; rw.classList.add('anim'); var nv = $('#nav'); nv.classList.remove('anim'); void nv.offsetWidth; nv.classList.add('anim'); }, 1250);
  setTimeout(function () {
    S.prof = p; if (p !== 'x18') store('prof', S.pid);
    document.body.classList.toggle('kids', p === 'kids'); document.body.classList.toggle('x18', p === 'x18'); document.body.classList.toggle('sonic', p === 'sonic');
    applyProfile(); setNav(); B.tab = 'home'; openBrowse(); setTimeout(function () { pvRun(); pvPublish(); }, 4000); setTimeout(newEpBanner, 2500);
    var nv = $('#nav'); nv.classList.remove('anim'); void nv.offsetWidth; nv.classList.add('anim');
    if (p === 'kids') {
      var n = S.items.live.length + S.items.movie.length + S.items.series.length;
      toast(n ? 'Çocuk bölümü: ' + S.items.series.length + ' çizgi dizi, ' + S.items.movie.length + ' film, ' + S.items.live.length + ' kanal' : 'Listende çocuk içeriği bulunamadı');
    }
    if (p === 'main') { archLoad(); nfTopLoad(); }
    if (p === 'sonic') toast('Sonic TV: ' + S.items.series.length + ' dizi, ' + S.items.movie.length + ' film + YouTube');
    if (p === 'x18' && !(S.items.live.length + S.items.movie.length + S.items.series.length)) toast('Gizli bölümde içerik bulunamadı');
  }, 480);
}
/* şifre ekranı */
var PIN_H = (window.KUZ_SECRETS || {}).pin || ''; /* kilit şifresinin özeti boot.js'te */
function pinHash(t) { var h = 5381; t = String(t).toUpperCase(); for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return (h % 16777216).toString(16); }
var PIN = { v: '', bad: 0, lockUntil: 0 };
function openPin() {
  PIN.v = ''; showPin(); msg('#pin-msg', '');
  show('pin');
  if (!$('#pin-kb').childNodes.length) {
    var K = 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z 1 2 3 4 5 6 7 8 9 0'.split(' ');
    $('#pin-kb').innerHTML = K.map(function (k) { return '<button class="f key" data-k="' + k + '">' + k + '</button>'; }).join('') +
      '<button class="f key w2" data-k="DEL">⌫ Sil</button><button class="f key w2 ok" data-k="OK">Gir ✓</button>';
    $('#pin-kb').querySelectorAll('.key').forEach(function (b) { b.onclick = function () { pinKey(b.dataset.k); }; });
  }
  setFocus($('#pin-kb .key'));
}
function showPin() {
  var d = ''; for (var i = 0; i < Math.max(6, PIN.v.length); i++) d += '<i class="' + (i < PIN.v.length ? 'on' : '') + '"></i>';
  $('#pin-dots').innerHTML = d;
}
function pinKey(k) {
  if (Date.now() < PIN.lockUntil) { msg('#pin-msg', 'Çok fazla yanlış deneme. ' + Math.ceil((PIN.lockUntil - Date.now()) / 1000) + ' sn bekle.'); return; }
  if (k === 'DEL') PIN.v = PIN.v.slice(0, -1);
  else if (k === 'OK') return checkPin();
  else if (PIN.v.length < 12) PIN.v += k;
  showPin();
  if (PIN.v.length === 6 && pinHash(PIN.v) === PIN_H) checkPin();
}
function checkPin() {
  if (pinHash(PIN.v) === PIN_H) { PIN.bad = 0; PIN.v = ''; showPin(); chooseProfile('x18'); return; }
  PIN.bad++; PIN.v = ''; showPin();
  var box = $('#pin-dots'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
  if (PIN.bad >= 3) { PIN.lockUntil = Date.now() + 30000; PIN.bad = 0; msg('#pin-msg', 'Şifre yanlış. 30 sn sonra tekrar dene.'); }
  else msg('#pin-msg', 'Şifre yanlış.');
}
document.addEventListener('keydown', function (e) {
  if (S.view !== 'pin') return;
  var k = e.key || '';
  if (/^[a-zA-Z0-9]$/.test(k)) { pinKey(k.toUpperCase()); e.preventDefault(); e.stopPropagation(); }
  else if (e.keyCode >= 48 && e.keyCode <= 57 && !k) { pinKey(String(e.keyCode - 48)); e.preventDefault(); e.stopPropagation(); }
  else if (k === 'Backspace' && PIN.v) { pinKey('DEL'); e.preventDefault(); e.stopPropagation(); }
}, true);

/* ---------- DERS: 5-6-7. sınıf süreli test ---------- */
var DS = { st: 'grade', g: 0, d: '', qs: [], i: 0, ans: [], t0: 0, dur: 0, timer: null, picked: -1 };
var DCOL = { 'Matematik': ['#3f7bff', 'Mat'], 'Fen Bilimleri': ['#18b36b', 'Fen'], 'Türkçe': ['#ff6b4a', 'Tür'], 'Sosyal Bilgiler': ['#b06bff', 'Sos'], 'İngilizce': ['#ffb300', 'İng'] };
var TEST_N = 10, TEST_SN = 600;
function dShuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function dBest(g, d) { return (store('ders_best') || {})[g + '|' + d]; }
function dRender(html, focusSel) {
  var b = $('#ders-body'); b.innerHTML = html; b.classList.remove('anim'); void b.offsetWidth; b.classList.add('anim');
  setFocus($(focusSel || '#ders-body .f'));
}
function openDers() { S.prof = 'ders'; show('ders', false); dGrade(); }
function dGrade() {
  DS.st = 'grade'; clearInterval(DS.timer);
  dRender('<div class="dh"><div class="logo">KUZ<b>DERS</b></div><h1>Kaçıncı sınıf?</h1></div><div class="dgr">' + [5, 6, 7].map(function (g) {
    var n = 0, best = 0; Object.keys(DERS[g]).forEach(function (d) { var b = dBest(g, d); if (b != null) { n++; best += b; } });
    return '<button class="f dg" data-g="' + g + '"><b>' + g + '</b><span>. sınıf</span><small>' + (n ? 'Ortalama rekor: ' + Math.round(best / n) : 'Henüz test çözülmedi') + '</small></button>';
  }).join('') + '</div><p class="dhelp">Seç ve OK\'e bas  •  Geri: profil ekranı</p>', '.dg[data-g="' + (store('ders_g') || 5) + '"]');
  document.querySelectorAll('.dg').forEach(function (b) { b.onclick = function () { DS.g = +b.dataset.g; store('ders_g', DS.g); dSubject(); }; });
}
function dSubject() {
  DS.st = 'subj'; clearInterval(DS.timer);
  var subs = Object.keys(DERS[DS.g]);
  dRender('<div class="dh"><div class="logo">KUZ<b>DERS</b></div><h1>' + DS.g + '. sınıf • Ders seç</h1></div><div class="dsb">' + subs.map(function (d) {
    var c = DCOL[d], b = dBest(DS.g, d);
    return '<button class="f ds" data-d="' + esc(d) + '"><i data-st="background:' + c[0] + '">' + c[1] + '</i><b>' + esc(d) + '</b><small>' + TEST_N + ' soru • ' + (TEST_SN / 60) + ' dakika</small><em>' + (b != null ? 'Rekor: ' + b + ' puan' : 'Yeni') + '</em></button>';
  }).join('') + '</div><p class="dhelp">Geri: sınıf seçimi</p>');
  document.querySelectorAll('.ds').forEach(function (b) { b.onclick = function () { DS.d = b.dataset.d; dStart(); }; });
}
function dStart() {
  var bank = DERS[DS.g][DS.d];
  DS.qs = dShuffle(bank).slice(0, TEST_N).map(function (q) {
    var o = dShuffle(q[1].map(function (t, k) { return { t: t, ok: k === q[2] }; }));
    return { q: q[0], o: o, sol: q[3] };
  });
  DS.i = 0; DS.ans = []; DS.endT = 0; DS.t0 = Date.now(); DS.dur = TEST_SN * 1000; DS.st = 'test';
  clearInterval(DS.timer); DS.timer = setInterval(dTick, 500);
  dQuestion();
}
function dLeft() { return Math.max(0, DS.dur - (Date.now() - DS.t0)); }
function dTick() {
  if (DS.st !== 'test' && DS.st !== 'ans') { clearInterval(DS.timer); return; }
  var l = dLeft(), e = $('#dtime'), bar = $('#dbar i');
  if (e) { e.textContent = fmt(l); e.classList.toggle('low', l < 60000); }
  if (bar) bar.style.transform = 'scaleX(' + (l / DS.dur) + ')';
  if (l <= 0) { clearInterval(DS.timer); toast('Süre doldu!'); dResult(); }
}
function dQuestion() {
  DS.st = 'test'; DS.picked = -1;
  var q = DS.qs[DS.i], c = DCOL[DS.d];
  dRender('<div class="dtop"><span class="dtag" data-st="background:' + c[0] + '">' + DS.g + '. sınıf • ' + esc(DS.d) + '</span><span class="dnum">Soru ' + (DS.i + 1) + ' / ' + DS.qs.length + '</span><span id="dtime">' + fmt(dLeft()) + '</span></div>' +
    '<div id="dbar"><i data-st="transform:scaleX(' + (dLeft() / DS.dur) + ')"></i></div>' +
    '<div class="dprog">' + DS.qs.map(function (_, k) { var a = DS.ans[k]; return '<i class="' + (k === DS.i ? 'cur' : a == null ? '' : a === -1 ? 'bos' : DS.qs[k].o[a].ok ? 'dog' : 'yan') + '"></i>'; }).join('') + '</div>' +
    '<h2 class="dq">' + esc(q.q) + '</h2><div class="dopts">' + q.o.map(function (o, k) {
      return '<button class="f dop" data-k="' + k + '"><b>' + 'ABCD'[k] + '</b><span>' + esc(o.t) + '</span></button>';
    }).join('') + '</div><div class="drow"><button class="f btn dpass">Boş bırak →</button></div><div id="dsol" class="hide"></div>');
  document.querySelectorAll('.dop').forEach(function (b) { b.onclick = function () { dAnswer(+b.dataset.k); }; });
  $('.dpass').onclick = function () { dAnswer(-1); };
}
function dAnswer(k) {
  if (DS.st !== 'test') return;
  DS.st = 'ans'; DS.ans[DS.i] = k;
  var q = DS.qs[DS.i], right = k >= 0 && q.o[k].ok;
  document.querySelectorAll('.dop').forEach(function (b, j) { b.classList.add('done'); if (q.o[j].ok) b.classList.add('dog'); else if (j === k) b.classList.add('yan'); });
  var p = document.querySelectorAll('.dprog i')[DS.i]; if (p) p.className = k === -1 ? 'bos' : right ? 'dog' : 'yan';
  var sol = $('#dsol'); sol.classList.remove('hide');
  sol.innerHTML = '<div class="dres ' + (right ? 'ok' : 'no') + '">' + (right ? '✓ Doğru!' : k === -1 ? 'Boş bırakıldı' : '✗ Yanlış') + '</div><p><b>Çözüm:</b> ' + esc(q.sol) + '</p>' +
    '<button class="f btn red dnext">' + (DS.i < DS.qs.length - 1 ? 'Sonraki soru →' : 'Sonucu gör') + '</button>';
  $('.dpass').classList.add('hide');
  $('.dnext').onclick = function () { if (DS.i < DS.qs.length - 1) { DS.i++; dQuestion(); } else dResult(); };
  setFocus($('.dnext'));
}
function dResult() {
  clearInterval(DS.timer); DS.st = 'result';
  var d = 0, y = 0, b = 0;
  DS.qs.forEach(function (q, k) { var a = DS.ans[k]; if (a == null || a === -1) b++; else if (q.o[a].ok) d++; else y++; });
  if (!DS.endT) DS.endT = Date.now();
  var puan = Math.round(d * 100 / DS.qs.length), net = Math.max(0, d - y / 3), sure = Math.round((DS.endT - DS.t0) / 1000);
  var all = store('ders_best') || {}, key = DS.g + '|' + DS.d, rekor = all[key] == null || puan > all[key];
  if (rekor) { all[key] = puan; store('ders_best', all); }
  var msgT = puan >= 90 ? 'Harikasın! 🏆' : puan >= 70 ? 'Çok iyi gidiyorsun!' : puan >= 50 ? 'Fena değil, biraz daha tekrar!' : 'Konuyu tekrar edip yeniden dene.';
  dRender('<div class="dresult"><div class="dring" data-st="--p:' + puan + '"><b>' + puan + '</b><span>puan</span></div><div class="drt"><h1>' + msgT + '</h1>' +
    (rekor && puan > 0 ? '<div class="drek">⭐ Yeni rekor!</div>' : '') +
    '<div class="dst"><span class="sd">' + d + '<small>Doğru</small></span><span class="sy">' + y + '<small>Yanlış</small></span><span class="sb">' + b + '<small>Boş</small></span><span class="sn">' + String(Math.round(net * 100) / 100).replace('.', ',') + '<small>Net</small></span></div>' +
    '<p class="dmeta">' + DS.g + '. sınıf • ' + esc(DS.d) + ' • Süre: ' + fmt(sure * 1000) + ' • 3 yanlış 1 doğruyu götürür</p>' +
    '<div class="row">' + (y + b ? '<button class="f btn white drev">Yanlışlarımı gör</button>' : '') + '<button class="f btn red dagain">Yeni test</button><button class="f btn dsub">Ders seç</button></div></div></div>', y + b ? '.drev' : '.dagain');
  if ($('.drev')) $('.drev').onclick = dReview;
  $('.dagain').onclick = dStart; $('.dsub').onclick = dSubject;
}
function dReview() {
  DS.st = 'review';
  var html = '<h1 class="drvh">Yanlış ve boş sorular</h1><div class="scroll" id="drv-sc"><div>';
  DS.qs.forEach(function (q, k) {
    var a = DS.ans[k]; if (a != null && a !== -1 && q.o[a].ok) return;
    var right = q.o.filter(function (o) { return o.ok; })[0].t;
    html += '<button class="f drv"><b>' + (k + 1) + '. ' + esc(q.q) + '</b><span class="' + (a == null || a === -1 ? 'rb' : 'ry') + '">Senin cevabın: ' + (a == null || a === -1 ? 'Boş' : esc(q.o[a].t)) + '</span><span class="rd">Doğru cevap: ' + esc(right) + '</span><em>' + esc(q.sol) + '</em></button>';
  });
  html += '</div></div><div class="row drvb"><button class="f btn red dagain">Yeni test</button><button class="f btn dres2">Sonuca dön</button></div>';
  dRender(html);
  $('.dagain').onclick = dStart; $('.dres2').onclick = function () { dResultBack(); };
}
function dResultBack() { dResult(); }
function dersBack() {
  if (DS.st === 'test' || DS.st === 'ans') {
    if (Date.now() - exitArm < 2500) { clearInterval(DS.timer); dSubject(); return; }
    exitArm = Date.now(); toast('Testten çıkmak için Geri\'ye tekrar bas'); return;
  }
  if (DS.st === 'review') { dResultBack(); return; }
  if (DS.st === 'result') { dSubject(); return; }
  if (DS.st === 'subj') { dGrade(); return; }
  openProfiles();
}
/* ---------- OYUN: Dark Sly ---------- */
function openGame() {
  S.prof = 'game'; show('game', false);
  var fr = $('#game-fr'); fr.src = 'sly.html';
  fr.onload = function () { try { fr.contentWindow.focus(); } catch (e) {} };
  var h = $('#game-hint'); h.classList.remove('off'); setTimeout(function () { h.classList.add('off'); }, 4000);
}
function closeGame() { var fr = $('#game-fr'); fr.src = 'about:blank'; openProfiles(); }
window.addEventListener('message', function (e) { if (e.data === 'kuztv-exit-game' && S.view === 'game') closeGame(); });


$('#pe-save').onclick = peSave; $('#pe-cancel').onclick = function () { openProfiles(PE.cur && PE.cur.id); }; $('#pe-del').onclick = peDel;

if ($('#s-diag-btn')) $('#s-diag-btn').onclick = diagRun;

if ($('#s-wtest')) $('#s-wtest').onclick = function () { setTimeout(whiteTest, 50); };

if ($('#s-prev')) {
  var prevLbl = function () { var m = prevMode(); $('#s-prev').textContent = 'Hareketli tanıtım: ' + (m === 'on' ? 'Açık (sesli)' : m === 'mute' ? 'Açık (sessiz)' : 'Kapalı'); };
  prevLbl();
  $('#s-prev').onclick = function () { var m = prevMode(); store('prev_mode', m === 'on' ? 'mute' : m === 'mute' ? 'off' : 'on'); prevLbl(); };
}

/* ---------- Samsung ana ekran önizlemesi (Smart Hub Preview): K simgesinin üstünde Netflix gibi içerik ---------- */
var PV2 = { at: 0, pend: null };
function pvTile(x, cont) {
  var img = String(x.logo || ''); if (!/^https?:\/\//.test(img)) return null;
  var sub = cont ? (x.ep ? (x.sname || '') + ' • kaldığın yerden' : 'Kaldığın yerden devam et') : (x.k === 'series' ? 'Dizi' : 'Film') + (x.year ? ' • ' + x.year : '');
  return { title: String(cleanTitle(x.ep ? x.name : x.name)).slice(0, 60), subtitle: sub, image_url: img, image_ratio: '2by3',
    action_data: JSON.stringify({ kz: cont ? 'cont' : 'item', id: x.id, k: x.k }), is_playable: !!cont };
}
function pvPublish() {
  if (!window.tizen || S.prof !== 'main' || !S.items || !S.items.movie) return;
  if (Date.now() - PV2.at < 10 * 60000) return; PV2.at = Date.now();
  var secs = [], mk = function (title, l, cont) { var t = []; l.forEach(function (x) { if (t.length < 10) { var v = pvTile(x, cont); if (v) t.push(v); } }); if (t.length) secs.push({ title: title, tiles: t }); };
  try {
    mk('Kaldığın yerden devam et', contItems(), true);
    mk('Yeni eklenen filmler', uniqT(newest(S.items.movie.filter(function (x) { return !isAdult(x) && catOv(x.cat) !== 'h'; }), 60)), false);
    mk('Yeni eklenen diziler', uniqT(newest(S.items.series.filter(function (x) { return !isAdult(x) && catOv(x.cat) !== 'h'; }), 60)), false);
  } catch (e) { return; }
  if (!secs.length) return;
  var json = JSON.stringify({ sections: secs });
  try { if (window.webapis && webapis.preview) webapis.preview.setPreviewData(json, function () {}, function () {}); } catch (e) {}
  try {
    tizen.application.launchAppControl(new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/pick', null, 'image/jpeg', null,
      [new tizen.ApplicationControlData('caller', ['ForegroundApp']), new tizen.ApplicationControlData('preview', [json])]), 'KuzTVapp01.service', function () {}, function () {});
  } catch (e) {}
}
/* önizlemede bir karta basılınca gelen veriyi al */
function pvTake() {
  try {
    var r = tizen.application.getCurrentApplication().getRequestedAppControl(), d = (r && r.appControl && r.appControl.data) || [];
    for (var i = 0; i < d.length; i++) if (d[i].key === 'PAYLOAD') {
      var v = JSON.parse(d[i].value[0]).values; v = typeof v === 'string' ? JSON.parse(v) : v;
      if (v && v.kz) { PV2.pend = v; pvRun(); }
    }
  } catch (e) {}
}
function pvRun() {
  var v = PV2.pend; if (!v || S.prof !== 'main' || !S.items || !(S.items[v.k] || []).length) return;
  PV2.pend = null;
  var x = null;
  if (v.kz === 'cont') contItems().forEach(function (h) { if (!x && h.id === v.id) x = h; });
  if (!x) x = findItem(v);
  if (!x) return;
  if (S.view === 'player') try { stopPlay(); } catch (e) {}
  if (S.view !== 'browse') try { openBrowse(); } catch (e) {}
  setTimeout(function () { openItem(x); }, 150);
}
if (window.tizen) {
  setTimeout(pvTake, 0);
  window.addEventListener('appcontrol', pvTake);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(pvTake, 300); else pvPublish(); });
}
/* açılışta: takip ettiğin dizilerde yeni bölüm varsa haber ver */
function newEpBanner() {
  if (S.prof === 'x18' || S.view !== 'browse' || S.nebShown === pk()) return;
  var l = []; try { l = newEpItems(); } catch (e) {}
  if (!l.length) return;
  S.nebShown = pk();
  var names = l.slice(0, 3).map(function (x) { return cleanTitle(x.name); }).join(', ') + (l.length > 3 ? ' ve ' + (l.length - 3) + ' dizi daha' : '');
  var b = document.getElementById('neb');
  if (!b) { b = document.createElement('div'); b.id = 'neb'; document.body.appendChild(b); }
  b.innerHTML = '<b>🔔 Yeni bölüm geldi</b><span>' + esc(names) + '</span><small>Ana sayfada "Yeni bölümü çıkan dizilerin" sırasında</small>';
  b.className = 'on'; clearTimeout(S.nebT); S.nebT = setTimeout(function () { b.className = ''; }, 7000);
}
/* ---------- platforma girerken kısa açılış animasyonu (her platform kendi renginde; gerçek logo/ses kullanılmaz) ---------- */
var PCOL = { 'Netflix': ['#e50914', '#000'], 'Amazon Prime': ['#00a8e1', '#0f171e'], 'Prime Video': ['#00a8e1', '#0f171e'], 'Disney+': ['#ffffff', '#0b1a55'], 'HBO Max': ['#a35bff', '#12002b'],
  'Apple TV+': ['#ffffff', '#000'], 'Exxen': ['#ffcc00', '#111'], 'BluTV': ['#3d7bff', '#050d24'], 'Gain': ['#ff2d6f', '#16030a'], 'Tabii': ['#18d2b4', '#02201c'], 'TOD': ['#8f3dff', '#0d0420'],
  'Puhu TV': ['#ff7a1a', '#1a0a00'], 'Paramount+': ['#1e6bff', '#020b26'], 'MUBI': ['#ffffff', '#111'], 'FilmBox': ['#f2b705', '#140f00'], 'TV+': ['#ffd400', '#141000'], 'Tivibu': ['#00a3e0', '#00131c'] };
function platIntro(pl, done) {
  if (!pl) return done();
  var c = PCOL[pl.name] || (pl.box ? ['#e50914', '#0a0a0a'] : ['#ffffff', '#101010']);
  var o = document.getElementById('plin');
  if (!o) { o = document.createElement('div'); o.id = 'plin'; document.body.appendChild(o); }
  var letters = String(pl.name).split('').map(function (ch, i) { return '<i data-st="animation-delay:' + (80 + i * 45) + 'ms">' + (ch === ' ' ? '&nbsp;' : esc(ch)) + '</i>'; }).join('');
  o.innerHTML = '<div class="pl-glow"></div><div class="pl-name">' + letters + '</div><div class="pl-bar"></div><div class="pl-sub">' + (pl.series.length + ' dizi  •  ' + pl.movie.length + ' film') + '</div><div class="pl-sweep"></div>';
  o.style.setProperty('--pc', c[0]); o.style.setProperty('--pb', c[1]);
  o.className = ''; void o.offsetWidth; o.className = 'go';
  var fin = false, end = function () { if (fin) return; fin = true; document.removeEventListener('keydown', sk, true); o.className = 'out'; done(); setTimeout(function () { if (o.className === 'out') o.className = ''; }, 500); };
  var sk = function (e) { e.preventDefault(); e.stopPropagation(); end(); };
  document.addEventListener('keydown', sk, true);
  setTimeout(end, 1900);
}

/* =====================================================================
   KUZ TV 3.0 — Netflix TV görünümü (detay sayfası + durdurma menüsü),
   bölümlerin 1-2-3 sırası, Türkçe dublaj > Türkçe altyazı > orijinal önceliği,
   açılışta IPTV giriş kutusu yerine sessiz yeniden bağlanma.
   (Aşağıdaki fonksiyonlar dosyadaki eski aynı adlı fonksiyonların yerine geçer.)
   ===================================================================== */

/* ---------- açılış: kayıtlı hesap varsa giriş kutusu hiç görünmez ---------- */
function bootStart(cfg) {
  var n = 0;
  function waitView(t, showBtn) {
    var w = $('#v-wait'); if (!w) return;
    $('#wait-t').textContent = t;
    $('#wait-acc').classList.toggle('hide', !showBtn);
    if (S.view !== 'wait') { show('wait', false); if (showBtn) setFocus($('#wait-acc')); }
    else if (showBtn && S.focusEl !== $('#wait-acc')) setFocus($('#wait-acc'));
  }
  function go() {
    n++;
    S.cfg = null;
    startWith(cfg, true).then(function () {
      if (S.view === 'wait') openProfiles();
    }, function (e) {
      var auth = /şifre|kullanıcı/i.test(e && e.message || '');
      var wait = Math.min(30, 5 * n);
      waitView((auth ? 'IPTV hesabı şu an giriş kabul etmiyor (üyelik süresi ya da sunucu). ' : 'İnternete / IPTV sunucusuna bağlanılıyor… TV yeni açıldıysa birkaç saniye sürer. ') +
        wait + ' sn sonra kendiliğinden tekrar denenecek.' + (n > 1 ? '  (Deneme ' + n + ')' : ''), n >= 3 || auth);
      clearTimeout(S.bootT); S.bootT = setTimeout(go, wait * 1000);
    });
  }
  go();
}
function startWith(cfg, boot) {
  S.cfg = cfg; S.cfg.key = cfg.type === 'xtream' ? cfg.server + '|' + cfg.user : cfg.m3u;
  S.info = {}; S.prof = null;
  return DB.get(S.cfg.key).then(function (c) {
    if (c && c.items && c.cats) {
      clearTimeout(S.bootT);
      store('cfg', cfg); DB.set('__cfg', cfg);
      S.items = c.items; S.cats = c.cats; indexCats(); snapFull(); openProfiles();
      var had = {}; ['movie', 'series', 'live'].forEach(function (k) { (c.items[k] || []).forEach(function (x) { had[k + x.id] = 1; }); });
      S.refreshing = true; archLoad();
      (function refresh(tries) {
        loadAll(true).then(function () {
          S.refreshing = false;
          var n = { movie: 0, series: 0, live: 0 };
          ['movie', 'series', 'live'].forEach(function (k) { S.full.items[k].forEach(function (x) { if (!had[k + x.id]) n[k]++; }); });
          var parts = []; if (n.movie) parts.push(n.movie + ' film'); if (n.series) parts.push(n.series + ' dizi'); if (n.live) parts.push(n.live + ' kanal');
          toast(parts.length ? 'Güncellendi: ' + parts.join(', ') + ' yeni eklendi' : 'Liste güncel');
          if (S.view === 'browse') { var r = B.row; setTab(B.tab); if (r >= 0) { B.row = Math.min(r, B.rows.length - 1); updBrowse(); } }
        }, function () {
          /* TV açılışında internet geç gelir: kayıtlı listeyle devam et, arkada tekrar dene */
          if (tries < 6) { setTimeout(function () { refresh(tries + 1); }, 10000); return; }
          S.refreshing = false; toast('Sunucuya ulaşılamadı, kayıtlı liste kullanılıyor');
        });
      })(0);
      return;
    }
    return loadAll().then(function () { clearTimeout(S.bootT); store('cfg', cfg); DB.set('__cfg', cfg); openProfiles(); });
  });
}

/* ---------- doğal sıralama: 1, 2, 3 … 10 (1, 10, 2 değil) ---------- */
function epNum(e) {
  if (+e.epn) return +e.epn;
  var m = /s\s?\d+\s?e\s?(\d+)|(\d+)\.?\s*b[öo]l[üu]m|ep(?:isode)?\.?\s*(\d+)/i.exec(String(e.title || e.name || ''));
  return m ? +(m[1] || m[2] || m[3]) : 0;
}
function natCmp(a, b) {
  var x = String(a || '').toLocaleLowerCase('tr').match(/\d+|\D+/g) || [], y = String(b || '').toLocaleLowerCase('tr').match(/\d+|\D+/g) || [];
  for (var i = 0; i < Math.min(x.length, y.length); i++) {
    var p = x[i], q = y[i];
    if (p === q) continue;
    var np = /^\d/.test(p), nq = /^\d/.test(q);
    if (np && nq) return (+p) - (+q);
    return p < q ? -1 : 1;
  }
  return x.length - y.length;
}
function sznCmp(a, b) { var p = parseFloat(a), q = parseFloat(b); if (isNaN(p) || isNaN(q)) return natCmp(a, b); return (p === 0 ? 9999 : p) - (q === 0 ? 9999 : q); }
function buildSeasons(x, info) {
  var inf = (info && info.info) || {};
  var c = S.cfg, base = c.server + '/series/' + encodeURIComponent(c.user) + '/' + encodeURIComponent(c.pass) + '/';
  var eps = (info && info.episodes) || {};
  if (Array.isArray(eps)) { var g = {}; eps.forEach(function (l) { arr(l).forEach(function (e) { var s = String(e.season || 1); (g[s] = g[s] || []).push(e); }); }); eps = g; }
  var seasons = Object.keys(eps).filter(function (s) { return arr(eps[s]).length; }).sort(sznCmp);
  x.seasons = {}; x.inf = inf;
  seasons.forEach(function (s) {
    var seen = {};
    x.seasons[s] = arr(eps[s]).map(function (e) {
      var ei = e.info || {};
      var o = { k: 'movie', ep: true, sid: x.sid, sname: x.name, season: s, epn: +e.episode_num || 0, tmdb: inf.tmdb || inf.tmdb_id || x.tmdb || '', id: 'e' + e.id, cat: x.cat,
        title: e.title, plot: ei.plot || '', logo: ei.movie_image || x.logo, dur: ei.duration || '', rate: ei.rating || '',
        url: base + e.id + '.' + (e.container_extension || 'mp4') };
      if (!o.epn) o.epn = epNum(o);
      return o;
    }).filter(function (o) { if (seen[o.id]) return false; seen[o.id] = 1; return true; })
      .sort(function (a, b) { return (a.epn || 9999) - (b.epn || 9999) || natCmp(a.title, b.title); });
    x.seasons[s].forEach(function (o, i) {
      if (!o.epn) o.epn = i + 1;
      var t = String(o.title || '').replace(/^.*?S\d+\s?E\d+\s*[-–:|]?\s*/i, '').trim();
      if (/^(bölüm|episode|ep\.?)?\s*\d+\.?\s*(bölüm)?$/i.test(t)) t = '';
      if (t && normT(t) === normT(x.name)) t = '';
      o.etitle = t;
      o.name = s + '. Sezon ' + o.epn + '. Bölüm' + (t ? ' – ' + t : '');
    });
  });
  x.seasonKeys = seasons; if (x.sid) SERBY[x.sid] = x;
  return seasons;
}

/* ---------- dil önceliği: Türkçe dublaj > Türkçe altyazı > orijinal (İngilizce) > diğer ---------- */
function ntOf(x) { if (x._nk === undefined || x._nn !== x.name) { x._nn = x.name; x._nk = normT(x.name); } return x._nk; }
function verRank(x) { var d = dubSub(x); if (d === 'dub') return 0; if (d === 'sub') return 1; var l = itemLang(x); return l === 'en' ? 2 : l === 'xx' ? 3 : 4; }
function verKey(x) { return normT(x.sname || x.name); }
function rated(x) { return (S.rate || (S.rate = store('rate_' + pk()) || {}))[verKey(x)] || ''; }
function uniqT(l) {
  var best = {}, order = [];
  l.forEach(function (x) {
    var k = ntOf(x); if (!k) return;
    if (rated(x) === 'down') return;
    if (!(k in best)) { best[k] = x; order.push(k); } else if (verRank(x) < verRank(best[k])) best[k] = x;
  });
  return order.map(function (k) { return best[k]; });
}
/* Türkçesi olmayan film/dizi: orijinal dilde (otomatik Türkçe altyazıyla) yine de listelenir */
function trFallback() {
  if (S._fbFor === S.full) return S._fb;
  var F = S.full, tr = {}, best = {};
  ['movie', 'series'].forEach(function (k) {
    F.items[k].forEach(function (x) { if (isAdult(x)) return; if (!ntOf(x)) return; var key = k + ntOf(x); if (verRank(x) < 2 || itemLang(x) === 'tr') tr[key] = 1; });
    F.items[k].forEach(function (x) {
      if (isAdult(x) || isEvent(x)) return; if (!ntOf(x)) return; var key = k + ntOf(x); if (tr[key]) return;
      var o = catOv(x.cat); if (o === 'h') return;
      if (!best[key] || verRank(x) < verRank(best[key])) best[key] = x;
    });
  });
  var ok = {}; Object.keys(best).forEach(function (k) { ok[best[k].id] = 1; });
  S._fbFor = F; S._fb = ok; return ok;
}
function applyProfile() {
  if (!S.full) return;
  LOK_E++; PRC = {}; S.rate = null;
  if (S.prof === 'kids') { filterAll(function (x) { return langOk(x) && isKid(x); }); S.plats = []; S.box = null; }
  else if (S.prof === 'x18') { filterAll(isAdult); S.plats = []; S.box = null; }
  else if (S.prof === 'sonic') { filterAll(function (x) { return isSonic(x) && !isAdult(x); }); S.plats = []; S.box = null; }
  else {
    var fb = trFallback();
    filterAll(function (x) { return !isAdult(x) && (langOk(x) || fb[x.id] || (collOf(x) === 'kore' && ['ko', 'en', 'xx', 'tr'].indexOf(itemLang(x)) > -1)); });
  }
  sortCatsByLang(); indexCats();
  if (S.prof !== 'kids' && S.prof !== 'x18' && S.prof !== 'sonic') buildPlatforms();
  if (S.cfg) { S.fav = store('fav_' + pk()) || []; S.hist = store('hist_' + pk()) || []; S.seen = null; }
}
function verLabel(x) { var d = dubSub(x); if (d === 'dub') return 'TR DUBLAJ'; if (d === 'sub') return 'TR ALTYAZI'; return x.k === 'live' ? '' : 'ORİJİNAL'; }
function badgeOf(x) {
  var b = '';
  if (TOPSET[x.id]) b += '<b class="t10">TOP<br>10</b>';
  var rt = x.k !== 'live' && rateOf(x); if (rt >= 1) b += '<b class="imdb' + (rt >= 8 ? ' hi' : '') + '">★ ' + rt.toFixed(1) + '</b>';
  if (x.k === 'movie' || x.k === 'series') { var vl = verLabel(x); if (vl) b += '<b class="vl v' + verRank(x) + '">' + vl + '</b>'; }
  var ne = newEp(x), now = Date.now() / 1000;
  if (ne) b += '<b class="nb">' + (/sezon/i.test(String(ne)) ? 'Yeni Sezon' : 'Yeni Bölüm') + '</b>';
  else if (x.added && now - x.added < 14 * 86400 && x.k !== 'live') b += '<b class="nb">Yeni Eklendi</b>';
  return b;
}
/* aynı yapımın IPTV listesindeki diğer sürümleri (dublaj / altyazılı / orijinal) */
function versionsOf(x) {
  var k = x.ep ? 'series' : x.k, key = normT(x.ep ? x.sname : x.name), F = S.full || S;
  if (!key || (k !== 'movie' && k !== 'series')) return [];
  var l = F.items[k].filter(function (y) { return ntOf(y) === key && !isAdult(y); });
  var seen = {};
  return l.sort(function (a, b) { return verRank(a) - verRank(b); }).filter(function (y) { var t = verRank(y) + '|' + (verRank(y) > 1 ? itemLang(y) : ''); if (seen[t]) return false; seen[t] = 1; return true; });
}
function verName(y) { var r = verRank(y); return r === 0 ? 'Türkçe dublaj' : r === 1 ? 'Türkçe altyazılı' : langName(itemLang(y) === 'xx' ? 'en' : itemLang(y)).replace('Diğer / dilsiz', 'Orijinal') + ' (Orijinal)' + (TRS.on ? ' + Türkçe alt yazı' : ''); }

/* ---------- puanlama (Bana göre değil / Bunu sevdim / Buna bayıldım) ---------- */
var ICO = {
  down: '<svg viewBox="0 0 24 24"><path d="M15 3H6c-.8 0-1.5.5-1.8 1.2l-3 7c-.1.3-.2.5-.2.8v2c0 1.1.9 2 2 2h6.3l-1 4.6v.3c0 .4.2.8.4 1.1l1.1 1L16 16.4c.4-.4.6-.9.6-1.4V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M9 21h9c.8 0 1.5-.5 1.8-1.2l3-7c.1-.3.2-.5.2-.8v-2c0-1.1-.9-2-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1l-1.1-1L8 7.6c-.4.4-.6.9-.6 1.4V19c0 1.1.9 2 2 2zM1 21h4V9H1v12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  love: '<svg viewBox="0 0 28 24"><path d="M7 21h8c.7 0 1.3-.4 1.6-1l2.6-6.1c.1-.2.1-.4.1-.7v-1.7c0-1-.8-1.7-1.7-1.7h-5.4l.8-4v-.3c0-.4-.1-.7-.4-.9l-.9-.9-5.6 5.6c-.3.3-.5.8-.5 1.2v8.6c0 1 .8 1.8 1.7 1.8zM1 21h3V10.5H1V21z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M13 6.5l3-3 .9.9c.3.2.4.5.4.9v.3l-.8 4h5.4c.9 0 1.7.8 1.7 1.7v1.7c0 .3 0 .5-.1.7l-2.6 6.1c-.3.6-.9 1-1.6 1h-1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  more: '<svg viewBox="0 0 24 24"><rect x="7" y="3" width="14" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 7v9.5c0 .8.7 1.5 1.5 1.5H17" fill="none" stroke="currentColor" stroke-width="2"/><path d="M1 11v9.5c0 .8.7 1.5 1.5 1.5H13" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  lang: '<svg viewBox="0 0 24 24"><path d="M3 4h18v13H9l-5 4v-4H3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 9h10M7 12.5h7" stroke="currentColor" stroke-width="2"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="2.4"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>',
  restart: '<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.1-5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M4 3v5h5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>',
  coll: '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 5v15M12 5v15M17 5v15" stroke="currentColor" stroke-width="1.6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M20 12H5M11 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  replay: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 8.5v7l5.5-3.5z" fill="currentColor"/><path d="M12 3a9 9 0 0 0-6.4 2.6" stroke="currentColor" stroke-width="2"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M5 5l10 7-10 7z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M19 5v14" stroke="currentColor" stroke-width="2.4"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" fill="currentColor"/></svg>'
};
var RATE_TXT = { down: 'Bana göre değil', up: 'Bunu sevdim', love: 'Buna bayıldım' };
function setRate(x, v) {
  var m = S.rate || (S.rate = store('rate_' + pk()) || {}), k = verKey(x), base = x.ep ? (findSeries(x.sid) || x) : x;
  m[k] = m[k] === v ? '' : v; if (!m[k]) delete m[k];
  store('rate_' + pk(), m);
  var lg = rateLog().filter(function (z) { return z !== k; }); if (m[k]) lg.unshift(k); store('rateo_' + pk(), lg.slice(0, 40));
  if (m[k] === 'love' && !isFav(base)) toggleFav(base);
  toast(!m[k] ? 'Puan kaldırıldı' : m[k] === 'down' ? 'Anlaşıldı: buna benzer içerikleri öne çıkarmayacağız' : m[k] === 'love' ? 'Buna bayıldın! Listene de eklendi' : 'Bunu sevdin — benzerlerini öne çıkaracağız');
  return m[k] || '';
}

/* ---------- DETAY SAYFASI (Netflix TV görünümü) ---------- */
function collBase(n) {
  var t = cleanTitle(n).replace(/\s+(19|20)\d\d\s*$/, '');
  var b = t.split(/\s*[:–\-]\s+|\s*:\s*|\s+(?:book|kitap|part|bölüm|chapter)\s+|\s+(?:ii|iii|iv|v|vi|vii|viii|2|3|4|5|6|7|8)(?:\s|$)/i)[0].trim();
  return b.length >= 3 ? b : '';
}
function collFor(x) {
  var I = S.items, base = collBase(x.name), self = normT(x.name), out = [], title = '';
  if (base) {
    var kb = normT(base);
    out = uniqT(I.series.concat(I.movie).filter(function (y) { var k = normT(y.name); return k !== self && k.indexOf(kb) === 0 && !isEvent(y); }));
    out.sort(function (a, b) { return (yearOf(a) || 9999) - (yearOf(b) || 9999) || natCmp(a.name, b.name); });
    if (out.length) title = base.replace(/(^|\s)\S/g, function (c) { return c.toLocaleUpperCase('tr'); }) + ' Koleksiyonu';
  }
  if (!out.length) {
    var g = (genreOf(x) || '').split(/[,\/&]/)[0].trim();
    if (g) {
      var gl = nz(g), pool = x.k === 'series' ? I.series : I.movie;
      out = uniqT(newest(pool.filter(function (y) { return normT(y.name) !== self && nz(y.genre || '').indexOf(gl) > -1; }), 60)).slice(0, 20);
      if (out.length) title = 'Benzer ' + (x.k === 'series' ? 'diziler' : 'filmler');
    }
  }
  return { title: title, items: out.slice(0, 24) };
}
function openDetail(x) {
  S.det = x; S.detEp = null;
  $('#d-bg').classList.remove('on');
  var vd = $('#v-detail'); vd.classList.add('pre');
  show('detail');
  setTimeout(function () { vd.classList.remove('pre'); }, 40);
  $('#d-sc').scrollTop = 0;
  $('#d-t').textContent = cleanTitle(x.name) || x.name;
  $('#d-t').classList.toggle('long', (cleanTitle(x.name) || x.name).length > 22);
  $('#d-et').textContent = ''; $('#d-adv').innerHTML = ''; $('#d-cast').innerHTML = ''; S.detTrailer = '';
  $('#d-p').textContent = x.plot || '';
  $('#d-seasons').innerHTML = ''; $('#d-eps').innerHTML = ''; $('#d-eph').classList.add('hide');
  setBg(x.backdrop || x.logo);
  detailMeta(x, {}); detailRate(x); detailColl(x);
  detailButtons(x);
  setFocus($('#d-btns .dplay') || focusables()[0]);
  if (S.cfg.type !== 'xtream') return;
  if (x.k === 'movie' && x.vid) movieInfo(x).then(function (i) {
    if (S.det !== x) return; if (i.plot) $('#d-p').textContent = i.plot; if (i.backdrop) setBg(i.backdrop); detailMeta(x, i); detailExtra(x, i.raw || {});
    var age = i.age || i.mpaa_rating || i.mpaa || ''; if (age) $('#d-adv').innerHTML = '<span class="age">' + esc(String(age).replace(/^\s*(\d+).*/, '$1+')) + '</span>';
  });
  if (x.k === 'series' && x.sid) {
    loading(true);
    xtApi('get_series_info', '&series_id=' + x.sid).then(function (info) {
      loading(false); if (S.det !== x) return;
      var inf = (info && info.info) || {};
      if (inf.plot) x.plot = x.plot || inf.plot;
      if (arr(inf.backdrop_path)[0]) setBg(arr(inf.backdrop_path)[0]);
      var seasons = buildSeasons(x, info);
      detailExtra(x, inf);
      detailMeta(x, { year: year(inf.releaseDate || inf.release_date || ''), genre: inf.genre, seasons: seasons.length });
      var age = inf.age || inf.mpaa_rating || ''; if (age) $('#d-adv').innerHTML = '<span class="age">' + esc(String(age).replace(/^\s*(\d+).*/, '$1+')) + '</span>';
      (function () { var L0 = x.seasons[seasons[0]] || [], e0 = L0[0]; if (!e0) return;
        probeSrc(e0.url).then(function (r) { if (r === 'bad' && S.det === x) { var w = document.createElement('div'); w.className = 'badwarn'; w.textContent = '⚠ Bu dizinin bölümleri IPTV sağlayıcında şu an bozuk görünüyor; açılmayabilir. Kuz TV açarken yedek kaynak arar.'; var p = $('#d-p'); if (p && !$('#v-detail .badwarn')) p.parentNode.insertBefore(w, p); } }); })();
      if (!seasons.length) { $('#d-eps').innerHTML = '<p class="msg">Bu dizide bölüm bulunamadı.</p>'; $('#d-p').textContent = x.plot || inf.plot || ''; return; }
      var foc = S.focusEl && S.focusEl.closest('#v-detail') ? S.focusEl.dataset.a : null;
      detailButtons(x);
      var last = lastEpisode(x), start = last ? last.season : seasons[0];
      detailEpText(x);
      $('#d-eph').classList.remove('hide');
      $('#d-seasons').innerHTML = seasons.length > 1 ? seasons.map(function (s) { return '<button class="f btn" data-s="' + esc(s) + '">' + (s === '0' ? 'Özel bölümler' : s + '. Sezon') + '</button>'; }).join('') : '';
      $('#d-seasons').querySelectorAll('button').forEach(function (b) { b.onclick = function () { showSeason(x, b.dataset.s); }; });
      showSeason(x, start, true);
      var fb = foc && document.querySelector('#d-btns [data-a="' + foc + '"]');
      setFocus(fb || $('#d-btns .dplay') || focusables()[0]);
    }, function (e) { loading(false); $('#d-eps').innerHTML = '<p class="msg">' + esc(e.message) + '</p>'; });
  }
}
function detailEpText(x) {
  var e = (x.seasons && (lastEpisode(x) || x.seasons[x.seasonKeys[0]][0])) || null;
  S.detEp = e;
  if (!e) return;
  $('#d-et').textContent = e.etitle || (e.season + '. Sezon ' + e.epn + '. Bölüm');
  var pt = e.plot || x.plot || (x.inf && x.inf.plot) || ''; $('#d-p').textContent = pt;
  trPlot(pt, function (t) { if (S.det === x && S.detEp === e) $('#d-p').textContent = t; });
}
function detailMeta(x, i) {
  var m = [], y = x.year || i.year || yearOf(x) || '', g = (x.genre || i.genre || '').split(/[,\/]/)[0].trim();
  if (y) m.push('<span>' + esc(y) + '</span>');
  if (g) m.push('<span>' + esc(g) + '</span>');
  else m.push('<span>' + (x.k === 'series' ? 'Dizi' : 'Film') + '</span>');
  var sn = i.seasons || (x.seasonKeys && x.seasonKeys.length);
  if (x.k === 'series' && sn) m.push('<span>' + sn + ' Sezon</span>');
  if (i.dur) m.push('<span>' + esc(String(i.dur).replace(/^(\d+):(\d+):\d+$/, function (a, h, mm) { return (+h ? +h + ' sa ' : '') + (+mm) + ' dk'; })) + '</span>');
  var rt = rateOf(x); if (rt >= 1) m.push('<span class="star">★ ' + rt.toFixed(1) + '</span>');
  var nm = nz(x.name + ' ' + x.cat);
  m.push('<span class="bx">' + (/4k|uhd|2160/.test(nm) ? '4K' : 'HD') + '</span>');
  var vl = verLabel(x); if (vl) m.push('<span class="bx v' + verRank(x) + '">' + vl + '</span>');
  $('#d-m').innerHTML = m.join('<i class="dot">•</i>').replace(/<i class="dot">•<\/i>(<span class="(bx|star))/g, '$1');
}
function detailRate(x) {
  var el = $('#d-rate'), cur = rated(x);
  el.innerHTML = ['down', 'up', 'love'].map(function (k) { return '<button class="f rb' + (cur === k ? ' on' : '') + '" data-r="' + k + '" title="' + RATE_TXT[k] + '">' + ICO[k] + '<span class="rl">' + RATE_TXT[k] + '</span></button>'; }).join('');
  el.querySelectorAll('.rb').forEach(function (b) { b.onclick = function () { setRate(x, b.dataset.r); detailRate(x); setFocus(el.querySelector('[data-r="' + b.dataset.r + '"]')); detailButtons(x); }; });
}
function detailColl(x) {
  var c = collFor(x), el = $('#d-coll');
  S.detColl = c.items;
  if (!c.items.length) { el.innerHTML = ''; el.classList.add('hide'); return; }
  el.classList.remove('hide');
  el.innerHTML = '<div class="ch">' + ICO.coll + '<span>' + esc(c.title) + '</span></div><div class="cs">' +
    c.items.map(function (y, i) { return '<button class="f ct' + (y.logo ? '' : ' noimg') + '" data-i="' + i + '">' + (y.logo ? '<img alt="" src="' + esc(y.logo) + '" data-err="hide">' : '') + '<span>' + esc(cleanTitle(y.name) || y.name) + '</span></button>'; }).join('') + '</div>';
  applySt(el);
  el.querySelectorAll('.ct').forEach(function (b) { b.onclick = function () { var y = S.detColl[+b.dataset.i]; if (y) openDetail(y); }; });
}
function lastEpisode(x) {
  if (!x.seasons) return null;
  var ks = x.seasonKeys || Object.keys(x.seasons).sort(sznCmp);
  var h = S.hist.filter(function (y) { return y.sid == x.sid; })[0]; if (!h) return null;
  for (var si = 0; si < ks.length; si++) { var s = ks[si], l = x.seasons[s] || []; for (var i = 0; i < l.length; i++) if (l[i].id === h.id) {
    if (h.dur && h.pos >= h.dur * 0.95) { if (l[i + 1]) return l[i + 1]; var nx = x.seasons[ks[si + 1]]; return nx ? nx[0] : l[i]; }
    return l[i]; } }
  return null;
}
function detailButtons(x) {
  var b = [], el = $('#d-btns');
  if (x.k === 'movie' || !x.sid) {
    var r = resumePos(x);
    b.push(['play', ICO.play + '<span>' + (r ? 'Devam et  •  ' + Math.max(1, Math.round(((histOf(x).dur || 0) - r) / 60000)) + ' dk kaldı' : 'Oynat') + '</span>', 'dplay']);
    if (r) b.push(['restart', ICO.restart + '<span>Baştan başla</span>', 'dl']);
  } else if (x.seasons) {
    var e = lastEpisode(x) || x.seasons[x.seasonKeys[0]][0], h = e && histOf(e), rem = h && h.dur && h.pos > 30000 && h.pos < h.dur * 0.95;
    b.push(['eplay', ICO.play + '<span>' + (rem ? 'Devam et' : 'Oynat') + ': ' + e.season + '. Sezon: ' + e.epn + '. Bölüm</span>', 'dplay']);
    if (rem) b.push(['erestart', ICO.restart + '<span>Bölümü baştan başlat</span>', 'dl']);
    b.push(['more', ICO.more + '<span>Daha Fazla Bölüm</span>', 'dl']);
  } else {
    b.push(['wait', ICO.play + '<span>Bölümler yükleniyor…</span>', 'dplay']);
  }
  if (S.detTrailer && S.det === x) b.push(['trailer', ICO.replay + '<span>Fragmanı izle</span>', 'dl']);
  var vs = versionsOf(x);
  b.push(['lang', ICO.lang + '<span>Seslendirme ve Alt Yazı' + (vs.length > 1 ? '  <small>' + vs.length + ' sürüm</small>' : '') + '</span>', 'dl']);
  b.push(['fav', (isFav(x) ? ICO.check : ICO.list) + '<span>' + (isFav(x) ? 'Listemde' : 'Listeme ekle') + '</span>', 'dl']);
  el.innerHTML = b.map(function (a) { return '<button class="f ' + a[2] + '" data-a="' + a[0] + '">' + a[1] + '</button>'; }).join('');
  el.querySelectorAll('button').forEach(function (btn) {
    btn.onclick = function () {
      var a = btn.dataset.a;
      if (a === 'play') play(x, [x], 0, resumePos(x));
      else if (a === 'restart') play(x, [x], 0, 0);
      else if (a === 'eplay' || a === 'erestart') { var e = lastEpisode(x) || x.seasons[x.seasonKeys[0]][0]; var l = x.seasons[e.season]; play(e, l, l.indexOf(e), a === 'erestart' ? 0 : resumePos(e)); }
      else if (a === 'more') { var cur = $('#d-eps .ep.cur') || $('#d-eps .ep'); if (cur) setFocus(cur); }
      else if (a === 'lang') openLangPop(x);
      else if (a === 'trailer') openYT({ k: 'yt', id: 'tr_' + S.detTrailer, vid: S.detTrailer, name: (cleanTitle(x.name) || x.name) + ' • Fragman', sub: '' });
      else if (a === 'fav') { toggleFav(x); detailButtons(x); setFocus($('#d-btns [data-a="fav"]')); }
    };
  });
}
function showSeason(x, s, keepFocus) {
  var list = x.seasons[s], le = lastEpisode(x);
  $('#d-seasons').querySelectorAll('button').forEach(function (b) { b.classList.toggle('red', b.dataset.s === String(s)); });
  $('#d-eps').innerHTML = list.map(function (e, i) {
    var h = histOf(e), pb = h && h.dur ? '<div class="pb"><i data-st="width:' + Math.min(100, Math.round(100 * h.pos / h.dur)) + '%"></i></div>' : '';
    return '<button class="f ep' + (le && le.id === e.id ? ' cur' : '') + '" data-i="' + i + '"><span class="eno">' + e.epn + '</span><img src="' + esc(e.logo || '') + '" data-err="hide"><div><div class="en">' + esc(e.etitle || (e.epn + '. Bölüm')) + (e.dur ? '<small>' + esc(String(e.dur).replace(/^0?(\d+):(\d+):\d+$/, function (a, hh, mm) { return (+hh ? +hh + ' sa ' : '') + (+mm) + ' dk'; })) + '</small>' : '') + '</div>' +
      (e.plot ? '<div class="ed">' + esc(e.plot) + '</div>' : '') + pb + '</div></button>';
  }).join('');
  applySt($('#d-eps'));
  $('#d-eps').querySelectorAll('.ep').forEach(function (b) { b.onclick = function () { var e = list[+b.dataset.i]; play(e, list, +b.dataset.i, resumePos(e)); }; });
  if (!keepFocus) setFocus($('#d-eps .ep.cur') || $('#d-eps .ep'));
}
/* Seslendirme ve Alt Yazı penceresi: aynı yapımın sürümleri + otomatik Türkçe altyazı */
function openLangPop(x) {
  var vs = versionsOf(x), p = $('#d-lang'), curK = x.ep ? x.sname : x.name;
  var h = '<h3>Seslendirme ve Alt Yazı</h3><p class="lh">Kuz TV önce Türkçe dublajı, yoksa Türkçe altyazılıyı, ikisi de yoksa orijinal dili otomatik Türkçe altyazıyla açar.</p><div class="lv">';
  h += vs.map(function (y, i) { var on = y.id === x.id; return '<button class="f lo' + (on ? ' on' : '') + '" data-i="' + i + '">' + (on ? ICO.check : '<i></i>') + '<span>' + esc(verName(y)) + '</span><small>' + esc(y.cat || '') + '</small></button>'; }).join('');
  if (!vs.length) h += '<p class="lh">Bu yapımın IPTV listende başka sürümü yok.</p>';
  h += '</div><button class="f lo tro" data-a="tr">' + (TRS.on ? ICO.check : '<i></i>') + '<span>Yabancı dilde otomatik Türkçe alt yazı: ' + (TRS.on ? 'Açık' : 'Kapalı') + '</span></button>';
  h += '<p class="lh">İzlerken OK ile durdurunca da ses ve alt yazıyı değiştirebilirsin.</p>';
  p.innerHTML = h; p.classList.remove('hide'); S.langPop = true;
  p.querySelectorAll('.lo').forEach(function (b) {
    b.onclick = function () {
      if (b.dataset.a === 'tr') { TRS.on = !TRS.on; store('trsub_on', TRS.on); openLangPop(x); setFocus($('#d-lang .tro')); return; }
      var y = vs[+b.dataset.i]; closeLangPop(); if (y && y.id !== x.id) { openDetail(y); toast(verName(y) + ' sürümü açıldı'); }
    };
  });
  setFocus(p.querySelector('.lo.on') || p.querySelector('.lo'));
}
function closeLangPop() { S.langPop = false; $('#d-lang').classList.add('hide'); var b = $('#d-btns [data-a="lang"]'); if (b) setFocus(b); }

/* ---------- OYNATICI: OK ile durdurunca Netflix tarzı menü ---------- */
var PZ = { on: false, r: 2, c: 0, t: null };
function pzRows() {
  var x = S.cur || {}, L = S.playList || [];
  var top = [['back', ICO.back, 'Geri'], ['restart', ICO.replay, 'Baştan başlat']];
  if (x.ep && L[S.playIdx + 1]) top.push(['next', ICO.next, 'Sonraki bölüm']);
  return [top, ['down', 'up', 'love'], ['play'], pzLangs()];
}
function pzLangs() {
  var out = [], x = S.cur || {};
  /* 1) IPTV listesindeki ayrı sürümler (dublaj / altyazılı / orijinal) */
  var vs = versionsOf(x);
  if (vs.length > 1) {
    var curV = x.ep ? findSeries(x.sid) : x, cr = curV ? verRank(curV) : -1;
    vs.forEach(function (y) { var r = verRank(y); out.push({ t: r === 0 ? 'Türkçe' : r === 1 ? 'Türkçe alt yazılı' : verName(y).replace(' + Türkçe alt yazı', '') + (TRS.on ? ' + alt yazı' : ''), on: curV && (y.id === curV.id || (r === cr && r < 2)), v: y }); });
  }
  /* 2) dosyanın içindeki ses / alt yazı parçaları (Samsung TV) */
  if (AV) {
    var t = tracks(), istr = function (z) { return z.lang === 'tur' || z.lang === 'tr'; };
    var ta = t.a.filter(istr)[0], ts = t.s.filter(istr)[0], oa = t.a.filter(function (z) { return !istr(z); })[0];
    var subOn = S.subIdx != null && S.subIdx >= 0 || !!XS.cues;
    if (t.a.length > 1 || t.s.length) {
      if (ta) out.push({ t: 'Türkçe', on: S.audIdx === ta.idx && !subOn, a: ta, s: -1 });
      if (oa) out.push({ t: (oa.name === 'Bilinmiyor' ? 'Orijinal' : oa.name + ' (Orijinal)') + ' + alt yazı', on: S.audIdx === oa.idx && subOn, a: oa, s: ts ? ts.idx : 'tr' });
      if (ta && (ts || t.s.length)) out.push({ t: 'Türkçe + alt yazı', on: S.audIdx === ta.idx && subOn, a: ta, s: ts ? ts.idx : 'tr' });
    }
  }
  if (!out.length || !AV) {
    var on = !!XS.cues;
    if (!out.some(function (o) { return o.on; }) || !vs.length) {
      out.push({ t: 'Alt yazı kapalı', on: !on && !(S.subIdx >= 0), s: -1 });
      out.push({ t: 'Türkçe alt yazı', on: on || S.subIdx >= 0, s: 'tr' });
    }
  }
  out.push({ t: 'Diğer…', other: 1 });
  return out;
}
function pzOpen() {
  if (!S.cur || S.cur.k === 'live') return;
  PZ.on = true; PZ.r = 2; PZ.c = 0;
  $('#v-player').classList.add('pzon');
  $('#osd').classList.add('off'); clearTimeout(osdTimer);
  pzRender();
  clearInterval(PZ.t); PZ.t = setInterval(pzTick, 500);
}
function pzClose(silent) {
  if (!PZ.on) return;
  PZ.on = false; clearInterval(PZ.t);
  $('#v-player').classList.remove('pzon'); $('#pz').classList.add('hide');
}
function pzTitle() {
  var x = S.cur || {};
  if (x.ep && x.season && x.epn) return { big: cleanTitle(x.sname) || x.sname, top: 'S' + x.season + ': B' + x.epn + (x.etitle ? ' "' + x.etitle + '"' : '') };
  if (x.ep) return { big: cleanTitle(x.sname || '') || x.sname || x.name, top: x.name };
  return { big: cleanTitle(x.name) || x.name, top: '' };
}
function pzRender() {
  var R = pzRows(), x = S.cur || {}, tt = pzTitle(), cr = rated(x);
  PZ.R = R; if (PZ.c >= R[PZ.r].length) PZ.c = R[PZ.r].length - 1;
  var f = function (r, c) { return PZ.r === r && PZ.c === c ? ' focus' : ''; };
  var h = '<div class="pz-shade"></div><div class="pz-top">' +
    R[0].map(function (b, i) { return '<button class="pzb ic' + f(0, i) + '" data-r="0" data-c="' + i + '">' + b[1] + '</button>'; }).join('') +
    '<div class="pz-lab">' + (PZ.r === 0 ? esc(R[0][PZ.c][2]).toLocaleUpperCase('tr') : 'SEÇENEKLER') + '</div></div>' +
    '<div class="pz-tr"><div>' + esc(tt.big) + '</div>' + (tt.top ? '<div>' + esc(tt.top) + '</div>' : '') + '</div>' +
    '<div class="pz-mid"><div class="pz-t">' + esc(tt.big) + '</div><div class="pz-rate">' +
    R[1].map(function (k, i) { return '<button class="pzb chip' + (cr === k ? ' on' : '') + f(1, i) + '" data-r="1" data-c="' + i + '">' + ICO[k] + '<span>' + RATE_TXT[k] + '</span></button>'; }).join('') +
    '</div><div class="pz-q">Bundan keyif alıyor musun? Verdiğin puana göre sana buna benzer dizi ve filmleri öne çıkarıp çıkarmayacağımızı belirliyoruz.</div></div>' +
    '<div class="pz-bot"><div class="pz-line"><button class="pzb pp' + f(2, 0) + '" data-r="2" data-c="0">' + ICO.play + '</button><span id="pz-pos"></span>' +
    '<div class="pz-bar"><i id="pz-b"></i><b id="pz-k"></b></div><span id="pz-rem"></span></div>' +
    '<div class="pz-lg">' + R[3].map(function (o, i) { return '<button class="pzb chip' + (o.on ? ' on' : '') + f(3, i) + '" data-r="3" data-c="' + i + '">' + (o.on ? ICO.check : '') + '<span>' + esc(o.t) + '</span></button>'; }).join('') + '</div></div>';
  var el = $('#pz'); el.innerHTML = h; el.classList.remove('hide');
  pzTick();
}
function pzTick() {
  if (!PZ.on) return;
  var t = times(), p = t.dur ? Math.min(1, t.pos / t.dur) : 0;
  var b = $('#pz-b'), k = $('#pz-k'); if (!b) return;
  b.style.width = (p * 100).toFixed(2) + '%'; k.style.left = (p * 100).toFixed(2) + '%';
  $('#pz-pos').textContent = fmt(t.pos);
  $('#pz-rem').textContent = t.dur ? fmt(Math.max(0, t.dur - t.pos)) : '';
}
function pzAct(r, c) {
  var R = PZ.R || pzRows(), x = S.cur;
  if (r === 0) {
    var a = R[0][c][0];
    if (a === 'back') { pzClose(); back(); }
    else if (a === 'restart') { pzClose(); try { if (AV) { AV.seekTo(0); AV.play(); } else { html5.currentTime = 0; html5.play(); } } catch (e) {} osd('Baştan başladı'); }
    else if (a === 'next') { pzClose(); epJump(1); }
    return;
  }
  if (r === 1) { setRate(x, R[1][c]); pzRender(); return; }
  if (r === 2) { pzResume(); return; }
  var o = R[3][c]; if (!o) return;
  if (o.other) { pzClose(); openTracks(); return; }
  if (o.v) { pzSwitchVer(o.v); return; }
  if (o.a) { try { AV.setSelectTrack('AUDIO', o.a.idx); S.audIdx = o.a.idx; } catch (e) {} trkSave('a', o.a.lang); }
  if (o.s === -1) { if (AV) setSub(-1); xsubStop(); $('#subs').innerHTML = ''; trkSave('s', 'off'); }
  else if (typeof o.s === 'number') { xsubStop(); setSub(o.s); trkSave('s', 'tur'); }
  else if (o.s === 'tr') { if (!TRS.on) { TRS.on = true; store('trsub_on', true); } trSubStart(x, true); }
  pzRender();
}
/* başka sürüme (dublaj ↔ altyazılı ↔ orijinal) geç, aynı dakikadan devam et */
function pzSwitchVer(v) {
  var x = S.cur, pos = times().pos;
  if (x.ep) {
    var cur = findSeries(x.sid); if (cur && cur.id === v.id) { pzRender(); return; }
    osd('Sürüm değiştiriliyor…', true);
    xtApi('get_series_info', '&series_id=' + v.sid).then(function (info) {
      var o = { k: 'series', sid: v.sid, name: v.name, logo: v.logo, cat: v.cat }; buildSeasons(o, info);
      var l = o.seasons[x.season] || [], e = l.filter(function (z) { return z.epn === x.epn; })[0];
      if (!e) { osd('Bu bölüm o sürümde yok'); return; }
      pzClose(); play(e, l, l.indexOf(e), pos); toast(verName(v) + ' sürümüne geçildi');
    }, function () { osd('Sürüm açılamadı'); });
  } else { if (v.id === x.id) { pzRender(); return; } pzClose(); play(v, [v], 0, pos); toast(verName(v) + ' sürümüne geçildi'); }
}
function pzResume() { pzClose(); try { if (AV) AV.play(); else html5.play(); } catch (e) {} osd(''); }
function pzKey(k) {
  var R = PZ.R || pzRows();
  if (k === KEY.U) { PZ.r = Math.max(0, PZ.r - 1); PZ.c = PZ.r === 2 ? 0 : PZ.r === 3 ? Math.max(0, R[3].findIndex ? R[3].findIndex(function (o) { return o.on; }) : 0) : 0; if (PZ.c < 0) PZ.c = 0; pzRender(); }
  else if (k === KEY.D) { PZ.r = Math.min(3, PZ.r + 1); PZ.c = 0; if (PZ.r === 3) { for (var i = 0; i < R[3].length; i++) if (R[3][i].on) { PZ.c = i; break; } } pzRender(); }
  else if (k === KEY.L || k === KEY.RW) { if (PZ.r === 2 || k === KEY.RW) { seek(-10); $('#osd').classList.add('off'); pzTick(); } else { PZ.c = Math.max(0, PZ.c - 1); pzRender(); } }
  else if (k === KEY.R || k === KEY.FF) { if (PZ.r === 2 || k === KEY.FF) { seek(10); $('#osd').classList.add('off'); pzTick(); } else { PZ.c = Math.min(R[PZ.r].length - 1, PZ.c + 1); pzRender(); } }
  else if (k === KEY.OK) pzAct(PZ.r, PZ.c);
  else if (k === KEY.PP || k === KEY.PLAY || k === KEY.PAUSE || k === 32) pzResume();
  else if (k === KEY.BACK || k === KEY.ESC || k === 8) pzResume();
  else if (k === KEY.STOP) { pzClose(); back(); }
  else return false;
  return true;
}
function pzClick(e) {
  var b = e.target.closest && e.target.closest('.pzb');
  if (b) { PZ.r = +b.dataset.r; PZ.c = +b.dataset.c; pzAct(PZ.r, PZ.c); return; }
  var bar = e.target.closest && e.target.closest('.pz-bar');
  if (bar) { var r = bar.getBoundingClientRect(), t = times(); if (t.dur && r.width) { var tg = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * t.dur; try { if (AV) AV.seekTo(Math.floor(tg)); else html5.currentTime = tg / 1000; } catch (er) {} pzTick(); } return; }
  if (e.target.closest && e.target.closest('.pz-shade')) pzResume();
}
function togglePause() {
  var lx = S.cur;
  if (lx && lx.k === 'live' && lx.arc && lx.xc) {
    if (S.lp) { var lp = S.lp; S.lp = null;
      if (Date.now() - lp.wall > 4000) { S.ts = { x: lx, at: lp.at, t0: Date.now() }; play(lx, S.playList, S.playIdx, 0); return; } }
    else { S.lp = { at: watchAt(), wall: Date.now() }; }
  }
  try {
    var live = S.cur && S.cur.k === 'live';
    if (AV) { if (AV.getState() === 'PLAYING') { AV.pause(); if (live) osd(S.lp ? '⏸ Duraklatıldı  •  devam edince kaldığın yerden sürer' : '⏸ Duraklatıldı', true); else pzOpen(); } else { AV.play(); pzClose(); osd(''); } }
    else { if (html5.paused) { html5.play(); pzClose(); osd(''); } else { html5.pause(); if (live) osd(S.lp ? '⏸ Duraklatıldı  •  devam edince kaldığın yerden sürer' : '⏸ Duraklatıldı', true); else pzOpen(); } }
  } catch (e) {}
}
document.addEventListener('keydown', function (ev) {
  var k = ev.keyCode;
  if (S.view === 'wait' && (k === KEY.BACK || k === KEY.ESC || k === 8)) { ev.preventDefault(); ev.stopPropagation(); if (Date.now() - exitArm < 2500) exitApp(); else { exitArm = Date.now(); toast('Çıkmak için Geri tuşuna tekrar bas'); } return; }
  if (S.view === 'detail' && S.langPop && (k === KEY.BACK || k === KEY.ESC || k === 8)) { ev.preventDefault(); ev.stopPropagation(); closeLangPop(); return; }
  if (S.view === 'detail' && S.langPop && k === KEY.OK) return;
  if (S.view === 'detail' && S.langPop && k >= 37 && k <= 40) {
    ev.preventDefault(); ev.stopPropagation();
    var L = Array.prototype.slice.call(document.querySelectorAll('#d-lang .f')), i = L.indexOf(S.focusEl);
    if (k === KEY.U) setFocus(L[Math.max(0, i - 1)]); else if (k === KEY.D) setFocus(L[Math.min(L.length - 1, i + 1)]);
    return;
  }
  if (S.view !== 'player' || !PZ.on || S.trkOpen || S.chOpen) return;
  if (pzKey(k)) { ev.preventDefault(); ev.stopPropagation(); }
}, true);

/* ---------- ana sayfa: yeni gelenler 1, 2, 3 … diye numaralı ---------- */
function newRanked(list) {
  var l = uniqT(newest(list.filter(function (x) { return !isEvent(x); }), 300));
  var pics = l.filter(function (x) { return x.logo; });
  return (pics.length >= 10 ? pics : l).slice(0, 20);
}
(function () { var b = $('#wait-acc'); if (b) b.onclick = function () { clearTimeout(S.bootT); store('cfg', null); show('login', false); focusFirst(); }; })();

/* =====================================================================
   KUZ TV 3.1 — kendini güncelleme, cihazlar arası senkron, Girişi Atla /
   Sonraki Bölüm, eksik bilgi tamamlama + fragman, öneri satırları,
   canlı TV program rehberi
   ===================================================================== */

/* ---------- 1) KENDİNİ GÜNCELLEME ----------
   boot.js açılışta en yeni indirilmiş sürümü çalıştırır; burada arka planda yeni sürüm aranır. */
var UPD = { base: store('upd_base') || 'https://bakiserious.github.io/kuztv/', busy: false };
function verNewer(a, b) { a = String(a || '0').split('.'); b = String(b || '0').split('.'); for (var i = 0; i < 3; i++) { if ((+a[i] || 0) !== (+b[i] || 0)) return (+a[i] || 0) > (+b[i] || 0); } return false; }
function updGet(u) {
  return new Promise(function (ok, fail) {
    var x = new XMLHttpRequest(); x.open('GET', u + (u.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(), true); x.timeout = 60000;
    x.onload = function () { if (x.status >= 200 && x.status < 300) ok(x.responseText); else fail(new Error('HTTP ' + x.status)); };
    x.onerror = x.ontimeout = function () { fail(new Error('ağ')); }; x.send();
  });
}
function updCheck(manual) {
  if (UPD.busy) return; UPD.busy = true;
  var bad = ''; try { bad = localStorage.getItem('ktv_upd_bad') || ''; } catch (e) {}
  updGet(UPD.base + 'manifest.json').then(function (t) {
    var m = JSON.parse(t);
    if (!m || !m.v || !verNewer(m.v, APP_VER) || m.v === bad) { UPD.busy = false; if (manual) toast('Kuz TV güncel (sürüm ' + APP_VER + ')'); return; }
    var have = null; try { have = JSON.parse(localStorage.getItem('ktv_upd') || 'null'); } catch (e) {}
    if (have && have.v === m.v) { UPD.busy = false; if (manual) toast('Yeni sürüm ' + m.v + ' hazır, Kuz TV yeniden açılınca gelecek'); return; }
    return Promise.all([updGet(UPD.base + (m.js || 'app.js')), updGet(UPD.base + (m.css || 'style.css')), updGet(UPD.base + (m.html || 'ui.html'))]).then(function (r) {
      if (r[0].indexOf('APP_VER') < 0 || r[2].indexOf('v-player') < 0) throw new Error('eksik dosya');
      try { localStorage.setItem('ktv_upd', JSON.stringify({ v: m.v, js: r[0], css: r[1], html: r[2], at: Date.now() })); } catch (e) { throw new Error('yer yok'); }
      UPD.busy = false;
      if (S.view === 'profile' || S.view === 'wait') { toast('Kuz TV ' + m.v + ' yükleniyor…'); setTimeout(function () { try { location.reload(); } catch (e) {} }, 1500); }
      else toast('Kuz TV ' + m.v + ' indirildi' + (m.notes ? ': ' + m.notes : '') + ' — bir sonraki açılışta gelecek');
    });
  }).catch(function () { UPD.busy = false; if (manual) toast('Güncelleme sunucusuna ulaşılamadı'); });
}
setTimeout(function () { updCheck(false); }, 25000);
setInterval(function () { if (S.view !== 'player') updCheck(false); }, 6 * 3600000);

/* ---------- 2) CİHAZLAR ARASI SENKRON ----------
   Kaldığın yer, Listem ve puanlar aynı IPTV hesabını kullanan bütün cihazlarda ortak.
   Kayıtta IPTV adresi, kullanıcı adı ve şifre YOK: bölüm adreslerinde {S}/{U}/{P} yer tutucusu var. */
var SYNC = { api: store('sync_api') || 'https://api.github.com/repos/', repo: (window.KUZ_SECRETS || {}).syncRepo || '', tok: (window.KUZ_SECRETS || {}).syncTok || (function () { try { return JSON.parse(localStorage.getItem('ktv_synctok') || '""'); } catch (e) { return ''; } })(), id: null, dirty: 0, t: null, busy: false, last: 0, rev: 0 };
function hstr(s) { var h1 = 0x811c9dc5, h2 = 5381; s = String(s); for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619) >>> 0; h2 = ((h2 << 5) + h2 + c) >>> 0; } return ('0000000' + h1.toString(16)).slice(-8) + ('0000000' + h2.toString(16)).slice(-8); }
function syncAcc() { return S.cfg ? hstr('kuztv|' + S.cfg.key) : ''; }
function syncKey(k) { return S.cfg && k.slice(-S.cfg.key.length) === S.cfg.key ? k.slice(0, -S.cfg.key.length) : null; }
function syncable(k) { return /^(hist|fav|rate|rateo|seen)_/.test(k) && S.cfg && syncKey(k) !== null; }
function store(k, v) {
  try {
    if (v === undefined) { var x = localStorage.getItem('ktv_' + k); return x ? JSON.parse(x) : null; }
    localStorage.setItem('ktv_' + k, JSON.stringify(v));
    if (typeof SYNC !== 'undefined' && SYNC && !SYNC.applying && syncable(k)) { var tm = store('synct') || {}; tm[syncKey(k)] = Date.now(); localStorage.setItem('ktv_synct', JSON.stringify(tm)); syncSoon(); }
  } catch (e) { return null; }
}
function credOut(u) { if (!u || !S.cfg || S.cfg.type !== 'xtream') return u; var c = S.cfg; return String(u).split(c.server).join('{S}').split('/' + encodeURIComponent(c.user) + '/' + encodeURIComponent(c.pass) + '/').join('/{U}/{P}/'); }
function credIn(u) { if (!u || !S.cfg || S.cfg.type !== 'xtream') return u; var c = S.cfg; return String(u).split('{S}').join(c.server).split('/{U}/{P}/').join('/' + encodeURIComponent(c.user) + '/' + encodeURIComponent(c.pass) + '/'); }
function cleanList(l, out) { return arr(l).map(function (h) { var o = {}; for (var p in h) if (h.hasOwnProperty(p) && p.charAt(0) !== '_' && p !== 'seasons' && p !== 'inf') o[p] = h[p]; if (o.url) o.url = out ? credOut(o.url) : credIn(o.url); if (o.logo) o.logo = out ? credOut(o.logo) : credIn(o.logo); if (o.alts) delete o.alts; return o; }); }
function syncLocal() {
  var d = {}, tm = store('synct') || {};
  try { for (var i = 0; i < localStorage.length; i++) { var lk = localStorage.key(i); if (lk.indexOf('ktv_') !== 0) continue; var k = lk.slice(4); if (!syncable(k)) continue; var sk = syncKey(k), v = store(k); d[sk] = { t: tm[sk] || 0, v: /^(hist|fav)_/.test(sk) ? cleanList(v, true) : v }; } } catch (e) {}
  return d;
}
function histMerge(a, b) {
  var m = {}; arr(a).concat(arr(b)).forEach(function (h) { if (!h || !h.id) return; var o = m[h.id]; if (!o || (h.at || 0) > (o.at || 0)) m[h.id] = h; });
  return Object.keys(m).map(function (k) { return m[k]; }).sort(function (x, y) { return (y.at || 0) - (x.at || 0); }).slice(0, 60);
}
function syncMerge(remote) {
  var loc = syncLocal(), out = {}, changed = false;
  Object.keys(loc).concat(Object.keys(remote || {})).forEach(function (sk) {
    if (out[sk]) return;
    var L = loc[sk], R = remote && remote[sk];
    if (!R) { out[sk] = L; return; }
    if (!L) { out[sk] = R; changed = true; return; }
    if (/^hist_/.test(sk)) { var mh = histMerge(L.v, R.v); out[sk] = { t: Math.max(L.t, R.t), v: mh }; if (JSON.stringify(mh.map(function (h) { return h.id + (h.at || 0); })) !== JSON.stringify(arr(L.v).map(function (h) { return h.id + (h.at || 0); }))) changed = true; }
    else if (R.t > L.t) { out[sk] = R; changed = true; } else out[sk] = L;
  });
  if (changed) {
    SYNC.applying = true; var tm = store('synct') || {};
    Object.keys(out).forEach(function (sk) { var v = out[sk].v; if (/^(hist|fav)_/.test(sk)) v = cleanList(v, false); store(sk + S.cfg.key, v); tm[sk] = out[sk].t; });
    store('synct', tm); SYNC.applying = false;
    if (S.cfg && S.prof) { S.fav = store('fav_' + pk()) || []; S.hist = store('hist_' + pk()) || []; S.rate = null; S.seen = null; if (S.view === 'browse') { try { refreshContRow(); } catch (e) {} } }
  }
  return out;
}
function b64e(s) { return btoa(unescape(encodeURIComponent(s))); }
function b64d(s) { return decodeURIComponent(escape(atob(String(s).replace(/\s/g, '')))); }
function gh(method, body) {
  return new Promise(function (ok, fail) {
    var x = new XMLHttpRequest(); x.open(method, SYNC.api + SYNC.repo + '/contents/' + syncAcc() + '.json' + (method === 'GET' ? '?t=' + Date.now() : ''), true); x.timeout = 30000;
    x.setRequestHeader('Authorization', 'Bearer ' + SYNC.tok); x.setRequestHeader('Accept', 'application/vnd.github+json');
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    x.onload = function () { var j = null; try { j = JSON.parse(x.responseText || 'null'); } catch (e) {} if (x.status >= 200 && x.status < 300) ok(j); else { var er = new Error('HTTP ' + x.status); er.status = x.status; fail(er); } };
    x.onerror = x.ontimeout = function () { fail(new Error('ağ')); };
    x.send(body ? JSON.stringify(body) : null);
  });
}
function syncNow(again) {
  if (!S.cfg || !SYNC.tok || !SYNC.repo || (SYNC.busy && !again)) return Promise.resolve();
  SYNC.busy = true;
  return gh('GET').then(function (j) { return { sha: j.sha, d: (JSON.parse(b64d(j.content || '')) || {}).d || {} }; }, function (e) { if (e.status === 404) return { sha: null, d: {} }; throw e; })
    .then(function (r) {
      var merged = syncMerge(r.d);
      SYNC.last = Date.now();
      if (JSON.stringify(r.d) === JSON.stringify(merged) && !SYNC.dirty) return;
      SYNC.dirty = 0;
      var body = { message: 'Kuz TV senkron', content: b64e(JSON.stringify({ kuztv: 1, at: Date.now(), d: merged })) }; if (r.sha) body.sha = r.sha;
      return gh('PUT', body).catch(function (e) { if ((e.status === 409 || e.status === 422) && !again) { SYNC.dirty = Date.now(); return syncNow(true); } throw e; });
    }).then(function () { SYNC.busy = false; SYNC.ok = true; }, function () { SYNC.busy = false; SYNC.ok = false; });
}
function syncSoon() { SYNC.dirty = Date.now(); clearTimeout(SYNC.t); SYNC.t = setTimeout(syncNow, 15000); }
setInterval(function () { if (S.cfg && S.view !== 'player' && Date.now() - SYNC.last > 4 * 60000) syncNow(); }, 60000);
document.addEventListener('visibilitychange', function () { if (!document.hidden && S.cfg) setTimeout(syncNow, 1500); });
/* kaldığın yer listesine zaman damgası (senkronda en yeni kazanır) */
function saveHist(pos, dur) {
  var x = S.cur; if (!x) return;
  S.hist = S.hist.filter(function (y) { return y.id !== x.id; });
  S.hist.unshift({ k: x.k, ep: x.ep, sid: x.sid, sname: x.sname, season: x.season, epn: x.epn, etitle: x.etitle, id: x.id, name: x.name, logo: x.logo, url: x.url, cat: x.cat, src: S.curSrc || '', pos: pos || 0, dur: dur || 0, at: Date.now() });
  S.hist = S.hist.slice(0, 60);
  store('hist_' + pk(), S.hist);
  if (x.sid) { var se = seenMap(), sr = findSeries(x.sid); se[x.sid] = sr ? sr.added || 0 : Date.now() / 1000; store('seen_' + pk(), se); }
}

/* ---------- 3) GİRİŞİ ATLA ve SONRAKİ BÖLÜM ---------- */
var SKIP = { on: false, to: 0, x: null };
function skipShow(x, to, learned) {
  SKIP.on = true; SKIP.to = to; SKIP.x = x; SKIP.learned = learned;
  var b = $('#skipbtn'); b.innerHTML = '<span>Girişi Atla</span>'; b.classList.remove('hide');
}
function skipHide() { SKIP.on = false; var b = $('#skipbtn'); if (b) b.classList.add('hide'); }
function skipDo() {
  var x = SKIP.x; if (!x || S.cur !== x) return skipHide();
  var t = times(), to = SKIP.learned ? SKIP.to : t.pos + 85000;
  if (!SKIP.learned) { S.introFrom = Math.max(0, t.pos - 3000); }
  try { if (AV) AV.seekTo(Math.floor(to)); else html5.currentTime = to / 1000; } catch (e) {}
  skipHide(); osd('Giriş atlandı');
  if (!SKIP.learned) introLearn();
}
function introAuto(x, startMs) {
  S.introFrom = null; skipHide(); clearTimeout(S.introA);
  if (!x || !x.ep) return;
  var it = x.sid && store('intro_' + x.sid);
  S.introA = setInterval(function () {
    if (S.cur !== x || S.view !== 'player') { clearInterval(S.introA); skipHide(); return; }
    var t = times(), p = t.pos;
    var win = it ? (p >= it.from - 2000 && p < it.to - 3000) : (p > 15000 && p < 210000 && t.dur > 900000);
    if (win && !SKIP.on && !PZ.on) skipShow(x, it ? it.to : 0, !!it);
    else if (!win && SKIP.on) skipHide();
    if (!win && p > (it ? it.to : 210000)) { clearInterval(S.introA); skipHide(); }
  }, 1000);
}

/* ---------- 4) EKSİK BİLGİ: afiş, Türkçe özet, oyuncular, fragman ---------- */
function looksTr(t) { t = String(t || ''); if (t.length < 20) return true; if (/[çğışöüÇĞİŞÖÜ]/.test(t)) return true; return !/\b(the|and|of|with|when|his|her|their|is|a|to)\b/i.test(t); }
function trPlot(t, cb) { if (!t || looksTr(t)) { cb(t); return; } trText(String(t).slice(0, 1500)).then(function (r) { cb(r || t); }, function () { cb(t); }); }
function infoExtra(x, i) {
  var o = { cast: i.cast || i.actors || '', dir: i.director || '', trailer: String(i.youtube_trailer || i.trailer || '').replace(/^.*(?:v=|youtu\.be\/|embed\/)/, '').replace(/[^A-Za-z0-9_-].*$/, ''), poster: i.movie_image || i.cover_big || i.cover || '' };
  if (o.poster && !x.logo) { x.logo = o.poster; }
  return o;
}
function detailExtra(x, i) {
  var e = infoExtra(x, i), el = $('#d-cast');
  S.detTrailer = e.trailer && e.trailer.length >= 8 ? e.trailer : '';
  var h = '';
  if (e.cast) h += '<div><b>Oyuncular:</b> ' + esc(String(e.cast).split(/\s*,\s*/).slice(0, 5).join(', ')) + '</div>';
  if (e.dir) h += '<div><b>Yönetmen:</b> ' + esc(e.dir) + '</div>';
  el.innerHTML = h;
  if (S.detTrailer && !$('#d-btns [data-a="trailer"]')) detailButtons(x);
  var p = $('#d-p'); if (p && !S.detEp) trPlot(p.textContent, function (t) { if (S.det === x && !S.detEp) p.textContent = t; });
}
/* ana sayfada afişi olmayan kartlar: görünür olanların afişini IPTV'den sor (az ve yavaş) */
var POSQ = { n: 0, tried: {} };
setInterval(function () {
  if (S.view !== 'browse' || !S.cfg || S.cfg.type !== 'xtream' || POSQ.n > 2) return;
  var tiles = document.querySelectorAll('#rows .tile.noimg'), done = 0;
  for (var i = 0; i < tiles.length && done < 3; i++) {
    var t = tiles[i], r = t.getBoundingClientRect(); if (r.bottom < 0 || r.top > 1080 || r.right < 0 || r.left > 1920) continue;
    var x = itemOfTile(t); if (!x || POSQ.tried[x.id] || (x.k !== 'movie' && x.k !== 'series')) continue;
    POSQ.tried[x.id] = 1; done++; POSQ.n++;
    (function (t, x) {
      var p = x.k === 'movie' && x.vid ? xtApi('get_vod_info', '&vod_id=' + x.vid) : x.sid ? xtApi('get_series_info', '&series_id=' + x.sid) : Promise.reject();
      p.then(function (r) { POSQ.n--; var i2 = (r && r.info) || {}, u = i2.movie_image || i2.cover_big || i2.cover || ''; if (!u) return; x.logo = u; if (!document.body.contains(t)) return; t.classList.remove('noimg'); if (!t.querySelector('img')) t.insertAdjacentHTML('afterbegin', '<img alt="" src="' + esc(u) + '" data-err="tile">'); }, function () { POSQ.n--; });
    })(t, x);
  }
}, 2500);

/* ---------- 5) BEĞENDİKLERİNE GÖRE ÖNERİ ---------- */
function rateLog() { return store('rateo_' + pk()) || []; }
function genresOf(x) { return (genreOf(x) || '').toLocaleLowerCase('tr').split(/\s*[,\/&|]\s*/).filter(function (g) { return g && g.length > 2; }); }
function recoScore(y, G, cb, seen) {
  var k = ntOf(y); if (!k || seen[k] || rated(y)) return -1;
  var s = 0, gs = genresOf(y); gs.forEach(function (g) { if (G[g]) s += G[g]; });
  var b = collBase(y.name); if (b && cb[normT(b)]) s += 6;
  if (s <= 0) return -1;
  return s + rateOf(y) / 4 + (y.logo ? 1 : 0) + Math.min(1, (y.added || 0) / (Date.now() / 1000) );
}
function recoRows(add) {
  if (S.prof !== 'main' && S.prof) return;
  var m = S.rate || (S.rate = store('rate_' + pk()) || {}), all = S.items.movie.concat(S.items.series);
  var liked = [], G = {}, cb = {}, seen = {};
  S.hist.forEach(function (h) { var k = normT(h.ep ? h.sname : h.name); if (k) seen[k] = 1; });
  var byKey = {}; all.forEach(function (y) { var k = ntOf(y); if (k && (!byKey[k] || verRank(y) < verRank(byKey[k]))) byKey[k] = y; });
  rateLog().concat(Object.keys(m)).forEach(function (k) { if (liked.indexOf(k) < 0 && (m[k] === 'up' || m[k] === 'love') && byKey[k]) liked.push(k); });
  /* puanı olmasa da çok izlenenler de sinyal */
  S.hist.slice(0, 15).forEach(function (h) { var k = normT(h.ep ? h.sname : h.name); if (byKey[k] && liked.indexOf(k) < 0 && m[k] !== 'down') liked.push(k); });
  if (!liked.length) return;
  liked.slice(0, 12).forEach(function (k, i) { var y = byKey[k], w = (m[k] === 'love' ? 3 : m[k] === 'up' ? 2 : 1) * (i < 3 ? 1.5 : 1); genresOf(y).forEach(function (g) { G[g] = (G[g] || 0) + w; }); var b = collBase(y.name); if (b) cb[normT(b)] = 1; seen[k] = 1; });
  Object.keys(m).forEach(function (k) { if (m[k] === 'down' && byKey[k]) genresOf(byKey[k]).forEach(function (g) { G[g] = (G[g] || 0) - 1.5; }); });
  var pool = uniqT(newest(all.filter(function (y) { return !isEvent(y); }), 3000));
  var sc = pool.map(function (y) { return { y: y, s: recoScore(y, G, cb, seen) }; }).filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.s - a.s; });
  add('Beğendiklerine göre senin için', sc.slice(0, 30).map(function (o) { return o.y; }));
  liked.slice(0, 2).forEach(function (k) {
    var y = byKey[k], gs = genresOf(y), b = collBase(y.name), nb = b ? normT(b) : '';
    var l = pool.filter(function (z) { var kz = ntOf(z); if (kz === k || seen[kz] || rated(z) === 'down') return false; if (nb && kz.indexOf(nb) === 0) return true; var g2 = genresOf(z); return gs.length && g2.some(function (g) { return gs.indexOf(g) > -1; }) && z.k === y.k; }).slice(0, 24);
    if (l.length >= 4) add((m[k] === 'up' || m[k] === 'love' ? 'Çünkü ' : 'İzlediğin için: ') + (cleanTitle(y.name) || y.name) + (m[k] === 'up' || m[k] === 'love' ? ' beğendin' : ''), l);
  });
}

/* ---------- 6) CANLI TV PROGRAM REHBERİ ---------- */
var GD = { list: [], row: 0, top: 0, t: 0, t0: 0, ep: {}, q: [], n: 0, ROWS: 8, PXM: 7.2, SPAN: 180 };
function guideEpg(x) {
  var sid = x.id.slice(1), c = GD.ep[sid];
  if (c && (c.loading || Date.now() - c.at < 600000)) return;
  GD.ep[sid] = { loading: true, at: Date.now(), l: c ? c.l : [] };
  GD.q.push(function () {
    return epgTry(x, 14).then(function (r) {
      var now = Date.now() / 1000 - 4 * 3600;
      GD.ep[sid] = { at: Date.now(), l: arr(r && r.epg_listings).map(function (e) { return { title: b64(e.title), desc: b64(e.description), s: +e.start_timestamp, e: +e.stop_timestamp }; }).filter(function (e) { return e.e > now && e.title; }).sort(function (a, b) { return a.s - b.s; }) };
    }, function () { GD.ep[sid] = { at: Date.now(), l: [] }; });
  });
  guidePump();
}
function guidePump() {
  while (GD.n < 3 && GD.q.length) { GD.n++; GD.q.shift()().then(function () { GD.n--; if (S.view === 'guide') guideRender(); guidePump(); }); }
}
function openGuide(list, title) {
  var g = liveGuide();
  GD.list = list && list.length ? list : g.all.filter(function (y) { return y.k === 'live'; });
  GD.title = title || 'Program rehberi';
  var now = Date.now() / 1000; GD.t0 = Math.floor(now / 1800) * 1800; GD.t = now; GD.row = 0; GD.top = 0;
  if (S.cur && S.cur.k === 'live') { for (var i = 0; i < GD.list.length; i++) if (GD.list[i].id === S.cur.id) { GD.row = i; GD.top = Math.max(0, i - 3); break; } }
  show('guide'); guideRender();
}
function guideProg(x, t) { var c = GD.ep[x.id.slice(1)], l = c ? c.l : []; for (var i = 0; i < l.length; i++) if (l[i].s <= t && l[i].e > t) return { p: l[i], i: i, l: l }; return { p: null, i: -1, l: l }; }
function guideRender() {
  var L = GD.list, el = $('#guide'); if (!el) return;
  var t0 = GD.t0, t1 = t0 + GD.SPAN * 60, now = Date.now() / 1000, W = GD.SPAN * GD.PXM;
  var head = '<div class="g-head"><h1>' + esc(GD.title) + (isTouch() ? '<div class="g-tch"><button data-g="pu">▲</button><button data-g="pd">▼</button><button data-g="l">‹ Önceki</button><button data-g="now">Şimdi</button><button data-g="r">Sonraki ›</button></div><small class="g-tip">Kanala dokun: izle</small>' : '') + '</h1><div class="g-sel" id="g-sel"></div></div>';
  var ruler = '<div class="g-rul"><div class="g-ch0">' + new Date(t0 * 1000).toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</div><div class="g-tl" style="width:' + W + 'px">';
  for (var m = 0; m < GD.SPAN; m += 30) ruler += '<span style="left:' + (m * GD.PXM) + 'px">' + hm(t0 + m * 60) + '</span>';
  ruler += '</div></div>';
  var rows = '';
  for (var r = GD.top; r < Math.min(L.length, GD.top + GD.ROWS); r++) {
    var x = L[r]; guideEpg(x);
    var c = GD.ep[x.id.slice(1)], l = c ? c.l : [], cells = '';
    l.forEach(function (p) {
      if (p.e <= t0 || p.s >= t1) return;
      var a = Math.max(p.s, t0), b = Math.min(p.e, t1), left = (a - t0) / 60 * GD.PXM, w = Math.max(8, (b - a) / 60 * GD.PXM - 6);
      var sel = r === GD.row && p.s <= GD.t && p.e > GD.t, live = p.s <= now && p.e > now;
      cells += '<div class="g-p' + (sel ? ' focus' : '') + (live ? ' now' : '') + (p.e <= now ? ' past' : '') + '" style="left:' + left + 'px;width:' + w + 'px"><b>' + esc(p.title) + '</b><small>' + hm(p.s) + ' – ' + hm(p.e) + '</small></div>';
    });
    if (!cells) cells = '<div class="g-p empty' + (r === GD.row ? ' focus' : '') + '" style="left:0;width:' + (W - 6) + 'px"><b>' + (c && c.loading ? 'Yükleniyor…' : 'Yayın akışı yok') + '</b><small>' + esc(x.name) + '</small></div>';
    rows += '<div data-r="' + r + '" class="g-row' + (r === GD.row ? ' cur' : '') + (S.cur && S.cur.id === x.id ? ' playing' : '') + '"><div class="g-ch">' + (x.logo ? '<img src="' + esc(x.logo) + '" data-err="hide">' : '') + '<span><i>' + (x.no || r + 1) + '</i>' + esc(x.name) + '</span></div><div class="g-cells" style="width:' + W + 'px">' + cells + '</div></div>';
  }
  var nl = now >= t0 && now < t1 ? '<div class="g-now" style="left:' + (380 + (now - t0) / 60 * GD.PXM) + 'px"></div>' : '';
  el.innerHTML = head + ruler + '<div class="g-body">' + rows + nl + '</div>' + (isTouch() ? '' : '<div class="g-help">OK: izle  •  Sağ/Sol: programlar  •  Yukarı/Aşağı: kanallar  •  Geri: çık</div>');
  applySt(el);
  var x0 = L[GD.row], pr = x0 && guideProg(x0, GD.t).p, sel = $('#g-sel');
  if (sel && x0) sel.innerHTML = '<b>' + esc(x0.name) + '</b>' + (pr ? '<div class="gt">' + esc(pr.title) + '  <small>' + hm(pr.s) + ' – ' + hm(pr.e) + (pr.s <= now && pr.e > now ? '  •  ŞİMDİ' : '') + '</small></div><p>' + esc(pr.desc || '') + '</p>' : '<div class="gt">Bilgi yok</div>');
}
function guideKey(k) {
  var L = GD.list, x = L[GD.row], now = Date.now() / 1000; if (!x) return true;
  var g = guideProg(x, GD.t);
  if (k === KEY.U || k === KEY.D || k === KEY.CHUP || k === KEY.CHDN) {
    GD.row = Math.max(0, Math.min(L.length - 1, GD.row + (k === KEY.U || k === KEY.CHUP ? -1 : 1)));
    if (GD.row < GD.top) GD.top = GD.row; if (GD.row >= GD.top + GD.ROWS) GD.top = GD.row - GD.ROWS + 1;
    var ng = guideProg(L[GD.row], GD.t); if (!ng.p && GD.t < now) GD.t = now;
  } else if (k === KEY.R) {
    var nx = g.p ? g.l[g.i + 1] : g.l.filter(function (p) { return p.s > GD.t; })[0];
    GD.t = nx ? nx.s + 1 : GD.t + 1800;
  } else if (k === KEY.L) {
    var pv = g.p ? g.l[g.i - 1] : null;
    GD.t = pv ? pv.s + 1 : GD.t - 1800;
    if (GD.t < now - 3 * 3600) GD.t = now - 3 * 3600;
  } else if (k === KEY.OK) { play(x, L, GD.row, 0); return true; }
  else if (k === KEY.BACK || k === KEY.ESC || k === 8) { back(); return true; }
  else return false;
  var t1 = GD.t0 + GD.SPAN * 60;
  while (GD.t >= t1 - 1200) { GD.t0 += 1800; t1 += 1800; }
  while (GD.t < GD.t0) { GD.t0 -= 1800; }
  guideRender(); return true;
}
document.addEventListener('keydown', function (ev) {
  var k = ev.keyCode;
  if (S.view === 'guide') { if (k >= 37 && k <= 40) { var nw = Date.now(); if (nw - lastArrow < 85) { ev.preventDefault(); ev.stopPropagation(); return; } lastArrow = nw; } if (guideKey(k)) { ev.preventDefault(); ev.stopPropagation(); } return; }
  if (S.view === 'player' && SKIP.on && !PZ.on && !S.trkOpen && !S.chOpen && k === KEY.OK) { ev.preventDefault(); ev.stopPropagation(); skipDo(); return; }
  if (S.view === 'player' && S.nextOn && !PZ.on && !S.trkOpen && k === KEY.OK) { ev.preventDefault(); ev.stopPropagation(); goNextEp(); return; }
}, true);
setInterval(function () { if (S.view === 'guide') guideRender(); }, 60000);

/* ayarlar: güncelleme ve senkron düğmeleri */
(function () {
  var u = $('#s-upd'); if (u) u.onclick = function () { msg('#set-msg', 'Güncelleme aranıyor…'); updCheck(true); };
  var tk = $('#s-synctok'), ts = $('#s-synctoksave');
  if (tk && ts) { tk.value = store('synctok') ? '••••••••••••' : ''; ts.onclick = function () { var v = tk.value.trim(); if (/^github_pat_|^ghp_/.test(v)) { store('synctok', v); SYNC.tok = v; tk.value = '••••••••••••'; msg('#set-msg', 'Senkron anahtarı kaydedildi, eşitleniyor…'); syncNow().then(function () { msg('#set-msg', SYNC.ok ? 'Bu cihaz eşitlendi.' : 'Anahtar kaydedildi ama GitHub\'a ulaşılamadı.'); }); } else msg('#set-msg', 'Anahtar github_pat_ ile başlamalı.'); }; }
  var s = $('#s-sync'); if (s) s.onclick = function () { msg('#set-msg', 'Eşitleniyor…'); syncNow().then(function () { msg('#set-msg', SYNC.ok ? 'Bu cihaz eşitlendi: kaldığın yer, Listem ve puanlar diğer cihazlarla aynı.' : 'Senkron sunucusuna ulaşılamadı, sonra tekrar denenecek.'); }); };
})();
