import { isPolicySlug, parsePolicyText } from './policy-text';

describe('parsePolicyText', () => {
  it('splits paragraphs on blank lines and keeps line breaks inside a paragraph', () => {
    expect(parsePolicyText('First line\nsecond line\n\nNext paragraph')).toEqual([
      { type: 'p', text: 'First line\nsecond line' },
      { type: 'p', text: 'Next paragraph' },
    ]);
  });

  it('turns "## " lines into headings and "- " lines into one list', () => {
    expect(parsePolicyText('## Returns\n- Item one\n- Item two\nAfter the list\n\n## Contact\nWrite to us.')).toEqual([
      { type: 'h2', text: 'Returns' },
      { type: 'ul', items: ['Item one', 'Item two'] },
      { type: 'p', text: 'After the list' },
      { type: 'h2', text: 'Contact' },
      { type: 'p', text: 'Write to us.' },
    ]);
  });

  it('keeps markup as plain text, handles CRLF, strips control characters and empty markers', () => {
    expect(parsePolicyText('<script>x</script>\r\n\r\n##   \n- \n\u0007Bell')).toEqual([
      { type: 'p', text: '<script>x</script>' },
      { type: 'p', text: 'Bell' },
    ]);
    expect(parsePolicyText('')).toEqual([]);
    expect(parsePolicyText(null)).toEqual([]);
  });

  it('treats "#" without a space and "-" without a space as normal text', () => {
    expect(parsePolicyText('#hashtag\n-5% off')).toEqual([{ type: 'p', text: '#hashtag\n-5% off' }]);
  });
});

describe('isPolicySlug', () => {
  it('accepts only the five page slugs', () => {
    expect(isPolicySlug('terms')).toBe(true);
    expect(isPolicySlug('about')).toBe(true);
    expect(isPolicySlug('contact')).toBe(false);
    expect(isPolicySlug(undefined)).toBe(false);
  });
});
