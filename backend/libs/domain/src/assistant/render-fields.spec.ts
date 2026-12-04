import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { validateRenderFields } from './render-fields.js';

const fields = [
  {
    key: 'title',
    type: 'STRING',
    required: true,
    validationRules: { min: 2, max: 10 },
  },
  {
    key: 'items',
    type: 'GROUP',
    required: true,
    validationRules: {
      members: [{ key: 'sum', type: 'MONEY', required: true, min: 0 }],
    },
  },
];
describe('validateRenderFields', () => {
  it('validates and normalizes nested values, retaining zero', () => {
    expect(
      validateRenderFields(fields, { title: ' Парк ', items: [{ sum: 0 }] }),
    ).toEqual({
      title: { value: 'Парк', provenance: { kind: 'manual' } },
      items: { value: [{ sum: 0 }], provenance: { kind: 'manual' } },
    });
  });

  it.each([
    [{ items: [] }, [['title'], ['items']]],
    [
      { title: '   ', items: [{ sum: '10', extra: true }], extra: 1 },
      [['extra'], ['title'], ['items', 0, 'extra'], ['items', 0, 'sum']],
    ],
    [
      { title: 'Парк', items: [{ sum: 1.234 }, {}] },
      [
        ['items', 0, 'sum'],
        ['items', 1, 'sum'],
      ],
    ],
  ])('reports each invalid field with a path', (values, paths) => {
    try {
      validateRenderFields(fields, values);
      throw new Error('Invalid values accepted');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      const response = (error as BadRequestException).getResponse() as {
        issues: { path: unknown[] }[];
      };
      expect(response.issues.map((issue) => issue.path)).toEqual(paths);
    }
  });
});
