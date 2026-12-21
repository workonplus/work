// OPS1(요청 3646) CSP 2단계: HTML 보기 칸막이의 안쪽 문서. html-frame.js가 sandbox="allow-scripts"(고유 origin) iframe으로 이 문서를 열고,
// 준비 신호를 받으면 보여 줄 HTML(frameDocument가 만든 것, 맨 앞에 칸막이 CSP)을 postMessage로 한 번 넘긴다.
// srcdoc을 쓰지 않는 까닭: srcdoc·data:·blob: 문서는 Web2 첫 화면의 CSP를 물려받아, 첫 화면이 스크립트를 막으면 HTML 속 스크립트(계산기 등)도 막힌다.
// 이 문서는 별도 주소라 첫 화면 CSP를 물려받지 않고, 자기 meta CSP(html-frame-host.html)만 따른다. 받는 것은 부모 창이 보낸 첫 글 하나뿐이다.
(function () {
  function take(event) {
    var data = event.data;
    if (event.source !== parent || !data || data.type !== 'web2-html-frame' || typeof data.html !== 'string') return;
    removeEventListener('message', take);
    document.open();
    document.write(data.html);
    document.close();
  }
  addEventListener('message', take);
  // 준비 신호는 이 문서 자체의 load가 끝난 뒤에 보낸다: 부모가 세는 load(안쪽 문서 자체, HTML을 쓴 뒤)가 시간 맞춤에 따라 한 번으로 합쳐지지 않게.
  function ready() { parent.postMessage({type: 'web2-html-frame-ready'}, '*'); }
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready);
})();
