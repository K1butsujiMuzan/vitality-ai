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
    id: 'search',
    title: 'Найти информацию',
    mode: 'Поиск информации',
    description: 'Поиск в доступных шаблонах',
    icon: 'search',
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
    mode: 'История версий',
    description: 'Предыдущие версии и изменения',
    icon: 'history',
  },
  {
    id: 'actuality',
    title: 'Проверка актуальности',
    mode: 'Проверка актуальности',
    description: 'Проверка дат и ссылок в файле',
    icon: 'calendar',
  },
] as const satisfies readonly {
  id: string
  title: string
  mode: string
  description: string
  icon: AppIconName
}[]

export type Mode = (typeof actions)[number]['id']
export const actionFor = (mode?: Mode) =>
  actions.find((action) => action.id === mode)
