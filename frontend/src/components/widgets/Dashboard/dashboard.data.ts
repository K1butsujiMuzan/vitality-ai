import type { AppIconName } from '@/components/ui/AppIcon/AppIcon'

export const actions = [
  {
    id: 'create',
    title: 'Создать документ',
    mode: 'Создание документа',
    description: 'Черновик по утверждённому шаблону',
    icon: 'document',
  },
  {
    id: 'check',
    title: 'Проверить документ',
    mode: 'Проверка документа',
    description: 'Анализ приложенного файла',
    icon: 'shield',
  },
  {
    id: 'compare',
    title: 'Сравнить документы',
    mode: 'Сравнение версий',
    description: 'Найти изменения между версиями',
    icon: 'compare',
  },
  {
    id: 'history',
    title: 'История решения',
    mode: 'История нормативных решений',
    description: 'Основания, изменения и связи между актами',
    icon: 'history',
  },
  {
    id: 'regulations',
    title: 'Профильный анализ документов',
    mode: 'Профильный анализ',
    description: 'Подобрать пункты по полномочиям подразделения',
    icon: 'search',
  },
] as const satisfies readonly {
  id: string
  title: string
  mode: string
  description: string
  icon: AppIconName
}[]

export type Mode = (typeof actions)[number]['id']

export const chatModes = [
  {
    id: 'search',
    title: 'Найти информацию',
    mode: 'Поиск по архиву',
    icon: 'search',
  },
  {
    id: 'actuality',
    title: 'Проверить ссылки',
    mode: 'Проверка ссылок',
    icon: 'calendar',
  },
] as const satisfies readonly {
  id: string
  title: string
  mode: string
  icon: AppIconName
}[]

export type ChatMode = Mode | (typeof chatModes)[number]['id']

export const actionFor = (mode?: ChatMode) =>
  [...actions, ...chatModes].find((action) => action.id === mode)
