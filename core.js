// 화면과 상관없는 계산만 모아 둔다. 브라우저와 node 테스트가 같이 쓴다.
(function (root) {
  function fitWithin(w, h, max) {
    const scale = Math.min(1, max / Math.max(w, h));
    return { w: Math.round(w * scale), h: Math.round(h * scale) };
  }

  function clamp01(v) {
    return Math.min(1, Math.max(0, v));
  }

  // 그림을 그린 범위(최소·최대 좌표)를 넓혀 간다
  function grow(b, x, y) {
    if (!b) return { x0: x, y0: y, x1: x, y1: y };
    return { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) };
  }

  // 그린 범위 + 여백을 판 안으로 잘라낸 사각형
  function crop(b, pad, w, h) {
    const x = Math.max(0, b.x0 - pad);
    const y = Math.max(0, b.y0 - pad);
    return { x, y, w: Math.min(w, b.x1 + pad) - x, h: Math.min(h, b.y1 + pad) - y };
  }

  // 기록 시각 → 「11.27 14:02」
  function stamp(date) {
    const p = (n) => String(n).padStart(2, '0');
    return `${p(date.getMonth() + 1)}.${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
  }

  // 판을 오른쪽으로 늘림 (2026-12-03). 원래 폭 = 1, 지금 폭 = STRETCH (10까지, 이 숫자만 바꾸면 됨).
  // 표의 x는 0~1만 받아서 원래 폭 단위 구역으로 나눠 저장한다.
  //   구역 0: room 'b' / 구역 1: room 'a' / 구역 2부터: room 'a' + id 앞에 「p구역-」
  // 12.03 전의 'a'(옛 A반 기록)는 원래 자리에 그대로 둔다.
  const STRETCH = 8.45;
  const STRETCH_SINCE = Date.parse('2026-12-03T00:00:00+09:00');
  function toRow(x, id) {
    const zone = Math.max(0, Math.ceil(x) - 1);
    return { id: zone > 1 ? `p${zone}-${id}` : id, room: zone ? 'a' : 'b', x: x - zone };
  }
  function fromRow(e) {
    const far = /^p(\d)-/.exec(e.id);
    if (far) return e.x + Number(far[1]);
    return e.room === 'a' && Date.parse(e.created_at) >= STRETCH_SINCE ? e.x + 1 : e.x;
  }

  const HIDDEN = ['p8-mxhmis72-'];
  function shown(e) {
    return !HIDDEN.some((h) => e.id.startsWith(h)) && fromRow(e) <= STRETCH;
  }

  const api = { fitWithin, clamp01, grow, crop, stamp, toRow, fromRow, shown, STRETCH };
  if (typeof module !== 'undefined') module.exports = api;
  else root.RecordCore = api;
})(globalThis);
