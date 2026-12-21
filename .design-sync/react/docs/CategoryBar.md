---
category: Stats
---

Рядок «Шкали рівнів»: категорія, смуга точності й відсоток.

Рядки складай у `div.temper-bars`. Колір смуги компонент обирає сам за `accuracy`.

```jsx
<div className="temper-bars">
  <CategoryBar name="Артиклі" accuracy={0.9} />
  <CategoryBar name="Умовні речення" accuracy={0.32} />
  <CategoryBar name="Ідіоми" accuracy={null} />
</div>
```

`accuracy` — частка 0…1; `null` означає «ще немає відповідей» і показує «—».
