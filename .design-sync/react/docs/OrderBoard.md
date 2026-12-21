---
category: Play
---

Завдання на порядок слів: рейка для речення й пул токенів під нею.

Клік переносить слово на рейку й назад. Стан компонент тримає сам, події про зміну немає — читай його через ref:

```jsx
const board = React.useRef(null);

<OrderBoard ref={board} tokens={['finished', 'has', 'she', 'report', 'already', 'the']} />
<button className="btn primary" onClick={() => {
  const answer = board.current.getValue();   // "she has already finished the report"
  board.current.lock(answer === correct);    // зелена або червона рейка
}}>Перевірити</button>
```

`tokens` показуються в переданому порядку — перемішай сам. Для статичного стану: `picked` і `result`. Зміна `tokens`, `picked` чи `result` починає дошку заново.
