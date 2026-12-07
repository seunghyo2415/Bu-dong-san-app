/**
 * WebView 안에서 실행되는 카카오맵 페이지.
 *
 * 앱 → 지도 : window.__fromApp({ type, ... })   (injectJavaScript 로 호출)
 *   - setMarkers { markers, priceLabel }
 *   - moveTo     { lat, lng, level }
 *   - setMyLocation { lat, lng }
 *   - setTheme   { dark }
 *   - setBusLayer { routes: [{ color, path: [{lat,lng}], stops: [{ name, lat, lng, info }] }] | null }
 * 지도 → 앱 : window.ReactNativeWebView.postMessage(JSON.stringify({ type, ... }))
 *   - ready
 *   - idle        { bbox: { sw, ne }, level }
 *   - markerPress { id, kind, lat, lng }
 *   - mapPress    { lat, lng }
 *   - roadviewPress { lat, lng }  (거리뷰 모드에서 지도를 눌렀을 때)
 *   - busStopPress { name }
 *   - error       { message }
 *
 * 카카오 JavaScript 키는 "공개용" 키라 앱에 들어가도 되지만,
 * 카카오 개발자 콘솔에서 허용 도메인(https://localhost)을 등록해야 동작합니다.
 */
// https 여야 카카오 SDK 가 지도 본체를 https 로 받음 (안드로이드는 http 연결을 기본 차단)
export const MAP_BASE_URL = 'https://localhost';

