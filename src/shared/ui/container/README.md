# Container

`Container` центрирует внешнюю область и ограничивает её ширину токеном `$app-max-width` (1280 px). Используйте его для самостоятельной секции общей оболочки, например Header.

Импортируйте компонент из `@/shared/ui/container`. Все свойства необязательны.

| Свойство        | Тип         | Назначение                                              |
| --------------- | ----------- | ------------------------------------------------------- |
| `children`      | `ReactNode` | Содержимое контейнера                                   |
| `className`     | `string`    | Локальные стили обёртки                                 |
| `mobilePadding` | `boolean`   | Боковые отступы по 15 px ниже `md`. По умолчанию `true` |

```tsx
import { Container } from '@/shared/ui/container';

<Container mobilePadding={false}>
    <div className={css.headerInner}>{actions}</div>
</Container>;
```

Передавайте `mobilePadding={false}`, если отступы выставляет внутренний блок или внешняя сетка. AppLayout уже задаёт внешнюю ширину и отступы Main. Содержимое страницы размещайте внутри этой области. Для локальных запросов по ширине задайте `container-type` через `className`.

[Руководство по Layout System](../../../../docs/layout-system.md)
