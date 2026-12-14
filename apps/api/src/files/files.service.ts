import { Inject, Injectable, Logger } from '@nestjs/common';
import { FileKind, Prisma } from '@prisma/client';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ApiError, notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { uuidv7 } from '../common/ids/uuid7';
import { PrismaService } from '../prisma/prisma.service';
import { detectImageType, IMAGE_EXTENSIONS, ImageMime, MAX_IMAGE_BYTES } from './image-type';
import { FILE_STORAGE, FileStorage } from './storage';
import { UploadedBinary } from './uploaded-file';

type Tx = Prisma.TransactionClient;

export interface StoredFile {
  id: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
}

export interface FileContent {
  mimeType: string;
  body: Buffer;
}

/** Imzolangan havola amal qilish muddati (`logoUrl`): 1–2 soat, soat chegarasiga yaxlitlanadi. */
const SIGNED_URL_TTL_SEC = 3600;

/**
 * Fayllar (FR-TIZ-04, FR-KAT-06): `FileObject` yozuvi + ombordagi obyekt. Avval ombor, so'ng
 * yozuv; yozuv yaratilmasa obyekt o'chiriladi. O'qish faqat o'z kompaniyasi doirasida.
 */
@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly signingKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(FILE_STORAGE) private readonly storage: FileStorage,
    @Inject(APP_CONFIG) config: AppConfig,
  ) {
    this.signingKey = createHash('sha256').update(`files:${config.jwtAccessSecret}`).digest();
  }

  /** Rasmni tekshiradi: bor, ≤ 5 MB, PNG/JPEG/WebP (baytlar bo'yicha). */
  validateImage(file: UploadedBinary | undefined): ImageMime {
    if (!file || !file.buffer?.length) {
      throw new ApiError('VALIDATION', 'file is required', [
        { field: 'file', message: 'multipart field "file" is required' },
      ]);
    }
    if (file.size > MAX_IMAGE_BYTES || file.buffer.length > MAX_IMAGE_BYTES) {
      throw new BusinessError('FILE_TOO_LARGE', `Max ${MAX_IMAGE_BYTES} bytes`, [
        { field: 'file', maxBytes: MAX_IMAGE_BYTES },
      ]);
    }
    const mime = detectImageType(file.buffer);
    if (!mime) {
      throw new ApiError('VALIDATION', 'Only PNG, JPEG or WebP images are accepted', [
        { field: 'file', message: 'file must be a PNG, JPEG or WebP image' },
      ]);
    }
    return mime;
  }

  /** Obyektni omborga qo'yadi va `FileObject` yozadi (`tx` berilsa — shu tranzaksiyada). */
  async store(
    companyId: string,
    kind: FileKind,
    body: Buffer,
    mimeType: string,
    extension: string,
    tx: Tx = this.prisma,
    documentId?: string,
  ): Promise<StoredFile> {
    const id = uuidv7();
    const storageKey = `${companyId}/${kind.toLowerCase()}/${id}.${extension}`;
    await this.storage.put(storageKey, body, mimeType);
    try {
      await tx.fileObject.create({
        data: { id, companyId, kind, storageKey, mimeType, sizeBytes: body.length, documentId },
      });
    } catch (err) {
      await this.deleteObject(storageKey);
      throw err;
    }
    return { id, storageKey, mimeType, sizeBytes: body.length };
  }

  storeImage(
    companyId: string,
    kind: FileKind,
    body: Buffer,
    mime: ImageMime,
    tx?: Tx,
  ): Promise<StoredFile> {
    return this.store(companyId, kind, body, mime, IMAGE_EXTENSIONS[mime], tx);
  }

  async read(companyId: string, id: string): Promise<FileContent> {
    const row = await this.prisma.fileObject.findFirst({ where: { id, companyId } });
    if (!row) throw notFound('File not found');
    return { mimeType: row.mimeType, body: await this.storage.get(row.storageKey) };
  }

  /** Imzo tekshirilgandan keyin (ommaviy havola) — kompaniya tekshiruvisiz. */
  async readSigned(id: string, exp: string, sig: string, now = Date.now()): Promise<FileContent> {
    if (!this.verify(id, exp, sig, now)) throw notFound('File not found');
    const row = await this.prisma.fileObject.findUnique({ where: { id } });
    if (!row) throw notFound('File not found');
    return { mimeType: row.mimeType, body: await this.storage.get(row.storageKey) };
  }

  /** Yozuv va obyektni o'chiradi (eski logo/rasm almashtirilganda). Xato — faqat log. */
  async remove(id: string): Promise<void> {
    try {
      const row = await this.prisma.fileObject.delete({ where: { id } });
      await this.deleteObject(row.storageKey);
    } catch (err) {
      this.logger.warn(
        `file ${id} not removed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /**
   * `<img src>` uchun imzolangan yo'l: `/api/v1/files/{id}/content?exp=&sig=` (HMAC-SHA256).
   * `PUBLIC_API_URL` berilsa — to'liq URL. Muddat soat chegarasiga yaxlitlanadi (kesh uchun).
   */
  signedUrl(id: string, now = Date.now()): string {
    const nowSec = Math.floor(now / 1000);
    const exp = String((Math.floor(nowSec / SIGNED_URL_TTL_SEC) + 2) * SIGNED_URL_TTL_SEC);
    const base = (process.env.PUBLIC_API_URL ?? '').replace(/\/+$/, '');
    return `${base}/api/v1/files/${id}/content?exp=${exp}&sig=${this.sign(id, exp)}`;
  }

  verify(id: string, exp: string, sig: string, now = Date.now()): boolean {
    if (!/^\d{1,12}$/.test(exp) || Number(exp) * 1000 < now) return false;
    const expected = Buffer.from(this.sign(id, exp));
    const given = Buffer.from(sig ?? '');
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  private sign(id: string, exp: string): string {
    return createHmac('sha256', this.signingKey).update(`${id}.${exp}`).digest('base64url');
  }

  private async deleteObject(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch (err) {
      this.logger.warn(
        `object ${key} not deleted: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
