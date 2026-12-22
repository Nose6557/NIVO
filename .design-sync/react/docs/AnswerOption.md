---
category: Play
---

Кнопка варіанта відповіді на всю ширину картки.

Складай 4 варіанти стосом у `QuestionCard`. До відповіді — без `state`. Після відповіді став `disabled` усім, `state="right"` правильному й `state="wrong"` обраному хибному.

```jsx
<AnswerOption text="has worked" state="wrong" disabled />
<AnswerOption text="have been working" state="right" disabled />
<AnswerOption text="am working" disabled />
```

`onClick` отримує елемент кнопки, а не подію.
