import { describe, expect, it } from 'vitest';
import { isIpLiteral, isPublicIp } from '../netlify/lib/ip.js';

describe('isPublicIp', () => {
  it.each([
    '8.8.8.8',
    '1.1.1.1',
    '142.250.80.46',
    '2606:4700:4700::1111',
    '2001:4860:4860::8888',
    '::ffff:8.8.8.8',
  ])('allows public %s', (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });

  it.each([
    ['unspecified v4', '0.0.0.0'],
    ['private 10/8', '10.1.2.3'],
    ['CGNAT', '100.64.0.1'],
    ['CGNAT upper', '100.127.255.254'],
    ['loopback', '127.0.0.1'],
    ['loopback other', '127.1.2.3'],
    ['link-local / metadata', '169.254.169.254'],
    ['private 172.16/12', '172.16.0.1'],
    ['private 172.31', '172.31.255.255'],
    ['private 192.168/16', '192.168.1.1'],
    ['TEST-NET-1', '192.0.2.10'],
    ['benchmark', '198.18.0.1'],
    ['multicast', '224.0.0.1'],
    ['broadcast', '255.255.255.255'],
    ['v6 unspecified', '::'],
    ['v6 loopback', '::1'],
    ['v6 loopback long', '0:0:0:0:0:0:0:1'],
    ['v6 link-local', 'fe80::1'],
    ['v6 link-local with zone', 'fe80::1%en0'],
    ['v6 unique local', 'fd12:3456:789a::1'],
    ['v6 unique local fc', 'fc00::1'],
    ['v6 multicast', 'ff02::1'],
    ['v4-mapped loopback', '::ffff:127.0.0.1'],
    ['v4-mapped private hex', '::ffff:c0a8:0101'],
    ['v4-mapped metadata', '::ffff:169.254.169.254'],
    ['v4-compatible', '::10.0.0.1'],
    ['NAT64 private', '64:ff9b::10.0.0.1'],
    ['6to4 private', '2002:c0a8:0101::1'],
    ['documentation v6', '2001:db8::1'],
    ['bracketed loopback', '[::1]'],
    ['garbage', 'not-an-ip'],
    ['empty', ''],
    ['out of range', '256.1.1.1'],
  ])('blocks %s (%s)', (_name, ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it('does not treat 172.32.x as private', () => {
    expect(isPublicIp('172.32.0.1')).toBe(true);
  });

  it('detects IP literals', () => {
    expect(isIpLiteral('10.0.0.1')).toBe(true);
    expect(isIpLiteral('::1')).toBe(true);
    expect(isIpLiteral('example.com')).toBe(false);
  });
});

describe('isPublicIp: embedded IPv4 in rarer IPv6 forms', () => {
  it('checks the IPv4 inside ::ffff:0:a.b.c.d (IPv4-translated)', () => {
    expect(isPublicIp('::ffff:0:127.0.0.1')).toBe(false);
    expect(isPublicIp('::ffff:0:10.0.0.1')).toBe(false);
    expect(isPublicIp('::ffff:0:169.254.169.254')).toBe(false);
    expect(isPublicIp('::ffff:0:8.8.8.8')).toBe(true);
  });

  it('blocks the local-use NAT64 prefix 64:ff9b:1::/48', () => {
    expect(isPublicIp('64:ff9b:1::7f00:1')).toBe(false);
    expect(isPublicIp('64:ff9b:1::808:808')).toBe(false);
    expect(isPublicIp('64:ff9b::808:808')).toBe(true); // well-known NAT64 to a public v4 is still fine
  });
});
