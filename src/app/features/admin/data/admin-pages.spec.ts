import { pageDraftIssues } from './admin-pages';
import { returnActions, returnErrorKey } from './admin-returns';

describe('pageDraftIssues', () => {
  it('needs an English title and text, and caps each language', () => {
    expect(pageDraftIssues({ en: 'Terms' }, { en: 'Text' })).toEqual([]);
    expect(pageDraftIssues(null, null)).toEqual(['titleRequired', 'bodyRequired']);
    expect(pageDraftIssues({ en: '  ', ta: 'x' }, { en: 'Text' })).toEqual(['titleRequired']);
    expect(pageDraftIssues({ en: 'T' }, { en: 'ok', ml: 'x'.repeat(20_001) })).toEqual(['tooLong']);
  });
});

describe('returnActions', () => {
  it('follows the database transitions', () => {
    expect(returnActions('requested', 500)).toEqual({ decide: true, receive: false, refund: false });
    expect(returnActions('approved', 500)).toEqual({ decide: false, receive: true, refund: true });
    expect(returnActions('received', 0)).toEqual({ decide: false, receive: false, refund: false });
    expect(returnActions('refunded', 500)).toEqual({ decide: false, receive: false, refund: false });
    expect(returnActions('rejected', 500)).toEqual({ decide: false, receive: false, refund: false });
  });

  it('maps error codes to texts', () => {
    expect(returnErrorKey('RAZORPAY_FAILED')).toBe('adminPost.returns.errors.RAZORPAY_FAILED');
    expect(returnErrorKey('OWNER_ONLY')).toBe('admin.errors.OWNER_ONLY');
    expect(returnErrorKey('WHATEVER')).toBe('admin.errors.UNKNOWN');
  });
});
