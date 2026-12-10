import { lookup } from 'dns/promises';
import { readFile, realpath, stat } from 'fs/promises';
import https from 'https';
import path from 'path';
import { BlockList, isIP } from 'net';
import axios from 'axios';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const CLOUDINARY_HOST = 'res.cloudinary.com';
const REQUEST_TIMEOUT_MS = 5000;
const IMAGE_CONTENT_TYPES = new Set([
  'image/avif',
  'image/gif',
  'image/jpeg',
  'image/png',
  'image/webp'
]);

export type IpFamily = 4 | 6;
export type ResolvedAddress = { address: string; family: IpFamily };

export interface ImageFetchResponse {
  status: number;
  contentType?: string;
  contentLength?: string;
  data: Uint8Array;
}

export interface ImageProxyDependencies {
  resolveAddresses(hostname: string): Promise<ResolvedAddress[]>;
  fetchImage(url: URL, address: ResolvedAddress): Promise<ImageFetchResponse>;
}

export class InvalidImageTargetError extends Error {}

const blockedIpv4Addresses = new BlockList();
const blockedIpv6Addresses = new BlockList();
const publicIpv6Addresses = new BlockList();
const blockedSubnets: Array<[string, number, 'ipv4' | 'ipv6']> = [
  ['0.0.0.0', 8, 'ipv4'],
  ['10.0.0.0', 8, 'ipv4'],
  ['100.64.0.0', 10, 'ipv4'],
  ['127.0.0.0', 8, 'ipv4'],
  ['169.254.0.0', 16, 'ipv4'],
  ['172.16.0.0', 12, 'ipv4'],
  ['192.0.0.0', 24, 'ipv4'],
  ['192.0.2.0', 24, 'ipv4'],
  ['192.88.99.0', 24, 'ipv4'],
  ['192.168.0.0', 16, 'ipv4'],
  ['198.18.0.0', 15, 'ipv4'],
  ['198.51.100.0', 24, 'ipv4'],
  ['203.0.113.0', 24, 'ipv4'],
  ['224.0.0.0', 4, 'ipv4'],
  ['240.0.0.0', 4, 'ipv4'],
  ['::', 128, 'ipv6'],
  ['::1', 128, 'ipv6'],
  ['64:ff9b::', 96, 'ipv6'],
  ['100::', 64, 'ipv6'],
  ['2001::', 23, 'ipv6'],
  ['2001:db8::', 32, 'ipv6'],
  ['2002::', 16, 'ipv6'],
  ['3fff::', 20, 'ipv6'],
  ['fc00::', 7, 'ipv6'],
  ['fe80::', 10, 'ipv6'],
  ['ff00::', 8, 'ipv6']
];

for (const [address, prefix, family] of blockedSubnets) {
  if (family === 'ipv4') {
    blockedIpv4Addresses.addSubnet(address, prefix, family);
  } else {
    blockedIpv6Addresses.addSubnet(address, prefix, family);
  }
}
publicIpv6Addresses.addSubnet('2000::', 3, 'ipv6');

export function isPublicIpAddress(address: string, family: number): boolean {
  if (isIP(address) !== family || (family !== 4 && family !== 6)) {
    return false;
  }
  if (family === 4) {
    return !blockedIpv4Addresses.check(address, 'ipv4');
  }
  return publicIpv6Addresses.check(address, 'ipv6') &&
    !blockedIpv6Addresses.check(address, 'ipv6');
}

export function parseCloudinaryImageUrl(value: string): URL {
  if (value.trim() !== value) {
    throw new InvalidImageTargetError('Invalid image URL');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new InvalidImageTargetError('Invalid image URL');
  }

  if (
    url.protocol !== 'https:' ||
    url.hostname.toLowerCase() !== CLOUDINARY_HOST ||
    url.username !== '' ||
    url.password !== '' ||
    (url.port !== '' && url.port !== '443') ||
    url.hash !== '' ||
    !/^\/[^/]+\/image\/(?:upload|fetch)\//.test(url.pathname)
  ) {
    throw new InvalidImageTargetError('Image URL is not allowed');
  }

  return url;
}

