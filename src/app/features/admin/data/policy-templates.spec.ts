import { POLICY_SLUGS, parsePolicyText } from '../../../core/content/policy-text';
import { STARTER_NOTICE, buildPolicyTemplate, fillTemplate, type PolicySource } from './policy-templates';

const shop: PolicySource = {
  name: { en: 'Sample Store', ta: 'மாதிரி' },
  tagline: { en: 'Fresh every day.' },
  contact: { phone: '+91 90000 00000', email: 'hello@example.com', whatsapp: '919000000000', address: { en: '1 Main Road, Chennai' } },
  payments: { razorpay: { keyId: 'rzp_test_abcdefgh' }, cod: { enabled: true } },
  shipping: {
    freeShippingThreshold: 50_000,
    serviceablePincodes: null,
    options: [
      { label: { en: 'Standard' }, fee: 4_000, freeAboveThreshold: true, etaDays: { min: 2, max: 4 } },
      { label: { en: 'Pickup' }, fee: 0, freeAboveThreshold: false, etaDays: { min: 0, max: 0 } },
    ],
  },
  returns: { windowDays: 7 },
  business: { legalName: 'Sample Traders', gstin: '33ABCDE1234F1Z5', address: '1 Main Road, Chennai 600001' },
};

describe('fillTemplate', () => {
  it('fills placeholders and drops lines left empty by missing optional values', () => {
    expect(fillTemplate('Hi {{name}}\n{{gstin}}\nBye {{ name }}\n\n\n\nEnd {{unknown}}', { name: 'Asha', gstin: '' })).toBe('Hi Asha\nBye Asha\n\nEnd');
  });
});

describe('buildPolicyTemplate', () => {
  it('starts every page with the visible starter notice and leaves no placeholders', () => {
    for (const slug of POLICY_SLUGS) {
      const t = buildPolicyTemplate(slug, shop);
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.body.split('\n')[0]).toBe(STARTER_NOTICE);
      expect(t.body).not.toContain('{{');
      expect(t.body.length).toBeLessThanOrEqual(20_000);
      expect(parsePolicyText(t.body).some((b) => b.type === 'h2')).toBe(true);
    }
  });

  it('uses the shop details: name, contact, GST, return window, delivery options', () => {
    expect(buildPolicyTemplate('about', shop).title).toBe('About Sample Store');
    const terms = buildPolicyTemplate('terms', shop).body;
    expect(terms).toContain('Sample Traders');
    expect(terms).toContain('GSTIN: 33ABCDE1234F1Z5');
    expect(terms).toContain('hello@example.com');
    expect(terms).toContain('within 7 days of delivery');
    const shipping = buildPolicyTemplate('shipping', shop).body;
    expect(shipping).toContain('- Standard: ₹40, usually 2–4 days');
    expect(shipping).toContain('- Pickup: free, usually same day');
    expect(shipping).toContain('Delivery is free on orders of ₹500 or more.');
    expect(shipping).toContain('We deliver across India.');
  });

  it('says returns are not accepted when the window is 0 and skips missing GST details', () => {
    const noReturns = { ...shop, returns: { windowDays: 0 }, business: undefined, shipping: { ...shop.shipping, freeShippingThreshold: null } };
    expect(buildPolicyTemplate('refund', noReturns).body).toContain('We do not accept returns.');
    const terms = buildPolicyTemplate('terms', noReturns).body;
    expect(terms).not.toContain('GSTIN');
    expect(terms).toContain('Sample Store\n1 Main Road, Chennai\nEmail:');
    expect(buildPolicyTemplate('shipping', noReturns).body).not.toContain('Delivery is free');
  });
});
