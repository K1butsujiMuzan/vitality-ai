import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { canonicalJson } from '../ai/template-snapshots.service.js';
import { validateRenderFields } from './render-fields.js';

const change = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_]{0,62}$/),
    op: z.enum(['set', 'append', 'clear']),
    value: z.json(),
    evidence: z.string().min(1).max(1000),
  })
  .strict();

export const modelEdit = z
  .object({
    type: z.enum(['proposal', 'clarification']),
    message: z.string().trim().min(1).max(1200),
    changes: z.array(change).max(20),
  })
  .strict();

type Field = Parameters<typeof validateRenderFields>[0][number];
type Values = Record<string, z.infer<ReturnType<typeof z.json>>>;

function requireExplicitFact(
  type: string,
  value: Values[string],
  evidence: string,
) {
  if ((type === 'NUMBER' || type === 'MONEY') && typeof value === 'number') {
    const mentioned =
      evidence
        .replace(/(?<=\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, '')
        .match(/-?\d+(?:[.,]\d+)?/g) ?? [];
    if (
      !mentioned.some((amount) => Number(amount.replace(',', '.')) === value)
    ) {
      throw new BadRequestException('Explicit numeric value is required');
    }
  }
  if (type === 'DATE' && typeof value === 'string') {
    const [year, month, day] = value.split('-');
    const months = [
      'январ',
      'феврал',
      'март',
      'апрел',
      'ма',
      'июн',
      'июл',
      'август',
      'сентябр',
      'октябр',
      'ноябр',
      'декабр',
    ];
    const explicit =
      months[Number(month) - 1] &&
      year &&
      day &&
      new RegExp(
        `(?:^|\\D)0?${Number(day)}\\s+${months[Number(month) - 1]}[а-яё]*\\s+${year}(?:\\D|$)`,
        'iu',
      ).test(evidence);
    if (!evidence.includes(value) && !explicit)
      throw new BadRequestException('Explicit date including year is required');
  }
}

function modelScalar(type: string, value: Values[string], evidence: string) {
  // Ollama may serialize the numeric literal as text. It must still match the user's quote.
  if ((type === 'NUMBER' || type === 'MONEY') && typeof value === 'string') {
    const literal = value
      .trim()
      .replace(/(?<=\d)[\u00a0\u202f ](?=\d{3}(?:\D|$))/g, '');
    if (/^-?\d+(?:[.,]\d+)?$/.test(literal))
      value = Number(literal.replace(',', '.'));
  }
  requireExplicitFact(type, value, evidence);
  return value;
}
export function diffFields(before: Values, after: Values) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
    (key) => {
      const oldValue = before[key] ?? null;
      const newValue = after[key] ?? null;
      return canonicalJson(oldValue) === canonicalJson(newValue)
        ? []
        : [{ key, before: oldValue, after: newValue }];
    },
  );
}

export function previewEdit(
  fields: Field[],
  before: Values,
  changes: z.infer<typeof change>[],
  userTexts: string[],
) {
  const values = { ...before };
  const keys = new Set<string>();
  for (const change of changes) {
    const field = fields.find((field) => field.key === change.key);
    const rules = z
      .object({
        editable: z.boolean().optional(),
        members: z
          .array(
            z.object({
              key: z.string(),
              editable: z.boolean().optional(),
            }),
          )
          .optional(),
      })
      .parse(field?.validationRules ?? {});
    if (
      !field ||
      rules.editable === false ||
      keys.has(change.key) ||
      !change.evidence.trim() ||
      !userTexts.some((text) => text.includes(change.evidence))
    ) {
      throw new BadRequestException('Field or evidence is invalid');
    }
    keys.add(change.key);
    if (change.op === 'append') {
      if (field.type !== 'GROUP' || !Array.isArray(change.value))
        throw new BadRequestException('Append requires group rows');
      const old = values[change.key];
      values[change.key] = [
        ...(Array.isArray(old) ? old : []),
        ...change.value,
      ];
    } else if (change.op === 'clear') {
      delete values[change.key];
    } else {
      values[change.key] = modelScalar(
        field.type,
        change.value,
        change.evidence,
      );
    }
    for (const member of rules.members ?? []) {
      if (member.editable !== false) continue;
      const column = (rows: Values[string]) =>
        (Array.isArray(rows) ? rows : []).map((row) =>
          row && typeof row === 'object' && !Array.isArray(row)
            ? (row[member.key] ?? null)
            : null,
        );
      if (
        canonicalJson(column(before[change.key])) !==
        canonicalJson(column(values[change.key]))
      ) {
        throw new BadRequestException('Read-only group member changed');
      }
    }
  }
  const normalized = Object.fromEntries(
    Object.entries(validateRenderFields(fields, values)).map(([key, field]) => [
      key,
      field.value,
    ]),
  );
  const changeset = diffFields(before, normalized);
  if (!changeset.length) throw new BadRequestException('No changes proposed');
  return { values: normalized, changes: changeset };
}
