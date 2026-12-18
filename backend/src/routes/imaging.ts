import express, { Request, Response } from 'express';
import axios from 'axios';

const router = express.Router();

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const CLOUDINARY_HOSTS = new Set(
  (process.env.CLOUDINARY_ALLOWED_HOSTS || 'res.cloudinary.com')
    .split(',')
    .map(host => host.trim().toLowerCase())
    .filter(Boolean)
);

export function isAllowedCloudinaryUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }
  return parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.hostname.toLowerCase() === 'res.cloudinary.com' &&
    CLOUDINARY_HOSTS.has(parsed.hostname.toLowerCase());
}

/**
 * Image proxy endpoint - allows Android app to fetch Cloudinary images
 * through the backend, avoiding DNS resolution issues
 * 
 * Usage: GET /api/images/proxy?url=https://res.cloudinary.com/...
 */
router.get('/proxy', async (req: Request, res: Response) => {
  try {
    const { url } = req.query;

    // Validate URL is provided and is a Cloudinary URL
    if (!url || typeof url !== 'string') {
      return res.status(400).json({ error: 'URL parameter is required' });
    }

    if (!isAllowedCloudinaryUrl(url)) {
      return res.status(400).json({ error: 'Only Cloudinary URLs are supported' });
    }

    // Fetch the image from Cloudinary
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 10000,
      maxContentLength: MAX_IMAGE_BYTES,
      maxRedirects: 0,
      validateStatus: status => status >= 200 && status < 300
    });

    // Set appropriate headers
    res.set('Content-Type', response.headers['content-type'] || 'image/jpeg');
    res.set('Cache-Control', 'public, max-age=86400'); // Cache for 24 hours
    res.set('Access-Control-Allow-Origin', '*');

    // Send the image
    res.send(response.data);
  } catch (error: any) {
    console.error('Image proxy error:', error.message);
    res.status(500).json({ error: 'Failed to fetch image' });
  }
});

export default router;
