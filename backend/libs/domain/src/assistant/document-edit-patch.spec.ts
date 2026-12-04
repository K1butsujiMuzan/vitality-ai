import { describe, expect, it } from 'vitest';
import { previewEdit } from './document-edit-patch.js';

const fields = [
  { key: 'title', type: 'STRING', required: true, validationRules: {} },
  {
    key: 'people',
    type: 'GROUP',
    required: false,
    validationRules: {
      members: [{ key: 'person', type: 'STRING', required: true }],
    },
  },
];
const before = { title: 'Парк', people: [{ person: 'Петров' }] };

describe('document edit preview', () => {
  it('normalizes a quoted numeric model reply only if the user gave that amount', () => {
    const amount = [
      { key: 'amount', type: 'MONEY', required: true, validationRules: {} },
    ];
    const edit = {
      key: 'amount',
      op: 'set' as const,
      value: '150000',
      evidence: '150 000 рублей',
    };
    expect(
      previewEdit(
        amount,
        { amount: 120000 },
        [edit],
        ['Измени на 150 000 рублей'],
      ).values,
    ).toEqual({ amount: 150000 });
    expect(() =>
      previewEdit(
        amount,
        { amount: 120000 },
        [{ ...edit, value: '500000' }],
        ['Измени на 150 000 рублей'],
      ),
    ).toThrow();
  });
  it('appends a row and keeps preceding rows and fields', () => {
    const result = previewEdit(
      fields,
      before,
      [
        {
          key: 'people',
          op: 'append',
          value: [{ person: 'Иванов' }],
          evidence: 'Иванов',
        },
      ],
      ['Добавь: Иванов'],
    );
    expect(result.changes).toEqual([
      {
        key: 'people',
        before: [{ person: 'Петров' }],
        after: [{ person: 'Петров' }, { person: 'Иванов' }],
      },
    ]);
    expect(result.values.title).toBe('Парк');
    expect(before.people).toHaveLength(1);
  });

  it.each([
    { key: 'unknown', op: 'set' as const, value: 'Сквер', evidence: 'Сквер' },
    { key: 'title', op: 'set' as const, value: 42, evidence: 'Сквер' },
    { key: 'title', op: 'clear' as const, value: null, evidence: 'Сквер' },
    {
      key: 'title',
      op: 'set' as const,
      value: 'Сквер',
      evidence: 'выдуманный факт',
    },
    { key: 'people', op: 'append' as const, value: [{}], evidence: 'Сквер' },
  ])('rejects invalid operation $key $op', (edit) => {
    expect(() => previewEdit(fields, before, [edit], ['Сквер'])).toThrow();
  });
});
