import { formatMoney } from './money.pipe';
import { angadiImageLoader } from '../../core/images/image-loader';

describe('formatMoney', () => {
  it('formats paise as rupees with Indian grouping', () => {
    expect(formatMoney(129900)).toBe('₹1,299');
    expect(formatMoney(12950)).toBe('₹129.50');
    expect(formatMoney(549900000)).toBe('₹54,99,000');
    expect(formatMoney(0)).toBe('₹0');
  });

  it('uses Latin digits for Tamil and Malayalam too', () => {
    expect(formatMoney(129900, 'ta')).toMatch(/1,299/);
    expect(formatMoney(129900, 'ml')).toMatch(/1,299/);
  });

  it('returns an empty string for missing values', () => {
    expect(formatMoney(null)).toBe('');
    expect(formatMoney(Number.NaN)).toBe('');
  });
});

describe('angadiImageLoader', () => {
  it('asks Unsplash for the requested width', () => {
    const url = new URL(angadiImageLoader({ src: 'https://images.unsplash.com/photo-1?auto=format&fit=crop', width: 640 }));
    expect(url.searchParams.get('w')).toBe('640');
    expect(url.searchParams.get('q')).toBe('75');
    expect(url.searchParams.get('fit')).toBe('crop');
  });

  it('passes through local and https sources, blocks anything else', () => {
    expect(angadiImageLoader({ src: '/shops/x/logo.svg', width: 100 })).toBe('/shops/x/logo.svg');
    expect(angadiImageLoader({ src: 'https://cdn.example/a.jpg' })).toBe('https://cdn.example/a.jpg');
    expect(angadiImageLoader({ src: 'javascript:alert(1)' })).toBe('');
    expect(angadiImageLoader({ src: '//evil.example/a.jpg' })).toBe('');
    expect(angadiImageLoader({ src: 'http://insecure.example/a.jpg' })).toBe('');
  });
});
