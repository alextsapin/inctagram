# Navigation

`@/shared/ui/navigation` предоставляет общие иконки ссылок и индикатор ожидания перехода. Sidebar и BottomNavigation используют их с единой конфигурацией маршрутов.

| Экспорт              | Назначение                                                      |
| -------------------- | --------------------------------------------------------------- |
| `navigationIcons`    | Иконки по ключам `NavigationId` из `@/shared/config/navigation` |
| `LinkPendingSpinner` | Индикатор перехода внутри Next.js `Link`                        |

`LinkPendingSpinner` принимает обязательные `className: string` для обёртки, `show: boolean` для видимости и `onPendingChange: (pending: boolean) => void` для передачи состояния ссылки. Состояние определяется через `useLinkStatus` ближайшего `Link`, поэтому индикатор размещается внутри ссылки.

```tsx
import Link from 'next/link';

import { getProfileHref } from '@/shared/config/navigation';
import { LinkPendingSpinner, navigationIcons } from '@/shared/ui/navigation';

const ProfileIcon = navigationIcons.profile;

<Link href={getProfileHref(username)} aria-busy={profilePending}>
    <ProfileIcon />
    My Profile
    <LinkPendingSpinner
        className={css.spinner}
        show={profilePending}
        onPendingChange={onProfilePendingChange}
    />
</Link>;
```

Ссылки, подписи, группы и проверку активного маршрута определяет `shared/config/navigation`. AppLayout управляет сессией, видимостью вариантов навигации и общим состоянием перехода в профиль. Иконка дополняет видимую подпись или доступное имя ссылки.

[Руководство по Layout System](../../../../docs/layout-system.md#responsive-navigation)