export async function resolvePublicAddresses(hostname: string): Promise<ResolvedAddress[]> {
  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (
    addresses.length === 0 ||
    addresses.some(({ address, family }) =>
      (family !== 4 && family !== 6) || !isPublicIpAddress(address, family)
    )
  ) {
    throw new InvalidImageTargetError('Image host resolved to a restricted address');
  }
  return addresses.map(({ address, family }) => ({
    address,
    family: family === 4 ? 4 : 6
  }));
}

export async function fetchCloudinaryImage(
  url: URL,
  address: ResolvedAddress
): Promise<ImageFetchResponse> {
  const agent = new https.Agent({
    lookup: (hostname, _options, callback) => {
      if (hostname !== url.hostname) {
        callback(new Error('Unexpected image host'), '', 0);
        return;
      }
      callback(null, address.address, address.family);
    }
  });

  try {
    const response = await axios.get<ArrayBuffer>(url.href, {
      responseType: 'arraybuffer',
      timeout: REQUEST_TIMEOUT_MS,
      maxContentLength: MAX_IMAGE_BYTES,
      maxBodyLength: MAX_IMAGE_BYTES,
      maxRedirects: 0,
      proxy: false,
      httpsAgent: agent,
      headers: {
        Accept: 'image/avif,image/gif,image/jpeg,image/png,image/webp'
      },
      validateStatus: () => true
    });

    const contentType = response.headers['content-type'];
    const contentLength = response.headers['content-length'];
    return {
      status: response.status,
      contentType: typeof contentType === 'string' ? contentType : undefined,
      contentLength: typeof contentLength === 'string' ? contentLength : undefined,
      data: Buffer.from(response.data)
    };
  } finally {
    agent.destroy();
  }
}

export function getImageContentType(response: ImageFetchResponse): string | null {
  if (
    response.contentLength !== undefined &&
    (!/^\d+$/.test(response.contentLength) ||
      Number(response.contentLength) > MAX_IMAGE_BYTES)
  ) {
    return null;
  }

  const contentType = response.contentType?.split(';', 1)[0].trim().toLowerCase();
  if (
    response.status < 200 ||
    response.status >= 300 ||
    !contentType ||
    !IMAGE_CONTENT_TYPES.has(contentType) ||
    response.data.byteLength > MAX_IMAGE_BYTES
  ) {
    return null;
  }
  return contentType;
}

export async function fetchCloudinaryImageBuffer(value: string): Promise<Buffer> {
  const url = parseCloudinaryImageUrl(value);
  const addresses = await resolvePublicAddresses(url.hostname);
  const response = await fetchCloudinaryImage(url, addresses[0]);
  if (!getImageContentType(response)) {
    throw new InvalidImageTargetError('Cloudinary returned an invalid image');
  }
  return Buffer.from(response.data);
}

export async function loadCompanyLogoBuffer(reference: string): Promise<Buffer | null> {
  if (/^https?:\/\//i.test(reference)) {
    return fetchCloudinaryImageBuffer(reference);
  }

  const normalized = reference.replace(/\\/g, '/').replace(/^\/+/, '');
  const match = normalized.match(
    /^uploads\/logos\/([A-Za-z0-9][A-Za-z0-9._-]{0,180}\.(?:avif|gif|jpe?g|png|webp))$/i
  );
  if (!match) {
    return null;
  }

  const logoDirectory = path.resolve(process.cwd(), 'uploads', 'logos');
  const requestedPath = path.resolve(logoDirectory, match[1]);
  if (path.dirname(requestedPath) !== logoDirectory) {
    return null;
  }

  try {
    const [realDirectory, realFile] = await Promise.all([
      realpath(logoDirectory),
      realpath(requestedPath)
    ]);
    const relativePath = path.relative(realDirectory, realFile);
    if (
      relativePath === '' ||
      relativePath === '..' ||
      relativePath.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relativePath)
    ) {
      return null;
    }

    const fileStat = await stat(realFile);
    if (!fileStat.isFile() || fileStat.size > MAX_IMAGE_BYTES) {
      return null;
    }
    return await readFile(realFile);
  } catch (error) {
    if (error instanceof Error && 'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}
