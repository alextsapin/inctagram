# Grid и GridItem

`Grid` создаёт CSS Grid общего назначения, а `GridItem` задаёт размер ячейки. Импортируйте компоненты и тип `ResponsiveValue` из `@/shared/ui/grid`. Оба компонента принимают необязательные `children` и `className`.

| Компонент  | Свойство  | По умолчанию | Назначение                                    |
| ---------- | --------- | ------------ | --------------------------------------------- |
| `Grid`     | `columns` | `12`         | Число колонок                                 |
| `Grid`     | `gap`     | `12`         | Промежуток в CSS-пикселях                     |
| `GridItem` | `span`    | `1`          | Число колонок ячейки в пределах текущей сетки |
| `GridItem` | `rowSpan` | `1`          | Число строк ячейки                            |

Каждое числовое свойство принимает `ResponsiveValue<number>`. Можно передать число или неполный объект с ключами `xs`, `sm`, `md`, `lg` и `xl`. Значение действует с указанной ширины viewport до следующего заданного порога. До первого порога используется значение по умолчанию. В очень узкой сетке горизонтальный промежуток уменьшается.

## Обычная сетка

```tsx
import { Grid, GridItem } from '@/shared/ui/grid';

<Grid columns={3} gap={16}>
    <GridItem span={2}>Основной блок</GridItem>
    <GridItem rowSpan={2}>Сводка</GridItem>
    <GridItem span={2}>Подробности</GridItem>
</Grid>;
```

## Адаптивность по viewport

```tsx
<Grid columns={{ xs: 1, md: 4 }} gap={{ xs: 8, md: 16 }}>
    <GridItem span={{ md: 3 }}>Публикации</GridItem>
    <GridItem>Фильтры</GridItem>
</Grid>
```

## Вложенная сетка

Размещайте `GridItem` непосредственным ребёнком `Grid`. Вложенный `Grid` внутри ячейки имеет свои колонки и промежутки.

```tsx
<Grid columns={4}>
    <GridItem span={3}>
        <Grid columns={2} gap={8}>
            <GridItem>Фото</GridItem>
            <GridItem>Описание</GridItem>
        </Grid>
    </GridItem>
    <GridItem>Действия</GridItem>
</Grid>
```

## Container Queries

Задайте именованный контейнер на обёртке. Container Query может менять содержимое ячейки по ширине панели, пока числовые свойства сетки следуют viewport.

```tsx
<section className={css.panel}>
    <Grid columns={1}>
        <GridItem>
            <article className={css.card}>
                <div>Фото</div>
                <div>Описание</div>
            </article>
        </GridItem>
    </Grid>
</section>
```

```scss
.panel {
    container: card-panel / inline-size;
}

.card {
    display: grid;
    gap: 12px;
}

@container card-panel (min-width: 480px) {
    .card {
        grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    }
}
```

[Руководство по Layout System](../../../../docs/layout-system.md)
