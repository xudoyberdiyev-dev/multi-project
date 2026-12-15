import { receiptFileName, shareReceipt, ShareUnavailableError } from './receipt';

const mockWritten: { uri: string; bytes: Uint8Array }[] = [];

jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: class {
    uri: string;
    exists = false;
    constructor(dir: { uri: string }, name: string) {
      this.uri = `${dir.uri}${name}`;
    }
    delete() {}
    async write(bytes: Uint8Array) {
      mockWritten.push({ uri: this.uri, bytes });
    }
  },
}));

const mockIsAvailable = jest.fn(async () => true);
const mockShare = jest.fn(async () => undefined);
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsAvailable(),
  shareAsync: (...args: unknown[]) => mockShare(...(args as [])),
}));

describe('receipt sharing', () => {
  beforeEach(() => {
    mockWritten.length = 0;
  });

  it('builds a safe file name from the document number', () => {
    expect(receiptFileName('S-000123', '80')).toBe('chek-S-000123-80.pdf');
    expect(receiptFileName('../../etc/passwd', 'a4')).toBe('chek-etc-passwd-a4.pdf');
    expect(receiptFileName('///', '58')).toBe('chek-chek-58.pdf');
  });

  it('downloads the PDF through the API, writes it to the cache and opens the share sheet', async () => {
    const receipt = jest.fn(async () => new Uint8Array([37, 80, 68, 70]).buffer);
    const uri = await shareReceipt(
      { documents: { receipt } },
      'd1',
      'S-1',
      '80',
      'UZ_CYRL',
      'Chek',
    );
    expect(receipt).toHaveBeenCalledWith('d1', '80', 'UZ_CYRL');
    expect(uri).toBe('file:///cache/chek-S-1-80.pdf');
    expect(Array.from(mockWritten[0]!.bytes)).toEqual([37, 80, 68, 70]);
    expect(mockShare).toHaveBeenCalledWith(uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Chek',
    });
  });

  it('fails early when sharing is unavailable', async () => {
    mockIsAvailable.mockResolvedValueOnce(false);
    const receipt = jest.fn();
    await expect(
      shareReceipt({ documents: { receipt } }, 'd1', 'S-1', '80', 'UZ_LATN', 'Chek'),
    ).rejects.toBeInstanceOf(ShareUnavailableError);
    expect(receipt).not.toHaveBeenCalled();
  });
});
