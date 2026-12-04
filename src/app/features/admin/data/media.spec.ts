import { fitWithin, shopMediaPath, sniffImageType } from './media';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe('admin media helpers', () => {
  it('recognises real image headers only', () => {
    expect(sniffImageType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImageType(bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(sniffImageType(bytes('RIFF', [0, 0, 0, 0], 'WEBP'))).toBe('webp');
    expect(sniffImageType(bytes([0, 0, 0, 0x1c], 'ftypavif'))).toBe('avif');
    expect(sniffImageType(bytes('<svg xmlns="http'))).toBeNull();
    expect(sniffImageType(bytes('GIF89a'))).toBeNull();
    expect(sniffImageType(bytes([0x25, 0x50, 0x44, 0x46]))).toBeNull(); // %PDF
  });

  it('shrinks to the longest edge without upscaling', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(1000, 2000, 1600)).toEqual({ width: 800, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
  });

  it('only treats this shop’s own Storage files as removable', () => {
    const shop = '0b5e1f3a-1111-4222-8333-444455556666';
    const base = 'https://x.supabase.co/storage/v1/object/public/shop-media/';
    expect(shopMediaPath(`${base}${shop}/products/a.webp`, shop)).toBe(`${shop}/products/a.webp`);
    expect(shopMediaPath(`${base}0b5e1f3a-9999-4222-8333-444455556666/products/a.webp`, shop)).toBeNull();
    expect(shopMediaPath(`${base}${shop}/products/../../x.webp`, shop)).toBeNull();
    expect(shopMediaPath('https://images.unsplash.com/photo.jpg', shop)).toBeNull();
  });
});
