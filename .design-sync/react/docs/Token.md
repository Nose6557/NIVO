---
category: Play
---

Слово-токен для завдань на порядок слів.

Зазвичай окремо не потрібен: `OrderBoard` створює токени сам. `used` приглушує слово, яке вже на рейці.

```jsx
<Token text="already" onClick={() => pick('already')} />
<Token text="already" used />
```
