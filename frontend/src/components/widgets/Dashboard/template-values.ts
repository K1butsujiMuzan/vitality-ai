import type { Field, Issue, Values } from '@/services/workspace.service'

export const rules = (field: Field) => field.validationRules || field

export function prepareTemplateValues(fields: Field[], input: Values) {
  const issues: Issue[] = []

  function collect(
    schema: Field[],
    values: Values,
    parent: Issue['path']
  ): Values {
    return Object.fromEntries(
      schema.flatMap((field) => {
        const path = [...parent, field.key]
        const raw = Object.hasOwn(values, field.key)
          ? values[field.key]
          : undefined
        const value = typeof raw === 'string' ? raw.trim() : raw
        const limit = rules(field)
        const fail = (message: string) => {
          issues.push({ path, message })
          return []
        }
        if (value === undefined || value === null || value === '')
          return field.required ? fail('Заполните обязательное поле.') : []
        if (field.type === 'GROUP') {
          if (Array.isArray(value) && !value.length && !field.required)
            return []
          const min = Math.max(field.required ? 1 : 0, limit.min ?? 0)
          const max = Math.min(100, limit.max ?? 100)
          if (!Array.isArray(value) || value.length < min || value.length > max)
            return fail(
              'Допустимое число строк: от ' + min + ' до ' + max + '.'
            )
          if (!value.length) return []
          if (!limit.members?.length)
            return fail('В шаблоне не заданы колонки группы.')
          const members = limit.members
          return [
            [
              field.key,
              value.map((row, index) =>
                collect(
                  members,
                  row && typeof row === 'object' && !Array.isArray(row)
                    ? row
                    : {},
                  [...path, index]
                )
              ),
            ],
          ]
        }
        if (field.type === 'NUMBER' || field.type === 'MONEY') {
          if (
            typeof value !== 'number' ||
            !Number.isFinite(value) ||
            value < (limit.min ?? -1e12) ||
            value > (limit.max ?? 1e12)
          )
            return fail('Введите число в допустимом диапазоне.')
          if (
            field.type === 'MONEY' &&
            Math.abs(value - Math.round(value * 100) / 100) >= 1e-10
          )
            return fail(
              'Введите сумму с точностью до двух знаков после запятой.'
            )
        } else if (field.type === 'STRING') {
          if (
            typeof value !== 'string' ||
            value.length < Math.max(1, limit.min ?? 1) ||
            value.length > Math.min(8000, limit.max ?? 8000)
          )
            return fail('Проверьте длину текста.')
        } else if (field.type === 'BOOLEAN' && typeof value !== 'boolean') {
          return fail('Выберите «Да» или «Нет».')
        } else if (
          field.type === 'ENUM' &&
          (typeof value !== 'string' || !limit.choices?.includes(value))
        ) {
          return fail('Выберите значение из списка.')
        } else if (field.type === 'DATE') {
          if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
            return fail('Введите дату.')
          const date = new Date(value + 'T00:00:00Z')
          if (
            Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0, 10) !== value
          )
            return fail('Введите существующую дату.')
        }
        return [[field.key, value]]
      })
    )
  }

  const values = collect(fields, input, [])
  return { values, issues }
}
