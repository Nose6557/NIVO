---
category: Play
---

Картка питання: категорія, завдання й довільний вміст.

Основа ігрового екрана. Порядок усередині: варіанти чи поле в `<div>` → `Feedback` (після відповіді) → головна кнопка.

```jsx
<QuestionCard category="Часи" prompt="She ___ the report, so we can send it now.">
  <div>
    <AnswerOption text="has finished" />
    <AnswerOption text="finished" />
  </div>
</QuestionCard>

<QuestionCard category="Порядок слів" prompt="Склади речення зі слів.">
  <div><OrderBoard tokens={['has', 'she', 'finished']} /></div>
  <button className="btn primary">Перевірити</button>
</QuestionCard>
```

Мітки біля категорії: `badge="Перевірка рівня"` (помаранчева) і `review` («Повторення»).
