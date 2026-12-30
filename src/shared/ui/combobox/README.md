# Combobox

Управляемый выбор одного значения с локальным поиском по названию. Данные и обработку сетевых запросов предоставляет родительский компонент.

## Пример

```tsx
import { useState } from 'react';

import { Combobox } from '@/shared/ui/combobox';

const options = [
    { value: 'en', label: 'English' },
    { value: 'fr', label: 'French' },
];

export const LanguagePicker = (): React.JSX.Element => {
    const [language, setLanguage] = useState('');

    return (
        <Combobox
            aria-label="Language"
            options={options}
            value={language}
            onChange={setLanguage}
            placeholder="Language"
        />
    );
};
```

## API

Модуль экспортирует `Combobox` и тип `ComboboxProps`.

| Свойство | Назначение |
| --- | --- |
| `options` | Обязательный массив `SelectOption`. Для каждой опции нужны уникальный строковый `value` и строковый `label`. Допустим `icon` типа `ReactNode`. |
| `value` | Подтверждённое строковое значение. Пустая строка означает отсутствие выбора. |
| `onChange(value)` | Получает строку только после выбора из списка. |
| `onBlur`, `ref`, `name`, `id` | Обработчик потери фокуса, ссылка на input и его атрибуты. |
| `placeholder`, `disabled`, `className` | Подсказка, блокировка поля и класс обёртки. |
| `aria-label`, `aria-describedby`, `error` | Доступное имя, ID описания и флаг ошибки для рамки и aria-invalid. |
| `noResultsText`, `clearLabel`, `toggleLabel` | Переводы сообщений и названий кнопок. По умолчанию используются «No results found», «Clear search» и «Toggle options». |

## React Hook Form

Задайте начальное значение в `defaultValues`. Передавайте в API подтверждённое значение из `handleSubmit`. Во время поиска сам input содержит текст запроса.

```tsx
<label htmlFor="language">Language</label>
<Controller
    name="language"
    control={control}
    render={({ field, fieldState }) => (
        <Combobox
            {...field}
            id="language"
            options={options}
            error={!!fieldState.error}
        />
    )}
/>
```

## Поиск и клавиатура

Клик открывает полный список. Ввод начинает новый поиск. Пробелы по краям и регистр игнорируются. Первыми идут совпадения в начале названия, затем остальные. Внутри групп сохраняется алфавитный порядок. Крестик очищает запрос и оставляет список открытым.

Стрелки вверх и вниз открывают список и перемещают активный вариант. Enter подтверждает выбор. Escape, Tab, Shift + Tab и клик снаружи отменяют поиск. Фокус при навигации остаётся в поле.

## Большие списки

Передавайте стабильную ссылку на массив до изменения данных. Компонент сортирует копию при изменении массива и фильтрует её только при открытом списке. При количестве результатов свыше 500 в DOM остаются видимые строки с запасом и активный вариант. Все результаты доступны при прокрутке и с клавиатуры. Длинные названия в виртуальном списке сокращаются визуально, поиск работает по полному тексту. Для размещения списка используется браузерный Popover API.
