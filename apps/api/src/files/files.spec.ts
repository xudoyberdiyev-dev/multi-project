import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectImageType } from './image-type';
import {
  assertSafeKey,
  createStorage,
  LocalDiskStorage,
  S3Storage,
  s3ConfigFromEnv,
} from './storage';

describe('detectImageType', () => {
  it('detects png, jpeg and webp by magic bytes, nothing else', () => {
    expect(detectImageType(Buffer.from('89504e470d0a1a0a0000', 'hex'))).toBe('image/png');
    expect(detectImageType(Buffer.from('ffd8ffe000104a464946', 'hex'))).toBe('image/jpeg');
    expect(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'binary'))).toBe('image/webp');
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('storage drivers', () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ms-storage-'));
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('local disk: put/get/delete and rejects unsafe keys', async () => {
    const s = new LocalDiskStorage(dir);
    await s.put('c1/product-image/f1.png', Buffer.from('abc'), 'image/png');
    expect((await s.get('c1/product-image/f1.png')).toString()).toBe('abc');
    await s.delete('c1/product-image/f1.png');
    await expect(s.get('c1/product-image/f1.png')).rejects.toThrow();
    await s.delete('c1/product-image/f1.png'); // takroriy o'chirish — xato emas
    await expect(s.put('../escape.txt', Buffer.from('x'), 'text/plain')).rejects.toThrow(
      'unsafe storage key',
    );
    expect(() => assertSafeKey('/etc/passwd')).toThrow();
    expect(() => assertSafeKey('a/../../b')).toThrow();
    expect(() => assertSafeKey('c1/logo/f.jpg')).not.toThrow();
  });

  it('s3: sends Put/Get/Delete commands to the configured bucket (fake client)', async () => {
    const sent: unknown[] = [];
    const client = {
      send: jest.fn((cmd: unknown) => {
        sent.push(cmd);
        if (cmd instanceof GetObjectCommand) {
          return Promise.resolve({
            Body: { transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2, 3])) },
          });
        }
        return Promise.resolve({});
      }),
    } as unknown as S3Client;
    const s = new S3Storage(
      {
        region: 'auto',
        bucket: 'b1',
        accessKeyId: 'k',
        secretAccessKey: 's',
        forcePathStyle: false,
      },
      client,
    );
    await s.put('c/logo/x.png', Buffer.from('p'), 'image/png');
    expect([...(await s.get('c/logo/x.png'))]).toEqual([1, 2, 3]);
    await s.delete('c/logo/x.png');
    expect(sent[0]).toBeInstanceOf(PutObjectCommand);
    expect((sent[0] as PutObjectCommand).input).toMatchObject({
      Bucket: 'b1',
      Key: 'c/logo/x.png',
      ContentType: 'image/png',
    });
    expect(sent[2]).toBeInstanceOf(DeleteObjectCommand);
  });

  it('driver is chosen from env; s3 requires bucket and keys', () => {
    expect(createStorage({ NODE_ENV: 'test', STORAGE_LOCAL_DIR: dir }).driver).toBe('local');
    expect(() => s3ConfigFromEnv({ STORAGE_DRIVER: 's3' })).toThrow('STORAGE_S3_BUCKET');
    const env = {
      STORAGE_DRIVER: 's3',
      STORAGE_S3_ENDPOINT: 'https://s3.example.test',
      STORAGE_S3_BUCKET: 'b',
      STORAGE_S3_ACCESS_KEY_ID: 'k',
      STORAGE_S3_SECRET_ACCESS_KEY: 's',
      STORAGE_S3_FORCE_PATH_STYLE: 'true',
    };
    expect(s3ConfigFromEnv(env)).toMatchObject({ region: 'auto', forcePathStyle: true });
    expect(createStorage(env).driver).toBe('s3');
  });
});
