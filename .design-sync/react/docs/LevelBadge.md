---
category: Level
---

Бейдж рівня CEFR, колір — за рівнем.

Розрахований на нижній край аватара. Поза flex-контейнером розтягується на всю ширину, тому завжди клади його в `.level-badge-wrap` або flex.

```jsx
<button className="avatar-btn" data-level="B1">
  <span>N</span>
  <span className="level-badge-wrap"><LevelBadge level="B1" /></span>
</button>
```

`data-level` на кнопці фарбує літеру в колір того ж рівня.
