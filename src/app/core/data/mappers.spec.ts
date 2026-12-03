import {
  discountPercent,
  optionGroups,
  sanitizeSearch,
  searchTerms,
  toOrder,
  toProduct,
  toProductSummary,
  toStock,
  type OrderRow,
  type ProductRow,
} from './mappers';

const productRow: ProductRow = {
  id: 'p1',
  slug: 'wayanad-black-pepper',
  name: { en: 'Wayanad Black Pepper', ml: 'വയനാട് കുരുമുളക്' },
  description: { en: 'Bold pepper' },
  category_id: 'c1',
  price: 12000,
  compare_at_price: 14000,
  is_featured: true,
  is_new: false,
  is_on_sale: true,
  rating_avg: '4.50',
  rating_count: 12,
  created_at: '2026-12-01T00:00:00Z',
  product_images: [
    { url: '/b.jpg', alt: null, sort_order: 1 },
    { url: '/a.jpg', alt: null, sort_order: 0 },
  ],
  product_variants: [
    { id: 'v2', sku: 'TF-250', options: { weight: '250 g' }, price: 28000, is_active: true, sort_order: 1, inventory: [{ quantity: 3, low_stock_threshold: 5 }] },
    { id: 'v1', sku: 'TF-100', options: { weight: '100 g' }, price: null, is_active: true, sort_order: 0, inventory: { quantity: 40, low_stock_threshold: 5 } },
    { id: 'v3', sku: 'TF-OLD', options: { weight: '1 kg' }, price: 90000, is_active: false, sort_order: 2, inventory: [] },
  ],
  categories: { slug: 'spices', name: { en: 'Spices' } },
};

describe('catalog mappers', () => {
  it('maps a full product: sorted images, active variants, effective prices, stock', () => {
    const p = toProduct(productRow);
    expect(p.image?.url).toBe('/a.jpg');
    expect(p.images.map((i) => i.url)).toEqual(['/a.jpg', '/b.jpg']);
    expect(p.variants.map((v) => v.sku)).toEqual(['TF-100', 'TF-250']);
    expect(p.variants[0].price).toBe(12000); // falls back to product price
    expect(p.variants[1].price).toBe(28000); // variant override
    expect(p.variants[0].stock.status).toBe('in_stock');
    expect(p.variants[1].stock.status).toBe('low_stock');
    expect(p.rating).toEqual({ average: 4.5, count: 12 });
    expect(p.discountPercent).toBe(14);
    expect(p.optionGroups).toEqual([{ name: 'weight', values: ['100 g', '250 g'] }]);
    expect(p.category?.slug).toBe('spices');
  });

  it('summary carries the secondary image and an in-stock default variant for quick add', () => {
    const s = toProductSummary(productRow);
    expect(s.secondaryImage?.url).toBe('/b.jpg');
    expect(s.variantCount).toBe(2); // inactive TF-OLD excluded
    expect(s.defaultVariant?.sku).toBe('TF-100');
  });

  it('default variant skips out-of-stock variants, and is null without variants', () => {
    const soldOutFirst: ProductRow = {
      ...productRow,
      product_variants: [
        { id: 'a', sku: 'A', options: {}, price: null, is_active: true, sort_order: 0, inventory: { quantity: 0, low_stock_threshold: 1 } },
        { id: 'b', sku: 'B', options: {}, price: null, is_active: true, sort_order: 1, inventory: { quantity: 9, low_stock_threshold: 1 } },
      ],
    };
    expect(toProductSummary(soldOutFirst).defaultVariant?.sku).toBe('B');
    expect(toProductSummary({ ...productRow, product_variants: null }).defaultVariant).toBeNull();
  });

  it('stock handles array, object and missing inventory', () => {
    expect(toStock(null).status).toBe('out_of_stock');
    expect(toStock([]).status).toBe('out_of_stock');
    expect(toStock({ quantity: 0, low_stock_threshold: 5 }).status).toBe('out_of_stock');
    expect(toStock([{ quantity: 5, low_stock_threshold: 5 }]).status).toBe('low_stock');
  });

  it('discount percent only when compare-at is higher', () => {
    expect(discountPercent(100, null)).toBeNull();
    expect(discountPercent(100, 100)).toBeNull();
    expect(discountPercent(75, 100)).toBe(25);
  });

  it('option groups keep first-seen order across variants', () => {
    const groups = optionGroups([
      { id: '1', sku: 'a', price: 1, options: { size: 'M', colour: 'Red' }, stock: toStock(null) },
      { id: '2', sku: 'b', price: 1, options: { size: 'S', colour: 'Red' }, stock: toStock(null) },
      { id: '3', sku: 'c', price: 1, options: { size: 'M', colour: 'Blue' }, stock: toStock(null) },
    ]);
    expect(groups).toEqual([
      { name: 'size', values: ['M', 'S'] },
      { name: 'colour', values: ['Red', 'Blue'] },
    ]);
  });
});

describe('order mapper', () => {
  it('maps items, counts quantity and sorts history', () => {
    const row: OrderRow = {
      id: 'o1',
      order_number: 'KS-1001',
      status: 'shipped',
      payment_status: 'paid',
      subtotal: 259800,
      discount: 0,
      shipping_fee: 0,
      total: 259800,
      coupon_code: null,
      shipping_option_id: 'standard',
      shipping_address: { city: 'Chennai' },
      tracking: null,
      created_at: '2026-12-01T10:00:00Z',
      order_items: [{ product_id: 'p', variant_id: 'v', name: { en: 'Kurta' }, sku: 'K', options: null, unit_price: 129900, quantity: 2, line_total: 259800 }],
      order_status_history: [
        { status: 'shipped', note: null, created_at: '2026-12-03T00:00:00Z' },
        { status: 'packing', note: 'Packed', created_at: '2026-12-02T00:00:00Z' },
      ],
    };
    const o = toOrder(row);
    expect(o.itemCount).toBe(2);
    expect(o.items[0].options).toEqual({});
    expect(o.history.map((h) => h.status)).toEqual(['packing', 'shipped']);
  });
});

describe('sanitizeSearch', () => {
  it('strips PostgREST/LIKE syntax and limits length', () => {
    expect(sanitizeSearch('  Black   PEPPER ')).toBe('black pepper');
    expect(sanitizeSearch('a%b_c*d\\e(f),g.h:i"j\'k')).toBe('a b c d e f g h i j k');
    expect(sanitizeSearch('x'.repeat(200))).toHaveLength(80);
    expect(sanitizeSearch(undefined)).toBe('');
  });
});

describe('searchTerms', () => {
  it('splits words, drops simple plurals and very short words', () => {
    expect(searchTerms('Noise cancelling Headphones')).toEqual(['noise', 'cancelling', 'headphone']);
    expect(searchTerms('phones')).toEqual(['phone']);
    expect(searchTerms('glass')).toEqual(['glass']);
    expect(searchTerms('tv a')).toEqual(['tv']);
  });

  it('keeps non-Latin words and strips filter syntax', () => {
    expect(searchTerms('பட்டு புடவை')).toEqual(['பட்டு', 'புடவை']);
    expect(searchTerms('a*b,(c).d')).toEqual([]);
    expect(searchTerms('one two three four five six seven')).toHaveLength(5);
  });
});
