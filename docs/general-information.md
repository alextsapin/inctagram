# General Information (настройки профиля)

Документ описывает содержимое таба General information на странице настроек
профиля (задача BLD-65): форму с данными пользователя и фото профиля. Какие файлы
созданы, как их подключить и что пока не готово.

Макет — Figma, экран General information. Контракт с бэкендом — Swagger.

## Как подключить на страницу

Таб состоит из двух фич: форма (`edit-profile`) и фото (`change-profile-photo`).
По правилам FSD фича не может импортировать другую фичу, поэтому их соединяет
виджет `widgets/edit-profile`: загружает свой профиль и передаёт фото в форму
через проп `photo`.

```tsx
const { data: profile } = useOwnProfile();

<EditProfileForm profile={profile} photo={<ProfilePhoto avatar={profile.avatar} />} />;
```

-   `profile` — свой профиль из `GET /api/v1/profile` (нужен вход). Пока он
    грузится, виджет показывает спиннер, поэтому форма появляется уже с данными.
-   `photo` — необязательный. Без него форма работает, просто без колонки с фото.
-   Страница настроек `ProfileSettings` показывает `<EditProfile />` на табе
    General information.

## Структура файлов

```text
src/
├── features/edit-profile/              # форма
│   ├── lib/getAge.ts                   # полный возраст для правила «не младше 13»
│   ├── model/types.ts                  # тип значений формы EditProfileValues
│   ├── model/rules.ts                  # правила полей и тексты ошибок
│   ├── model/options.ts                # временный список стран и городов
│   ├── model/profileFormValues.ts      # профиль ↔ значения формы, имена полей ошибок
│   ├── model/useUpdateProfile.ts       # сохранение профиля (PUT /api/v1/profile)
│   ├── ui/EditProfileForm.tsx          # форма
│   └── index.ts                        # export { EditProfileForm, useUpdateProfile }
├── features/change-profile-photo/      # фото профиля
│   ├── assets/                         # иконки из Figma
│   ├── ui/ProfilePhoto.tsx             # аватарка, кнопка загрузки, крестик удаления
│   ├── ui/AddPhotoModal.tsx            # окно «Add a Profile Photo»
│   ├── ui/DeletePhotoModal.tsx         # окно «Delete Photo»
│   └── index.ts                        # export { ProfilePhoto }
├── shared/lib/validatePhoto.ts         # проверка формата и размера фото, общая с постами
├── shared/lib/getCroppedImage.ts       # вырезает выбранную область фото, общая с постами
├── shared/ui/photo-cropper/            # фото под рамкой обрезки, общее с постами
├── shared/assets/image-outline.svg     # иконка заглушки, общая с постами
└── shared/ui/date-picker/              # проп fullWidth и ввод даты с маской
```

## features/edit-profile — форма

### Поля

| Поле          | Правила                                              |
| ------------- | ---------------------------------------------------- |
| Username\*    | 6–30 символов: латиница, цифры, `_` и `-`            |
| First Name\*  | до 50 символов, только буквы (латиница и кириллица)  |
| Last Name\*   | то же, что First Name                                |
| Date of birth | необязательное, возраст не меньше 13 лет             |
| Country, City | необязательные, город выбирается только после страны |
| About Me      | до 200 символов                                      |

Тексты ошибок — в `model/rules.ts`. Ошибка возраста заканчивается ссылкой
Privacy Policy на `/privacy-policy`, как в макете.

Правила username такие же, как при регистрации (`RegistrationDto` в Swagger).

### Поведение

-   Ошибка поля появляется, когда пользователь уходит с поля (`mode: 'onTouched'`),
    дальше поле проверяется при каждом вводе.
-   Кнопка «Save Changes» неактивна, пока в форме есть ошибки или пустые
    обязательные поля.
-   При смене страны выбранный город сбрасывается: старый город новой стране не
    подходит.
-   Дату рождения можно напечатать цифрами (слэши ставит маска) или выбрать в
    календаре по иконке.
-   `DatePicker` и `Select` подключены через `Controller` из React Hook Form:
    это наши компоненты, а не обычные `<input>`. У них свои `value` и `onChange`,
    а значение даты — объект `Date`, а не строка.

### Сохранение

Save Changes отправляет форму через `useUpdateProfile` (`PUT /api/v1/profile`).
Пока идёт запрос, кнопка неактивна. Пользователь остаётся на странице.

В запрос попадают **только изменённые поля**: так договорились с бэкендом, поле,
которого нет в запросе, он не меняет. `null` очищает поле. Если ничего не
изменилось, запрос не отправляется, сразу показывается сообщение об успехе.

-   **Успех:** зелёное сообщение «Your settings are saved!» (`useSuccessAlert`).
-   **Ошибка поля:** `409` (username занят) и `400` со списком `errorsMessages`
    показываются под своим полем через `setError`. Ошибки страны, города и даты
    рождения — в `Alert`: под страной и городом нет места для текста, а под датой
    стоит ссылка Privacy Policy для ошибки возраста.
-   **Остальные ошибки:** красный `Alert` «Server is not available!».

Значения формы и API переводит `model/profileFormValues.ts`:

| Форма         | API           | Как переводим                                        |
| ------------- | ------------- | ---------------------------------------------------- |
| `username`    | `username`    | как есть                                             |
| `firstName`   | `firstName`   | как есть                                             |
| `lastName`    | `lastName`    | как есть                                             |
| `dateOfBirth` | `dateOfBirth` | `Date` ↔ строка `YYYY-MM-DD`, пустое поле — `null`   |
| `country`     | `country`     | название из списка, пустое поле — `null`             |
| `city`        | `city`        | название из списка, пустое поле — `null`             |
| `aboutMe`     | `description` | пустое поле — `null` (по контракту очищает About me) |

