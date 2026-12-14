import { fileUrl, signedFileUrl } from './files';

describe('file links through the BFF', () => {
  it('serves product images via the token-protected BFF path', () => {
    expect(fileUrl('f1')).toBe('/api/bff/files/f1');
    expect(fileUrl(null)).toBeNull();
  });

  it('maps a relative signed logo URL onto the BFF and keeps absolute URLs', () => {
    expect(signedFileUrl('/api/v1/files/f1/content?exp=1&sig=abc')).toBe(
      '/api/bff/files/f1/content?exp=1&sig=abc',
    );
    expect(signedFileUrl('https://api.example.uz/api/v1/files/f1/content?exp=1&sig=abc')).toBe(
      'https://api.example.uz/api/v1/files/f1/content?exp=1&sig=abc',
    );
    expect(signedFileUrl('javascript:alert(1)')).toBeNull();
    expect(signedFileUrl(null)).toBeNull();
  });
});
