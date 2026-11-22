// Checks that a webhook URL points at the public internet.
//
// Why: the backend POSTs to whatever URL a tenant admin saves. Without this check an
// admin could point it at our own private network (databases, cloud metadata at
// 169.254.169.254, localhost admin ports) and make our server send requests there.
// This is called SSRF (Server-Side Request Forgery).

import { BlockList, isIP } from 'net';
import { lookup } from 'dns/promises';

// Private, loopback, link-local and other non-public address ranges.
const privateRanges = new BlockList();
privateRanges.addSubnet('0.0.0.0', 8, 'ipv4');      // "this network"
privateRanges.addSubnet('10.0.0.0', 8, 'ipv4');     // private
privateRanges.addSubnet('100.64.0.0', 10, 'ipv4');  // carrier-grade NAT
privateRanges.addSubnet('127.0.0.0', 8, 'ipv4');    // loopback
privateRanges.addSubnet('169.254.0.0', 16, 'ipv4'); // link-local (cloud metadata)
privateRanges.addSubnet('172.16.0.0', 12, 'ipv4');  // private
privateRanges.addSubnet('192.0.0.0', 24, 'ipv4');   // protocol assignments
privateRanges.addSubnet('192.168.0.0', 16, 'ipv4'); // private
privateRanges.addSubnet('198.18.0.0', 15, 'ipv4');  // benchmarking
privateRanges.addSubnet('224.0.0.0', 3, 'ipv4');    // multicast + reserved (224.0.0.0 and up)
privateRanges.addAddress('::', 'ipv6');             // unspecified
privateRanges.addAddress('::1', 'ipv6');            // loopback
privateRanges.addSubnet('fc00::', 7, 'ipv6');       // unique local (private)
privateRanges.addSubnet('fe80::', 10, 'ipv6');      // link-local
privateRanges.addSubnet('ff00::', 8, 'ipv6');       // multicast

export function isPrivateAddress(address: string): boolean {
  // "::ffff:10.0.0.1" is an IPv4 address written as IPv6 — check it as IPv4.
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]!);

  const family = isIP(address);
  if (family === 4) return privateRanges.check(address, 'ipv4');
  if (family === 6) return privateRanges.check(address, 'ipv6');
  return true; // not an IP address at all — treat as unsafe
}

/**
 * Throws an Error with a user-friendly message if the URL is not a safe public
 * http(s) address. The hostname is resolved, so names that point at private
 * addresses (e.g. "localhost" or a DNS record for 10.0.0.5) are rejected too.
 */
export async function assertPublicHttpUrl(rawUrl: string): Promise<void> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Must be a valid URL (e.g. https://hooks.slack.com/...)');
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Webhook URL must start with http:// or https://');
  }

  // URL keeps the brackets around IPv6 hosts ("[::1]"); dns.lookup needs them removed.
  const hostname = url.hostname.replace(/^\[|\]$/g, '');

  let addresses: { address: string }[];
  try {
    addresses = await lookup(hostname, { all: true });
  } catch {
    throw new Error(`Could not resolve host "${hostname}"`);
  }

  // Every address must be public: a name with one public and one private address
  // could still be used to reach the private one.
  if (addresses.length === 0 || addresses.some(a => isPrivateAddress(a.address))) {
    throw new Error('Webhook URL must point to a public internet address, not a private or local network');
  }
}