-   Дату в строку переводит `format(date, 'yyyy-MM-dd')` из date-fns, а не
    `toISOString()`: тот переводит в UTC, и в наших часовых поясах ушёл бы
    предыдущий день. Обратно — `parseISO`, он читает дату по местному времени.
-   Ошибки бэкенда приходят с его именами полей, поэтому `toFormField` переводит
    `description` в `aboutMe`. Для `dateOfBirth`, `country` и `city` он
    возвращает `undefined`, и ошибка уходит в `Alert`.

## features/change-profile-photo — фото

### Как работает

1.  «Select Profile Photo» открывает окно «Add a Profile Photo».
2.  «Select from Computer» открывает выбор файла на компьютере.
3.  Файл проверяется (таблица ниже). Если не подходит, сверху окна появляется
    ошибка.
4.  Подходящее фото показывается под круглой маской: его можно двигать мышью,
    пальцем или стрелками и приближать до 3 раз.
5.  «Save» вырезает выбранную область и загружает её на сервер
    (`PUT /api/v1/profile/avatar`, поле `avatar`).
6.  Красный крестик на аватарке открывает окно «Delete Photo». «Yes» удаляет
    фото (`PUT /api/v1/profile` с `avatar: null`), «No» закрывает окно.

| Проверка          | Текст ошибки                                                 |
| ----------------- | ------------------------------------------------------------ |
| только PNG и JPEG | Error! The format of the uploaded photo must be PNG and JPEG |
| меньше 1 MB       | Error! Photo size must be less than 1 MB!                    |

### Как устроено

-   **Обрезка.** Общий `PhotoCropper` на библиотеке `react-easy-crop` показывает фото
    под кругом и сообщает, какой квадрат выбран. Сдвиг и приближение хранит
    `AddPhotoModal`. Сам квадрат вырезает `getCroppedImage`: рисует его на
    `<canvas>` и получает файл (`Blob`). Формат сохраняется исходный, чтобы у PNG
    не пропала прозрачность.
-   **Временные ссылки.** Чтобы показать фото до загрузки на сервер, используем
    `URL.createObjectURL`. Когда ссылка больше не нужна, освобождаем её через
    `URL.revokeObjectURL`, иначе браузер держит файл в памяти.
-   **Скрытый `<input type="file">`.** Стандартное поле выбора файла нельзя
    оформить как в макете, поэтому оно спрятано, а кнопка «Select from Computer»
    нажимает его через `ref`.

## shared/ui/date-picker — fullWidth и ввод даты

Две доработки общего `DatePicker`, обе описаны в
[README DatePicker](../src/shared/ui/date-picker/README.md):

-   **Проп `fullWidth`.** В макете поле даты растянуто на всю ширину формы. Без
    пропа компонент работает как раньше.
-   **Ввод даты с клавиатуры.** В календаре нет выбора года, и листать до года
    рождения по месяцам долго. Поэтому дату можно напечатать: пользователь вводит
    только цифры `12121989`, а маска сама ставит слэши `12/12/1989`. Когда дата
    дописана, открытый календарь переходит на её месяц. Маска — в
    `lib/maskDate.ts`, превращение текста в дату — в `lib/parseDate.ts`.
    `onChange` теперь получает и `undefined`, когда поле очистили.

## API профиля

Слой API лежит в `entities/profile` и `features/edit-profile`.

-   **`profileApi.getOwnProfile()`** — `GET /api/v1/profile`, свой профиль со
    всеми полями формы. Незаполненные поля приходят `null`. Хук —
    `useOwnProfile()`, ключ — `profileQueryKeys.own()`.
-   **`profileApi.updateProfile(dto)`** — `PUT /api/v1/profile` с телом
    `UpdateProfileDto`. Бэкенд отвечает `204 No Content`, тело не читаем.
-   **`UpdateProfileDto`** — `username?`, `firstName?`, `lastName?`,
    `dateOfBirth?`, `country?`, `city?`, `description?`, `avatar?`. Отсутствующее
    поле не меняется, `null` очищает поле. `avatar` принимает только `null`
    (удалить аватар), файл загружает `uploadAvatar`.
-   **`useUpdateProfile()`** — мутация. Username до сохранения хук читает из кэша
    `/me` в момент вызова мутации. При успехе инвалидирует `/me`, профиль, свой
    профиль и все посты (`postQueryKeys.all`): `postQueryKeys.detail(id)` тоже
    хранит username и аватар автора, а id постов пользователя хуку неизвестны.
    При ошибке пробрасывает исходную ошибку axios.
-   **`normalizeProfileError(error)`** — приводит ошибку к `ProfileError[]`
    (`{ field?, message }`): `400` — по элементу на каждое поле из
    `errorsMessages` с нейтральным текстом `Invalid value` (текст сервера на экран
    не выводим); `403` — сообщение о неподтверждённом email; `409` — ошибка на
    поле `username`; остальные — «Server is not available!».

## Ограничения и что дальше

-   **Поля профиля по контракту, а не по Swagger.** `firstName`, `lastName`,
    `dateOfBirth`, `country`, `city` и `GET /api/v1/profile` бэкенд согласовал, но
    на 1 декабря в Swagger их ещё нет. Пока бэкенд их не выкатит, таб General
    information показывает ошибку загрузки профиля.
-   **Страны и города — временный список** из четырёх стран в `model/options.ts`.
    Значение совпадает с названием (`Belarus`, `Minsk`): по контракту бэкенд
    хранит название. Когда в API появится справочник, список заменим на запрос
    через `useQuery`.
-   **Отличия от макета:** круг обрезки 332px вместо 316px. Поле даты рождения
    принимает ввод с клавиатуры, в макете его нет.
