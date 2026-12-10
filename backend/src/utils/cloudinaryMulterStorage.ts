import { Request } from 'express';
import multer from 'multer';
import { UploadApiOptions, v2 as cloudinary } from 'cloudinary';

type CloudinaryFile = Express.Multer.File & {
  public_id?: string;
  resource_type?: string;
  secure_url?: string;
};

export class CloudinaryMulterStorage implements multer.StorageEngine {
  constructor(
    private readonly optionsForFile: (
      req: Request,
      file: Express.Multer.File
    ) => UploadApiOptions
  ) {}

  _handleFile(
    req: Request,
    file: Express.Multer.File,
    callback: (error?: unknown, info?: Partial<Express.Multer.File>) => void
  ): void {
    const uploadStream = cloudinary.uploader.upload_stream(
      this.optionsForFile(req, file),
      (error, result) => {
        if (error) {
          callback(new Error('Cloudinary upload failed'));
          return;
        }
        if (!result) {
          callback(new Error('Cloudinary returned no upload result'));
          return;
        }

        callback(null, {
          filename: result.public_id,
          path: result.secure_url,
          size: result.bytes,
          public_id: result.public_id,
          resource_type: result.resource_type,
          secure_url: result.secure_url
        } as Partial<CloudinaryFile>);
      }
    );

    file.stream.pipe(uploadStream);
  }

  _removeFile(
    _req: Request,
    file: Express.Multer.File,
    callback: (error: Error | null) => void
  ): void {
    const cloudinaryFile = file as CloudinaryFile;
    if (!cloudinaryFile.public_id) {
      callback(null);
      return;
    }

    void cloudinary.uploader.destroy(cloudinaryFile.public_id, {
      resource_type: cloudinaryFile.resource_type || 'image'
    }).then(() => callback(null)).catch(() => {
      callback(new Error('Cloudinary cleanup failed'));
    });
  }
}
