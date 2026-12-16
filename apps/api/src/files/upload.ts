import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_IMAGE_BYTES } from './image-type';

/** `multipart/form-data`, maydon `file`, bitta fayl, rasm chegarasi bilan. */
export const ImageUpload = (): ReturnType<typeof FileInterceptor> =>
  FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 5 } });
