// IP address classification for SSRF protection.
// isPublicIp() returns true only for globally routable unicast addresses.

const parseIPv4 = (value) => {
  const parts = value.split('.');
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  return octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? octets : null;
};

// Returns 8 numbers (16-bit groups) or null.
const parseIPv6 = (value) => {
  let addr = value.toLowerCase().replace(/^\[|\]$/g, '');
  const zone = addr.indexOf('%');
  if (zone !== -1) addr = addr.slice(0, zone);
  if (!addr.includes(':')) return null;

  // Embedded dotted IPv4 tail (::ffff:1.2.3.4, 64:ff9b::1.2.3.4, ::1.2.3.4)
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    const high = ((v4[0] << 8) | v4[1]).toString(16);
    const low = ((v4[2] << 8) | v4[3]).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  let groups;
  if (halves.length === 2) {
    const missing = 8 - head.length - rest.length;
    if (missing < 1) return null;
    groups = [...head, ...Array(missing).fill('0'), ...rest];
  } else {
    groups = head;
  }
  if (groups.length !== 8) return null;
  const numbers = groups.map((g) => (/^[0-9a-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN));
  return numbers.every((n) => Number.isInteger(n)) ? numbers : null;
};

const inV4Range = (octets, base, bits) => {
  const ip = ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3];
  const b = parseIPv4(base);
  const baseNum = ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3];
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((ip & mask) >>> 0) === ((baseNum & mask) >>> 0);
};

const BLOCKED_V4 = [
  ['0.0.0.0', 8], // "this network" / unspecified
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local (cloud metadata lives here)
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // TEST-NET-1
  ['192.88.99.0', 24], // 6to4 relay anycast (deprecated)
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // TEST-NET-2
  ['203.0.113.0', 24], // TEST-NET-3
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved + broadcast
];

const isPublicV4 = (octets) => !BLOCKED_V4.some(([base, bits]) => inV4Range(octets, base, bits));

const v4FromGroups = (high, low) => [high >> 8, high & 0xff, low >> 8, low & 0xff];

const isPublicV6 = (g) => {
  const allZeroUntil = (n) => g.slice(0, n).every((x) => x === 0);

  if (g.every((x) => x === 0)) return false; // ::
  if (allZeroUntil(7) && g[7] === 1) return false; // ::1
  if (allZeroUntil(5) && g[5] === 0xffff) return isPublicV4(v4FromGroups(g[6], g[7])); // ::ffff:a.b.c.d
  if (allZeroUntil(4) && g[4] === 0xffff && g[5] === 0) return isPublicV4(v4FromGroups(g[6], g[7])); // ::ffff:0:a.b.c.d (IPv4-translated)
  if (allZeroUntil(6)) return false; // ::a.b.c.d (deprecated IPv4-compatible)
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) {
    return isPublicV4(v4FromGroups(g[6], g[7])); // NAT64 64:ff9b::/96
  }
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return false; // 64:ff9b:1::/48 local-use NAT64 (RFC 8215)
  if (g[0] === 0x2002) return isPublicV4(v4FromGroups(g[1], g[2])); // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x0100 && g.slice(1, 4).every((x) => x === 0)) return false; // 100::/64 discard
  if (g[0] === 0x2001 && g[1] === 0) return false; // Teredo 2001::/32
  return true;
};

/** True for IPv4 or IPv6 literals. */
export function isIpLiteral(value) {
  return Boolean(parseIPv4(String(value)) || parseIPv6(String(value)));
}

/**
 * True only for globally routable unicast addresses. Private, loopback,
 * link-local, CGNAT, multicast, unspecified, documentation and IPv4-mapped
 * private addresses are all rejected. Unparseable input is rejected too.
 */
export function isPublicIp(value) {
  const text = String(value || '').trim();
  const v4 = parseIPv4(text);
  if (v4) return isPublicV4(v4);
  const v6 = parseIPv6(text);
  if (v6) return isPublicV6(v6);
  return false;
}
