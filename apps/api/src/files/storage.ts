import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

export const FILE_STORAGE = Symbol('FILE_STORAGE');

/** Fayl ombori (FR-TIZ-04, ADR: S3-mos bucket). Kalit — `companyId/kind/fileId.ext`. */
export interface FileStorage {
  readonly driver: 'local' | 's3';
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

/** Kalitda faqat xavfsiz belgilar (yo'l chiqib ketmasligi uchun). */
export function assertSafeKey(key: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(key) || key.includes('..')) {
    throw new Error(`unsafe storage key: ${key}`);
  }
}

/** Mahalliy disk (dev va testlar). */
export class LocalDiskStorage implements FileStorage {
  readonly driver = 'local' as const;
  private readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private path(key: string): string {
    assertSafeKey(key);
    const full = resolve(join(this.root, key));
    if (!full.startsWith(this.root + sep)) throw new Error(`unsafe storage key: ${key}`);
    return full;
  }

  async put(key: string, body: Buffer, _contentType?: string): Promise<void> {
    const full = this.path(key);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, body);
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

export interface S3StorageConfig {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

/** S3-mos bucket (Railway buckets, AWS S3, MinIO). */
export class S3Storage implements FileStorage {
  readonly driver = 's3' as const;
  private readonly client: S3Client;

  constructor(
    private readonly config: S3StorageConfig,
    client?: S3Client,
  ) {
    this.client =
      client ??
      new S3Client({
        endpoint: config.endpoint,
        region: config.region,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    assertSafeKey(key);
    const out = await this.client.send(
      new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
    );
    if (!out.Body) throw new Error(`empty object: ${key}`);
    return Buffer.from(await out.Body.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
  }
}

export function s3ConfigFromEnv(env: NodeJS.ProcessEnv): S3StorageConfig {
  const required = (name: string): string => {
    const v = env[name]?.trim();
    if (!v) throw new Error(`${name} is required when STORAGE_DRIVER=s3`);
    return v;
  };
  return {
    endpoint: env.STORAGE_S3_ENDPOINT?.trim() || undefined,
    region: env.STORAGE_S3_REGION?.trim() || 'auto',
    bucket: required('STORAGE_S3_BUCKET'),
    accessKeyId: required('STORAGE_S3_ACCESS_KEY_ID'),
    secretAccessKey: required('STORAGE_S3_SECRET_ACCESS_KEY'),
    forcePathStyle: (env.STORAGE_S3_FORCE_PATH_STYLE ?? 'false').toLowerCase() === 'true',
  };
}

/**
 * `STORAGE_DRIVER=s3` — S3-mos bucket; aks holda mahalliy disk (`STORAGE_LOCAL_DIR`, standart
 * `./storage`). Production'da mahalliy disk ogohlantirish bilan ishlaydi (konteyner diski o'chadi).
 */
export function createStorage(env: NodeJS.ProcessEnv = process.env): FileStorage {
  if ((env.STORAGE_DRIVER ?? 'local').toLowerCase() === 's3') {
    return new S3Storage(s3ConfigFromEnv(env));
  }
  if (env.NODE_ENV === 'production') {
    new Logger('Storage').warn(
      'STORAGE_DRIVER is not s3: files are kept on the local disk and may be lost on redeploy',
    );
  }
  const fallback =
    env.NODE_ENV === 'test'
      ? join(tmpdir(), 'multishop-test-storage')
      : join(process.cwd(), 'storage');
  return new LocalDiskStorage(env.STORAGE_LOCAL_DIR?.trim() || fallback);
}
