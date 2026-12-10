import { realpath, stat } from 'fs/promises';
import path from 'path';

export type PrivateUploadCategory = 'payslips' | 'exports';

const expectedExtensions: Record<PrivateUploadCategory, string> = {
  payslips: '.pdf',
  exports: '.csv'
};

function isWithinDirectory(directory: string, candidate: string): boolean {
  const relativePath = path.relative(directory, candidate);
  return relativePath !== '' &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relativePath);
}

function isMissingFileError(error: unknown): boolean {
  return error instanceof Error &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT';
}

export async function resolvePrivateUploadFile(
  reference: unknown,
  category: PrivateUploadCategory
): Promise<string | null> {
  if (typeof reference !== 'string') {
    return null;
  }

  const normalizedReference = reference.replace(/\\/g, '/').replace(/^\/+/, '');
  const requiredPrefix = `uploads/${category}/`;
  if (!normalizedReference.startsWith(requiredPrefix)) {
    return null;
  }

  const filename = normalizedReference.slice(requiredPrefix.length);
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/.test(filename) ||
    path.extname(filename).toLowerCase() !== expectedExtensions[category]
  ) {
    return null;
  }

  const categoryDirectory = path.resolve(process.cwd(), 'uploads', category);
  const requestedPath = path.resolve(categoryDirectory, filename);
  if (path.dirname(requestedPath) !== categoryDirectory) {
    return null;
  }

  try {
    const [realCategoryDirectory, realFilePath] = await Promise.all([
      realpath(categoryDirectory),
      realpath(requestedPath)
    ]);
    if (!isWithinDirectory(realCategoryDirectory, realFilePath)) {
      return null;
    }

    const fileStat = await stat(realFilePath);
    return fileStat.isFile() ? realFilePath : null;
  } catch (error) {
    if (isMissingFileError(error)) {
      return null;
    }
    throw error;
  }
}
