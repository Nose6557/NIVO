---
category: Play
---

Поле для завдань «впиши слово».

Поле неконтрольоване: значення бери з `ref.current.value` або з аргументу `onSubmit` (Enter). Плейсхолдер «введіть слово і натисніть Enter» вбудований.

```jsx
<FillInput onSubmit={input => check(input.value)} />
<FillInput value="went" disabled />
```

Для форм входу й налаштувань воно не підходить — там `label.field` (див. README).
