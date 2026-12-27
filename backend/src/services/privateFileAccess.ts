import fs from 'fs';
import path from 'path';

export type PrivateFileKind = 'payslips' | 'exports';

const BACKEND_ROOT = path.resolve(__dirname, '../..');
const PRIVATE_ROOT = path.join(BACKEND_ROOT, 'uploads', 'private');
const LEGACY_UPLOAD_ROOT = path.join(BACKEND_ROOT, 'uploads');

function validateFileName(fileName: string): string {
  if (
    !fileName ||
    fileName !== path.basename(fileName) ||
    fileName === '.' ||
    fileName === '..' ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('\0')
  ) {
    throw new Error('Invalid private file name');
  }
  return fileName;
}

function resolveWithin(root: string, kind: PrivateFileKind, fileName: string): string {
  const directory = path.resolve(root, kind);
  const resolved = path.resolve(directory, validateFileName(fileName));
  if (path.dirname(resolved) !== directory) {
    throw new Error('Private file path escapes its storage directory');
  }
  return resolved;
}

export function ensurePrivateFileDirectory(kind: PrivateFileKind): string {
  const directory = path.join(PRIVATE_ROOT, kind);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  return directory;
}

export function getPrivateFilePath(kind: PrivateFileKind, fileName: string): string {
  ensurePrivateFileDirectory(kind);
  return resolveWithin(PRIVATE_ROOT, kind, fileName);
}

export function getPrivateRelativePath(kind: PrivateFileKind, fileName: string): string {
  validateFileName(fileName);
  return `private/${kind}/${fileName}`;
}

export function resolvePrivateFilePath(
  storedPath: string,
  kind: PrivateFileKind
): string {
  if (typeof storedPath !== 'string' || storedPath.length === 0) {
    throw new Error('Private file path is required');
  }

  const normalized = storedPath.replace(/\\/g, '/');
  const privatePrefix = normalized.startsWith('/private/')
    ? '/private/'
    : normalized.startsWith('private/')
      ? 'private/'
      : null;
  const legacyPrefix = normalized.startsWith('/uploads/')
    ? '/uploads/'
    : normalized.startsWith('uploads/')
      ? 'uploads/'
      : null;

  if (!privatePrefix && !legacyPrefix) {
    throw new Error('Private file path uses an unsupported storage root');
  }

  const prefix = privatePrefix || legacyPrefix!;
  const relative = normalized.slice(prefix.length);
  const parts = relative.split('/');
  if (parts.length !== 2 || parts[0] !== kind) {
    throw new Error('Private file path does not match its expected type');
  }

  const root = privatePrefix ? PRIVATE_ROOT : LEGACY_UPLOAD_ROOT;
  return resolveWithin(root, kind, parts[1]);
}