export function buildKakaoMapHtml(opts: {
  appKey: string;
  center: { lat: number; lng: number };
  level: number;
  dark: boolean;
}) {
  const init = JSON.stringify(opts).replace(/</g, '\\u003c'); // </script> 탈출 방지
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; }
  body { font-family: -apple-system, 'Noto Sans KR', sans-serif; -webkit-tap-highlight-color: transparent; }
  .m { transform: translateY(-4px); cursor: pointer; user-select: none; }
  .cx { background: #1F6FEB; color: #fff; border-radius: 10px; padding: 5px 8px; font-size: 12px;
        line-height: 1.25; text-align: center; box-shadow: 0 2px 6px rgba(0,0,0,.25); white-space: nowrap; position: relative; }
  .cx:after { content: ''; position: absolute; left: 50%; bottom: -6px; margin-left: -6px;
        border: 6px solid transparent; border-bottom: 0; border-top-color: #1F6FEB; }
  .cx b { display: block; font-size: 13px; }
  .cx.ot { background: #8E44AD; }
  .cx.ot:after { border-top-color: #8E44AD; }
  .cx .n { opacity: .9; font-size: 11px; max-width: 96px; overflow: hidden; text-overflow: ellipsis; }
  .rg { background: rgba(21,23,26,.88); color: #fff; border-radius: 999px; padding: 8px 12px; font-size: 13px;
        text-align: center; box-shadow: 0 2px 8px rgba(0,0,0,.3); white-space: nowrap; }
  .rg b { font-size: 14px; }
  .rg .s { display: block; font-size: 11px; opacity: .85; }
  .dark .rg { background: rgba(241,243,245,.92); color: #15171A; }
  .bs { width: 11px; height: 11px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 1px 3px rgba(0,0,0,.35); cursor: pointer; }
  /* 카카오 오버레이 틀은 폭이 0이라 폭을 직접 지정해야 글자가 한 글자씩 줄바꿈되지 않는다 */
  .bt { background: #fff; color: #15171A; border-radius: 10px; padding: 9px 12px; font-size: 14px; line-height: 1.5; box-shadow: 0 2px 10px rgba(0,0,0,.3);
        white-space: pre-line; word-break: keep-all; box-sizing: border-box; width: max-content; min-width: 170px; max-width: min(260px, 72vw);
        max-height: 45vh; overflow-y: auto; transform: translateY(-14px); }
  .me { width: 16px; height: 16px; border-radius: 50%; background: #1F6FEB; border: 3px solid #fff;
        box-shadow: 0 0 0 6px rgba(31,111,235,.25); }
</style>
</head>
<body>
<div id="map"></div>
<script>
(function () {
  var INIT = ${init};
  var map = null, meOverlay = null, busObjs = [], busTip = null;
  if (INIT.dark) document.body.classList.add('dark');

  function send(msg) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
  }
  window.onerror = function (m) { send({ type: 'error', message: String(m) }); };

  function fmtPrice(manwon) {
    if (manwon == null) return '-';
    if (manwon >= 10000) {
      var e = manwon / 10000;
      return (e >= 10 ? e.toFixed(0) : e.toFixed(1).replace(/\\.0$/, '')) + '억';
    }
    return Math.round(manwon).toLocaleString('ko-KR') + '만';
  }

  function el(cls, parts) {
    var d = document.createElement('div');
    d.className = 'm ' + cls;
    parts.forEach(function (p) {
      var s = document.createElement(p[0]);
      if (p[1]) s.className = p[1];
      s.textContent = p[2];
      d.appendChild(s);
    });
    return d;
  }

  // 마커를 id 로 기억해 두고, 바뀐 것만 지우고/추가한다 (지도를 움직일 때 깜빡임·버벅임 줄이기)
  var byKey = {};
  function markerKey(m, priceLabel) {
    return m.kind + ':' + m.id + ':' + (m.kind === 'region' ? m.count + ':' + m.avgPricePerPyeong : priceLabel + ':' + m.recentPrice);
  }
  function makeOverlay(m, priceLabel) {
    var node;
    if (m.kind === 'region') {
      var sub = m.avgPricePerPyeong != null ? '평당 ' + fmtPrice(m.avgPricePerPyeong) : '';
      node = el('rg', [['b', '', m.name + ' ' + m.count + '단지'], ['span', 's', sub]]);
    } else {
      var main = priceLabel === 'price' ? fmtPrice(m.recentPrice)
               : priceLabel === 'pyeong' ? '평당 ' + fmtPrice(m.pricePerPyeong) : '';
      node = el('cx', main ? [['b', '', main], ['div', 'n', m.name]] : [['div', 'n', m.name]]);
      if (m.houseType === 'officetel') node.className += ' ot';
    }
    node.addEventListener('click', function (ev) {
      ev.stopPropagation();
      send({ type: 'markerPress', id: m.id, kind: m.kind, lat: m.location.lat, lng: m.location.lng });
    });
    return new kakao.maps.CustomOverlay({
      position: new kakao.maps.LatLng(m.location.lat, m.location.lng),
      content: node, yAnchor: 1, clickable: true, zIndex: m.kind === 'region' ? 2 : 3
    });
  }
  function setMarkers(markers, priceLabel) {
    var next = {};
    markers.forEach(function (m) {
      var k = markerKey(m, priceLabel);
      next[k] = byKey[k] || makeOverlay(m, priceLabel);
      if (!byKey[k]) next[k].setMap(map);
    });
    Object.keys(byKey).forEach(function (k) { if (!next[k]) byKey[k].setMap(null); });
    byKey = next;
  }

  function reportIdle() {
    var b = map.getBounds(), sw = b.getSouthWest(), ne = b.getNorthEast();
    send({ type: 'idle', level: map.getLevel(),
      bbox: { sw: { lat: sw.getLat(), lng: sw.getLng() }, ne: { lat: ne.getLat(), lng: ne.getLng() } } });
  }

  // 통근버스: 정류장 점만 항상 표시, 정류장을 누르면 그 정류장을 지나는 노선만 노선마다 다른 색으로 표시
  var busLines = [], busStops = {};
  var PICK = ['#E8590C', '#1C7ED6', '#2F9E44', '#AE3EC9', '#D6336C', '#0CA678', '#F08C00', '#5C7CFA', '#862E9C', '#495057'];
  function clearBus() {
    busObjs.forEach(function (o) { o.setMap(null); });
    busObjs = []; busLines = []; busStops = {};
    if (busTip) { busTip.setMap(null); busTip = null; }
  }
  function busSelect(name) {
    var on = {}, hits = [];
    busLines.forEach(function (l) {
      var hit = name != null && l.names.indexOf(name) >= 0;
      if (hit) {
        var col = PICK[hits.length % PICK.length];
        l.line.setOptions({ strokeColor: col });
        l.line.setMap(map);
        hits.push({ color: col, info: l.info });
        l.names.forEach(function (n) { on[n] = true; });
      } else l.line.setMap(null);
    });
    Object.keys(busStops).forEach(function (n) {
      var st = busStops[n];
      st.el.style.opacity = name == null || on[n] ? '1' : '0.35';
      st.el.style.transform = n === name ? 'scale(1.5)' : '';
    });
    return hits;
  }
  function setBusLayer(routes) {
    clearBus();
    if (!routes) return;
    routes.forEach(function (r) {
      var line = new kakao.maps.Polyline({
        path: r.path.map(function (p) { return new kakao.maps.LatLng(p.lat, p.lng); }),
        strokeWeight: 5, strokeColor: r.color, strokeOpacity: 0.9, strokeStyle: 'solid', endArrow: true
      });
      busObjs.push(line);
      busLines.push({ line: line, names: r.stops.map(function (st) { return st.name; }), info: r.stops.length ? r.stops[0].info : '' });
      r.stops.forEach(function (st) {
        if (busStops[st.name]) return;
        var d = document.createElement('div'); d.className = 'bs'; d.style.background = r.color;
        busStops[st.name] = { el: d };
        d.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (busTip) busTip.setMap(null);
          var hits = busSelect(st.name);
          var t = document.createElement('div'); t.className = 'bt';
          var h = document.createElement('div'); h.style.fontWeight = '800'; h.textContent = st.name; t.appendChild(h);
          if (st.note) { var nt = document.createElement('div'); nt.style.cssText = 'font-size:12px;color:#1F6FEB;margin-top:2px'; nt.textContent = st.note; t.appendChild(nt); }
          hits.forEach(function (x) {
            var row = document.createElement('div'); row.style.cssText = 'margin-top:8px;font-size:13px;padding-top:7px;border-top:1px solid #E5E8EB';
            var dot = document.createElement('span');
            dot.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:middle;background:' + x.color;
            row.appendChild(dot); row.appendChild(document.createTextNode(x.info));
            t.appendChild(row);
          });
          busTip = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(st.lat, st.lng), content: t, yAnchor: 1.15, zIndex: 6 });
          busTip.setMap(map);
          send({ type: 'busStopPress', name: st.name });
        });
        var o = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(st.lat, st.lng), content: d, clickable: true, zIndex: 4 });
        o.setMap(map); busObjs.push(o);
      });
    });
  }

  var rvMode = false;
  window.__fromApp = function (msg) {
    if (!map) return;
    if (msg.type === 'setMarkers') setMarkers(msg.markers, msg.priceLabel);
    else if (msg.type === 'moveTo') {
      map.setLevel(msg.level);
      map.setCenter(new kakao.maps.LatLng(msg.lat, msg.lng));
    } else if (msg.type === 'setMyLocation') {
      var pos = new kakao.maps.LatLng(msg.lat, msg.lng);
      if (!meOverlay) {
        var d = document.createElement('div'); d.className = 'me';
        meOverlay = new kakao.maps.CustomOverlay({ position: pos, content: d, zIndex: 5 });
        meOverlay.setMap(map);
      } else meOverlay.setPosition(pos);
    } else if (msg.type === 'setBusLayer') {
      setBusLayer(msg.routes);
    } else if (msg.type === 'setRoadviewMode') {
      // 카카오 로드뷰 길(파란 선)을 지도에 덮고, 누른 곳을 앱에 알려 거리뷰를 연다
      var on = !!msg.on;
      if (on !== rvMode) {
        rvMode = on;
        if (on) map.addOverlayMapTypeId(kakao.maps.MapTypeId.ROADVIEW);
        else map.removeOverlayMapTypeId(kakao.maps.MapTypeId.ROADVIEW);
      }
    } else if (msg.type === 'setTheme') {
      document.body.classList.toggle('dark', !!msg.dark);
    }
  };

  var loadTimer = setTimeout(function () {
    if (!map) send({ type: 'error', message: '지도를 불러오지 못했어요 (시간 초과). 키와 허용 도메인을 확인하세요.' });
  }, 10000);

  var s = document.createElement('script');
  s.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey=' + encodeURIComponent(INIT.appKey);
  s.onerror = function () { send({ type: 'error', message: '카카오맵 SDK를 내려받지 못했어요. 인터넷 연결을 확인하세요.' }); };
  s.onload = function () {
    if (!window.kakao || !kakao.maps) {
      send({ type: 'error', message: '카카오맵 키가 올바르지 않거나 허용 도메인이 등록되지 않았어요.' });
      return;
    }
    kakao.maps.load(function () {
      clearTimeout(loadTimer);
      map = new kakao.maps.Map(document.getElementById('map'), {
        center: new kakao.maps.LatLng(INIT.center.lat, INIT.center.lng), level: INIT.level
      });
      map.setMaxLevel(12);
      kakao.maps.event.addListener(map, 'idle', reportIdle);
      kakao.maps.event.addListener(map, 'click', function (e) {
        if (busTip) { busTip.setMap(null); busTip = null; }
        busSelect(null);
        if (rvMode) { send({ type: 'roadviewPress', lat: e.latLng.getLat(), lng: e.latLng.getLng() }); return; }
        send({ type: 'mapPress', lat: e.latLng.getLat(), lng: e.latLng.getLng() });
      });
      send({ type: 'ready' });
      reportIdle();
    });
  };
  document.head.appendChild(s);
})();
</script>
</body>
</html>`;
}

/** 카카오 지도 레벨(1=가장 가까이 ~ 14=가장 멀리) → 마커 묶음 단위 */
export function levelToMode(level: number): 'sigungu' | 'dong' | 'complex' {
  if (level >= 8) return 'sigungu';
  if (level >= 6) return 'dong';
  return 'complex';
}
