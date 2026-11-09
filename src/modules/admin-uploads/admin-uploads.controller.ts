import type { RequestHandler } from 'express';
import { HTTP_STATUS } from '../../constants/http-status.constants.js';
import { buildSuccessEnvelope } from '../../lib/http-response.js';
import type { AdminUploadsService } from './admin-uploads.service.js';

export interface AdminUploadsController {
  readonly uploadProductImage: RequestHandler;
  readonly uploadProductImages: RequestHandler;
}

// Express 5 forwards rejected promises to the error handler.
export function createAdminUploadsController(service: AdminUploadsService): AdminUploadsController {
  const uploadProductImage: RequestHandler = async (req, res) => {
    const { url } = await service.uploadProductImage(req.file);
    res.status(HTTP_STATUS.CREATED).json(buildSuccessEnvelope({ url }, req.requestId));
  };

  const uploadProductImages: RequestHandler = async (req, res) => {
    // `array()` always fills `req.files` with a list; a JSON body leaves it undefined.
    const files = Array.isArray(req.files) ? req.files : [];
    const stored = await service.uploadProductImages(files);
    const urls = stored.map((file) => file.url);
    res.status(HTTP_STATUS.CREATED).json(buildSuccessEnvelope({ urls }, req.requestId));
  };

  return Object.freeze({ uploadProductImage, uploadProductImages });
}
