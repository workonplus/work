// OPS1(요청 3646) CSP 2단계: HTML 보기 칸막이의 안쪽 문서. html-frame.js가 sandbox="allow-scripts"(고유 origin) iframe으로 이 문서를 열고,
// 준비 신호를 받으면 보여 줄 HTML(frameDocument가 만든 것, 맨 앞에 칸막이 CSP)을 postMessage로 한 번 넘긴다.
// srcdoc을 쓰지 않는 까닭: srcdoc·data:·blob: 문서는 Web2 첫 화면의 CSP를 물려받아, 첫 화면이 스크립트를 막으면 HTML 속 스크립트(계산기 등)도 막힌다.
// 이 문서는 별도 주소라 첫 화면 CSP를 물려받지 않고, 자기 meta CSP(html-frame-host.html)만 따른다. 받는 것은 부모 창이 보낸 첫 글 하나뿐이다.
// '그려짐' 신호(이슈 4934번): 써 넣은 문서의 load가 났다는 것을 부모에게 알리는 길은 부모가 준 MessagePort 하나뿐이다.
// 써 넣는 HTML은 믿을 수 없고 이 스크립트와 같은 창에서 돈다. 그래서 port는 이 클로저에만 두고(전역·window 속성·DOM에 두지 않음),
// 보내는 함수는 HTML이 돌기 전에 묶어 두고, 브라우저가 낸 load(isTrusted)만 받는다. 쓰기는 message 처리 밖(setTimeout)에서 한다:
// 처리 안에서 쓰면 HTML 속 스크립트가 window.event.ports로 port를 가져간다.
// '떠남' 신호(이슈 4945번 ②): 문서가 다른 주소로 떠나려는 순간(beforeunload) 같은 port로 알린다. 답이 끝나지 않는 주소는 load가 오지 않아 부모가 이동을 알 길이 없었다.
// '그대로' 답(이슈 4945번 ③): 그린 뒤 문서가 스스로 document.open으로 다시 쓰면 부모에게는 이동과 같은 load로 보인다. 부모가 port로 물으면 답한다 — 이동했으면 이 스크립트와
// port가 사라져 답할 수 없다. 물음의 내용(event)은 읽지 않는다: 읽으면 HTML이 바꿔 둔 getter가 port를 볼 수 있다. document.open이 지운 듣기(떠남·높이)도 이때 다시 건다.
// 떠남 신호는 닫는 쪽으로만 쓰인다(더 오래 두게 하는 신호가 아니다). 신호가 없어도 부모는 load·준비 신호로 전처럼 닫는다.
(function () {
  'use strict';
  function draw(html, port) {
    var send = port.postMessage.bind(port);
    document.open();
    // document.open은 듣기를 모두 지우므로 그 뒤, HTML 속 스크립트가 돌기(write) 전에 건다 → 가장 먼저 불린다.
    addEventListener('load', function drawn(event) {
      if (!event.isTrusted || event.target !== document) return;
      removeEventListener('load', drawn);
      send({type: 'drawn'});
    });
    // 메일·전화 링크는 문서를 떠나지 않는데도(칸막이가 막는다) beforeunload가 난다 → 그 누름 바로 뒤의 것은 알리지 않는다.
    var outside = false;
    function click(event) {
      var link = event.isTrusted && event.target.closest && event.target.closest('a[href]');
      if (!link || !/^(mailto|tel|sms):$/.test(link.protocol)) return;
      outside = true;
      setTimeout(function () { outside = false; }, 500);
    }
    function leaving() { if (!outside) send({type: 'leaving'}); }
    // 같은 함수라 여러 번 걸어도 하나다.
    function arm() { addEventListener('click', click, true); addEventListener('beforeunload', leaving); }
    var tall = 0;
    function height() {
      var d = document.documentElement, b = document.body, h = 0, range;
      if (!d || !b) return;
      h = Math.max(d.scrollHeight, b.scrollHeight);
      if (h <= innerHeight + 1) { // 글이 칸에 다 들어온다: 글의 끝까지만
        range = document.createRange(); range.selectNodeContents(b);
        h = Math.ceil(document.compatMode === 'BackCompat' ? range.getBoundingClientRect().bottom + 8 : d.getBoundingClientRect().height);
      }
      if (h && h !== tall) { tall = h; parent.postMessage({type: 'web2-html-height', height: h}, '*'); }
    }
    arm();
    port.onmessage = function () { arm(); addEventListener('resize', height); tall = 0; send({type: 'same'}); height(); };
    document.write(html);
    document.close();
  }
  function take(event) {
    var data = event.data, port = event.ports[0];
    if (event.source !== parent || !data || data.type !== 'web2-html-frame' || typeof data.html !== 'string' || !port) return;
    removeEventListener('message', take);
    var html = data.html;
    setTimeout(function () { draw(html, port); }, 0);
  }
  addEventListener('message', take);
  // 준비 신호는 이 문서 자체의 load가 끝난 뒤에 보낸다: 부모가 세는 load(안쪽 문서 자체, HTML을 쓴 뒤)가 시간 맞춤에 따라 한 번으로 합쳐지지 않게.
  function ready() { parent.postMessage({type: 'web2-html-frame-ready'}, '*'); }
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready);
})();
