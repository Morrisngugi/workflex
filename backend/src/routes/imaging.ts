import express, { RequestHandler } from 'express';
import {
  fetchCloudinaryImage,
  getImageContentType,
  ImageFetchResponse,
  ImageProxyDependencies,
  InvalidImageTargetError,
  isPublicIpAddress,
  parseCloudinaryImageUrl,
  resolvePublicAddresses
} from '../utils/cloudinaryImages';

export {
  isPublicIpAddress,
  parseCloudinaryImageUrl
} from '../utils/cloudinaryImages';
export type {
  ImageFetchResponse,
  ImageProxyDependencies,
  ResolvedAddress
} from '../utils/cloudinaryImages';

const router = express.Router();

function isTimeoutError(error: unknown): boolean {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    ((error as { code?: unknown }).code === 'ECONNABORTED' ||
      (error as { code?: unknown }).code === 'ETIMEDOUT');
}

export function createImageProxyHandler(
  dependencies: ImageProxyDependencies = {
    resolveAddresses: resolvePublicAddresses,
    fetchImage: fetchCloudinaryImage
  }
): RequestHandler {
  return async (req, res) => {
    const value = req.query.url;
    if (typeof value !== 'string' || value.length === 0 || value.length > 4096) {
      return res.status(400).json({ error: 'A valid image URL is required' });
    }

    let url: URL;
    try {
      url = parseCloudinaryImageUrl(value);
    } catch {
      return res.status(400).json({ error: 'Image URL is not allowed' });
    }

    let addresses;
    try {
      addresses = await dependencies.resolveAddresses(url.hostname);
    } catch (error) {
      if (error instanceof InvalidImageTargetError) {
        return res.status(400).json({ error: 'Image URL is not allowed' });
      }
      return res.status(502).json({ error: 'Image provider is unavailable' });
    }
    if (
      addresses.length === 0 ||
      addresses.some(({ address, family }) => !isPublicIpAddress(address, family))
    ) {
      return res.status(400).json({ error: 'Image URL is not allowed' });
    }

    let response: ImageFetchResponse;
    try {
      response = await dependencies.fetchImage(url, addresses[0]);
    } catch (error) {
      if (isTimeoutError(error)) {
        return res.status(504).json({ error: 'Image provider timed out' });
      }
      return res.status(502).json({ error: 'Image provider is unavailable' });
    }

    const contentType = getImageContentType(response);
    if (!contentType) {
      return res.status(502).json({ error: 'Image provider returned an invalid image' });
    }

    res.set('Content-Type', contentType);
    res.set('Content-Length', String(response.data.byteLength));
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'public, max-age=86400');
    return res.send(Buffer.from(response.data));
  };
}

router.get('/proxy', createImageProxyHandler());

export default router;
