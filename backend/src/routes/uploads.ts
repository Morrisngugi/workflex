import { Request, Response, Router } from 'express';
import path from 'path';

const router = Router();
const publicImageFilename = /^[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.(?:avif|gif|jpe?g|png|webp)$/i;

function servePublicImage(directory: string) {
  return (req: Request, res: Response) => {
    const { filename } = req.params;
    if (!publicImageFilename.test(filename)) {
      return res.sendStatus(404);
    }

    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Cache-Control', 'public, max-age=86400');
    res.sendFile(filename, { root: path.resolve(directory), dotfiles: 'deny' }, error => {
      if (!error) {
        return;
      }
      if (
        error instanceof Error &&
        'code' in error &&
        (error as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        if (!res.headersSent) res.sendStatus(404);
        return;
      }
      console.error('[PUBLIC_IMAGE] Failed to serve an image');
      if (!res.headersSent) res.sendStatus(500);
    });
  };
}

router.get('/logos/:filename', servePublicImage(path.resolve('uploads/logos')));
router.get('/profiles/:filename', servePublicImage(path.resolve('uploads/profiles')));
router.use((_req, res) => res.sendStatus(404));

export default router;
