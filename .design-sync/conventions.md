# NIVO: як будувати екрани

NIVO — тренажер англійської для україномовних. Інтерфейс і пояснення — українською, на «ти»; завдання й варіанти відповідей — англійською. Тема одна — темна.

## Налаштування

Провайдер чи обгортка не потрібні, навіть якщо нижче згадано контекст зі Storybook. Досить `components/bundle.css` і `components/bundle.js`; компоненти лежать у `window.Nivo`.

- `bundle.css` сам задає чорне тло `body`, колір тексту й шрифти. Не кладіть компоненти на світле тло: текст стане нечитабельним. Якщо тло сторінки перекрите, обгорніть вміст у `background: var(--bg); color: var(--text)`.
- CSS скидає `margin` і `padding` усім елементам. Відступи задавайте явно.
- Клас `.screen` має `display: none`, поки немає `.active`. Для макета він не потрібен.

## Стилі: готові класи й токени

Компонентів 11, решта — класи на звичайних елементах. Нових класів із цим стилем не вигадуйте; власну розкладку робіть інлайн-стилями з токенами.

| Що | Класи |
|---|---|
| Контейнер сторінки | `shell` (1080px), `shell narrow` (660px — вхід, підсумок) |
| Стос із відступом 24px | `panel` |
| Кнопки | `btn primary`, `btn ghost`, розміри `big`, `small`, стан `loading`; текстова — `link-btn` |
| Поле форми | `label.field` > `span` + `input` + `p.field-error`; помилка — `has-error` на `label` |
| Повідомлення | `note`, `note dim`, `note error`, `note success` |
| Перемикач вкладок | `segmented` > `seg-thumb` + дві `seg` (`active`) |
| Вимикач | `button.lock-switch` з `role="switch"` і `aria-checked` |
| Вибір рівня | `level-picker` > `button` (`active`) |
| Шапка | `topbar` > `brand-sm` + `topbar-right`; аватар — `avatar-btn` |
| Герой головної | `hero`, `eyebrow`, `hero-title`, `hero-text`, `hero-actions` |
| Статистика | `stat-block` > чотири `stat` > `stat-num` + `stat-lab` |
| Підсумок сесії | `panel result`, `result-score`, `result-line`, `res-breakdown` |
| Модалка | `modal-overlay` > `modal` > `modal-head`, `modal-actions` |

Токени:

- **Поверхні:** `--bg` сторінка, `--surface` картка, `--fill` поле чи варіант у картці, `--border`.
- **Текст:** `--text`, `--text-muted`.
- **Вердикт:** `--ok`, `--no`. Зелений `--green` — ще й колір головної дії; одна `btn primary` на екран.
- **Рівні:** `--lvl-a1` … `--lvl-c2`. Простіше поставити `data-level="B1"` на елемент і брати `var(--level-color)`.
- **Радіус:** `--r` (20px) для карток, `--r-in` (12px) для елементів у картці й полів, 99px для кнопок і міток.

Заголовки `h1`–`h3` — Unbounded, решта — IBM Plex Sans; обидва вже підключені.

## Де правда

Перед стилізацією читайте `components/bundle.css`, `tokens.css`, `tokens.json`. Пропси — `components/index.d.ts`, приклади — `components/<Name>/README.md`.

## Приклад: ігровий екран

```jsx
const { Progress, QuestionCard, AnswerOption, Feedback } = window.Nivo;

<div className="shell narrow">
  <Progress value={0.4} count="7 / 15" streak="3 правильних поспіль" actionLabel="Вийти" />
  <QuestionCard category="Часи" prompt="She ___ the report, so we can send it now.">
    <div>
      <AnswerOption text="has finished" state="right" disabled />
      <AnswerOption text="finished" state="wrong" disabled />
      <AnswerOption text="is finishing" disabled />
      <AnswerOption text="had finished" disabled />
    </div>
    <Feedback correct={false} answer="has finished"
      explain="Present Perfect: дія завершилась, а результат важливий зараз."
      ua="Вона закінчила звіт, тож можемо його надсилати." />
    <button className="btn primary">Далі</button>
  </QuestionCard>
</div>
```
