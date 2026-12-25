import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ViewWeekOutlineIcon from './ViewWeekOutlineIcon';

describe('ViewWeekOutlineIcon', () => {
  beforeAll(() => vi.stubGlobal('React', React));
  afterAll(() => vi.unstubAllGlobals());

  it('renders a visible stroke-based three-column outline', () => {
    const html = renderToStaticMarkup(
      createElement(ViewWeekOutlineIcon, { color: 'currentColor' }),
    );

    expect(html).toContain('fill="none"');
    expect(html).toContain('stroke="currentColor"');
    expect(html).toContain('M9 3v18');
    expect(html).toContain('M15 3v18');
  });
});
