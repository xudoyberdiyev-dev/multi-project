/** Multer (`FileInterceptor`) bergan fayl — faqat ishlatiladigan maydonlar. */
export interface UploadedBinary {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}
