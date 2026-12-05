// 부분 IP 표시값 단위 테스트 (docs/10 3-10절 예외, 2026-12-05). DB를 쓰지 않는다.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { maskIp } = require("../src/utils/ipMask.ts");

test("IPv4는 앞 2옥텟만 남긴다", () => {
  assert.equal(maskIp("203.0.113.7"), "203.0.*.*");
  assert.equal(maskIp("  10.20.30.40 "), "10.20.*.*");
});

test("IPv4-mapped IPv6는 IPv4로 보고 같은 형식을 쓴다", () => {
  assert.equal(maskIp("::ffff:127.0.0.1"), "127.0.*.*");
});

test("IPv6는 앞 3그룹(48비트)만 남기고 펼친 형태와 압축 형태가 같은 값이 된다", () => {
  assert.equal(maskIp("2001:db8:1:2::7"), "2001:db8:1::*");
  assert.equal(maskIp("2001:0db8:0001:0002:0003:0004:0005:0006"), "2001:db8:1::*");
  assert.equal(maskIp("::1"), "0:0:0::*");
  assert.equal(maskIp("fe80::1%eth0"), "fe80:0:0::*");
});

test("형식을 알 수 없는 값은 null이다 (원본을 그대로 저장하지 않는다)", () => {
  assert.equal(maskIp("999.1.1.1"), null);
  assert.equal(maskIp("garbage"), null);
  assert.equal(maskIp("1:2:3"), null);
  assert.equal(maskIp(""), null);
});
