// 비회원 글의 IP 부분 표시값 (docs/10 3-10절, 2026-12-05 예외 확정). 관리자가 악용 대역을 볼 때만 쓴다.
// - 원본 IP는 저장하지 않는다. 이 함수의 결과(부분 값)만 posts.guest_ip_masked에 둔다.
// - IPv4: 앞 2옥텟만 남긴다 (203.0.113.7 → 203.0.*.*)
// - IPv6: 앞 3그룹(48비트)만 남긴다 (2001:db8:1:2::7 → 2001:db8:1::*)
// - IPv4-mapped IPv6(::ffff:1.2.3.4)는 IPv4로 본다. 형식을 알 수 없으면 null (저장하지 않는다)
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const HEX_GROUP = /^[0-9a-fA-F]{1,4}$/;

function maskIpv4(ip: string): string | null {
  const m = IPV4.exec(ip);
  if (!m) return null;
  const octets = m.slice(1).map(Number);
  if (octets.some((n) => n > 255)) return null;
  return `${octets[0]}.${octets[1]}.*.*`;
}

// "::"를 펼쳐 8개 그룹 배열로 만든다. 형식이 맞지 않으면 null
function expandIpv6(ip: string): string[] | null {
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const groups = halves.length === 2 ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
  if (groups.length !== 8 || groups.some((g) => !HEX_GROUP.test(g))) return null;
  return groups;
}

function maskIpv6(ip: string): string | null {
  const groups = expandIpv6(ip);
  if (!groups) return null;
  const [a, b, c] = groups.slice(0, 3).map((g) => parseInt(g, 16).toString(16));
  return `${a}:${b}:${c}::*`;
}

export function maskIp(rawIp: string): string | null {
  // 영역 ID(%eth0)는 버리고, IPv4-mapped 접두사는 떼어 IPv4로 처리한다
  let ip = rawIp.trim().split("%")[0].toLowerCase();
  if (ip.startsWith("::ffff:") && ip.includes(".")) ip = ip.slice("::ffff:".length);
  if (ip.includes(".") && !ip.includes(":")) return maskIpv4(ip);
  if (ip.includes(":")) return maskIpv6(ip);
  return null;
}
