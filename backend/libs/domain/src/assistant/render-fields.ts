import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';

const rule = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  choices: z.array(z.string()).optional(),
});
const member = rule.extend({
  key: z.string(),
  type: z.string(),
  required: z.boolean(),
});
const rules = rule.extend({ members: z.array(member).optional() });
type Field = {
  key: string;
  type: string;
  required: boolean;
  validationRules: unknown;
};
type Value =
  string | number | boolean | Record<string, string | number | boolean>[];
type Issue = { path: (string | number)[]; message: string };

export function validateRenderFields(
  fields: Field[],
  supplied: Record<string, unknown>,
) {
  const values: Record<
    string,
    { value: Value; provenance: { kind: 'manual' } }
  > = {};
  const issues: Issue[] = [];
  const fail = (path: Issue['path'], message: string) => {
    issues.push({ path, message });
  };
  const unknown = (keys: string[], allowed: string[], path: Issue['path']) => {
    for (const key of keys)
      if (!allowed.includes(key)) fail([...path, key], 'Неизвестное поле');
  };
  function scalar(
    field: Omit<Field, 'validationRules'>,
    limits: z.infer<typeof rule>,
    value: unknown,
    path: Issue['path'],
  ) {
    let schema: z.ZodType<string | number | boolean>;
    switch (field.type) {
      case 'STRING': {
        schema = z
          .string()
          .trim()
          .min(Math.max(1, limits.min ?? 1))
          .max(Math.min(8000, limits.max ?? 8000));
        break;
      }
      case 'NUMBER':
      case 'MONEY': {
        const numeric = z
          .number()
          .min(limits.min ?? -1e12)
          .max(limits.max ?? 1e12);
        schema =
          field.type === 'MONEY'
            ? numeric.refine(
                (amount) =>
                  Math.abs(amount - Math.round(amount * 100) / 100) < 1e-10,
              )
            : numeric;
        break;
      }
      case 'DATE':
        schema = z.iso.date();
        break;
      case 'BOOLEAN':
        schema = z.boolean();
        break;
      case 'ENUM':
        schema = z.string().refine((item) => limits.choices?.includes(item));
        break;
      default:
        throw new ConflictException('Unsupported template field type');
    }
    const result = schema.safeParse(value);
    if (!result.success) {
      fail(path, 'Значение не соответствует типу или ограничениям поля');
      return;
    }
    return result.data;
  }
  unknown(
    Object.keys(supplied),
    fields.map((field) => field.key),
    [],
  );
  for (const field of fields) {
    const path = [field.key];
    const value = Object.hasOwn(supplied, field.key)
      ? supplied[field.key]
      : undefined;
    if (value === undefined) {
      if (field.required) fail(path, 'Заполните обязательное поле');
      continue;
    }
    const limits = rules.safeParse(field.validationRules);
    if (!limits.success) throw new ConflictException('Invalid template rules');
    let normalized: Value | undefined;
    if (field.type === 'GROUP') {
      const members = limits.data.members;
      if (!members?.length)
        throw new ConflictException('Invalid group manifest');
      const rows = z
        .array(z.record(z.string(), z.unknown()))
        .min(Math.max(field.required ? 1 : 0, limits.data.min ?? 0))
        .max(Math.min(100, limits.data.max ?? 100))
        .safeParse(value);
      if (!rows.success) {
        fail(path, 'Ожидается список строк допустимой длины');
        continue;
      }
      normalized = rows.data.map((row, index) => {
        const result: Record<string, string | number | boolean> = {};
        unknown(
          Object.keys(row),
          members.map((item) => item.key),
          [field.key, index],
        );
        for (const item of members) {
          const itemPath = [field.key, index, item.key];
          if (!Object.hasOwn(row, item.key)) {
            if (item.required) fail(itemPath, 'Заполните обязательное поле');
          } else {
            const parsed = scalar(item, item, row[item.key], itemPath);
            if (parsed !== undefined) result[item.key] = parsed;
          }
        }
        return result;
      });
    } else {
      normalized = scalar(field, limits.data, value, path);
    }
    if (normalized !== undefined)
      values[field.key] = { value: normalized, provenance: { kind: 'manual' } };
  }
  if (issues.length)
    throw new BadRequestException({
      message: 'Проверьте значения полей',
      issues,
    });
  return values;
}
