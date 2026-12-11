// node test.js
const assert = require('assert');
const { fitWithin, clamp01, grow, crop, stamp, toRow, fromRow, shown } = require('./core.js');

assert.deepStrictEqual(fitWithin(4000, 3000, 1000), { w: 1000, h: 750 });
assert.deepStrictEqual(fitWithin(400, 300, 1000), { w: 400, h: 300 });
assert.strictEqual(clamp01(-0.2), 0);
assert.strictEqual(clamp01(1.4), 1);
let b = grow(null, 10, 20);
b = grow(b, 5, 40);
b = grow(b, 30, 15);
assert.deepStrictEqual(b, { x0: 5, y0: 15, x1: 30, y1: 40 });
assert.deepStrictEqual(crop(b, 8, 300, 200), { x: 0, y: 7, w: 38, h: 41 });
assert.deepStrictEqual(crop({ x0: 290, y0: 195, x1: 299, y1: 199 }, 8, 300, 200), { x: 282, y: 187, w: 18, h: 13 });
assert.strictEqual(stamp(new Date(2026, 10, 27, 14, 2)), '11.27 14:02');
assert.strictEqual(stamp(new Date(2026, 0, 5, 9, 30)), '01.05 09:30');
const now = '2026-12-03T06:00:00+00:00';
[0, 0.4, 1, 1.25, 2, 2.25, 3, 3.5, 4, 8.5, 9.5, 10].forEach((x) => assert.strictEqual(fromRow({ ...toRow(x, 'mabc-1'), created_at: now }), x));
[0, 1, 1.25, 2, 2.25, 3, 3.5, 4, 5.5, 6, 7.5, 8, 9.5, 10].forEach((x) => assert.ok(toRow(x, 'i').x >= 0 && toRow(x, 'i').x <= 1)); // 표의 x 제한
assert.strictEqual(fromRow({ id: 'mabc-1', room: 'a', x: 0.1, created_at: '2026-11-26T11:12:36+00:00' }), 0.1); // 옛 A반 기록
assert.ok(shown({ id: 'p8-abc', room: 'a', x: 0.3, created_at: now }));
assert.ok(!shown({ id: 'p9-abc', room: 'a', x: 0.9, created_at: now })); // 잘린 쪽
assert.ok(!shown({ id: 'p8-mxhmis72-x', room: 'a', x: 0.17, created_at: now })); // 숨긴 사진
console.log('ok');
