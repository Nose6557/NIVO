---
category: Play
---

Верх ігрового екрана: смуга прогресу, лічильник, серія й кнопка дії.

Стоїть над `QuestionCard`. Зміна `value`, `count`, `streak` їде плавно.

```jsx
<Progress value={0.4} count="7 / 15" streak="3 правильних поспіль" actionLabel="Вийти" onAction={exit} />
<Progress value={0.25} count="5 / 16" streak={null} actionLabel="Пропустити тест" />
```

`value` — частка 0…1, не відсоток.
