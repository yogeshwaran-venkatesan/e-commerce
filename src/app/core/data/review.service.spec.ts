import { REVIEW_BODY_MAX, cleanReviewDraft, toReviewEligibility, type MyReview } from './review.service';

const mine: MyReview = { id: 'r1', rating: 4, title: null, body: null, isPublished: true, createdAt: '2026-12-01T00:00:00Z' };

describe('toReviewEligibility', () => {
  it('is off when the shop has reviews switched off', () => {
    expect(toReviewEligibility({ featureOn: false, signedIn: true, purchased: true, mine })).toBe('off');
  });

  it('asks guests to sign in', () => {
    expect(toReviewEligibility({ featureOn: true, signedIn: false, purchased: false, mine: null })).toBe('sign_in');
  });

  it('only lets verified buyers write', () => {
    expect(toReviewEligibility({ featureOn: true, signedIn: true, purchased: false, mine: null })).toBe('not_purchased');
    expect(toReviewEligibility({ featureOn: true, signedIn: true, purchased: true, mine: null })).toBe('can_write');
  });

  it('lets authors edit their existing review', () => {
    expect(toReviewEligibility({ featureOn: true, signedIn: true, purchased: true, mine })).toBe('can_edit');
    expect(toReviewEligibility({ featureOn: true, signedIn: true, purchased: false, mine })).toBe('can_edit');
  });
});

describe('cleanReviewDraft', () => {
  it('rejects ratings outside 1 to 5', () => {
    expect(cleanReviewDraft({ rating: 0, title: '', body: '' })).toBeNull();
    expect(cleanReviewDraft({ rating: 6, title: '', body: '' })).toBeNull();
    expect(cleanReviewDraft({ rating: Number.NaN, title: '', body: '' })).toBeNull();
  });

  it('trims, strips control characters and turns empty text into null', () => {
    expect(cleanReviewDraft({ rating: 5, title: '  Great \u0007 ', body: '   ' })).toEqual({ rating: 5, title: 'Great', body: null });
  });

  it('caps the body length', () => {
    expect(cleanReviewDraft({ rating: 3, title: '', body: 'x'.repeat(REVIEW_BODY_MAX + 50) })?.body).toHaveLength(REVIEW_BODY_MAX);
  });
});
