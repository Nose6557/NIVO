import * as React from "react";

/* Опис над кожним компонентом — англійською навмисно: конвертер /design-sync
   бере його в README і викидає звідти кирилицю. */

export interface AnswerOptionProps {
  /** Текст варіанта, англійською. */
  text: string;
  /** Колір вердикту після відповіді; до відповіді не передавати. */
  state?: "right" | "wrong" | null;
  /** Після відповіді вимикаються всі варіанти. */
  disabled?: boolean;
  /** Отримує сам елемент кнопки. */
  onClick?: (button: HTMLButtonElement) => void;
}
/** Full-width answer button for multiple-choice questions, stack several inside a QuestionCard. */
export declare const AnswerOption: React.ForwardRefExoticComponent<AnswerOptionProps & React.RefAttributes<HTMLButtonElement>>;

export interface TokenProps {
  /** Слово на токені. */
  text: string;
  /** Приглушений: слово вже перенесене на рейку. */
  used?: boolean;
  /** Отримує сам елемент кнопки. */
  onClick?: (button: HTMLButtonElement) => void;
}
/** Word chip for word-order tasks, OrderBoard builds its own, so rarely needed alone. */
export declare const Token: React.ForwardRefExoticComponent<TokenProps & React.RefAttributes<HTMLButtonElement>>;

export interface OrderBoardElement extends HTMLDivElement {
  /** Зібране речення рядком. */
  getValue(): string;
  /** Зафіксувати відповідь: true — зелена рейка, false — червона. */
  lock(ok: boolean): void;
}
export interface OrderBoardProps {
  /** Слова в порядку показу (перемішує викликач). */
  tokens: string[];
  /** Слова, вже перенесені на рейку, по порядку. */
  picked?: string[];
  /** Зафіксований стан: зелена ("ok") або червона ("no") рейка; null — гра триває. */
  result?: "ok" | "no" | null;
}
/** Word-order task: a rail plus a pool of word tokens, read the sentence through the ref with getValue(). */
export declare const OrderBoard: React.ForwardRefExoticComponent<OrderBoardProps & React.RefAttributes<OrderBoardElement>>;

export interface FillInputProps {
  /** Початковий текст. Поле неконтрольоване: читати ref.current.value. */
  value?: string;
  disabled?: boolean;
  /** Викликається на Enter з елементом input. */
  onSubmit?: (input: HTMLInputElement) => void;
}
/** Text field for type-the-missing-word tasks, submits on Enter. */
export declare const FillInput: React.ForwardRefExoticComponent<FillInputProps & React.RefAttributes<HTMLInputElement>>;

export interface ProgressProps {
  /** Частка пройденого, 0…1. */
  value?: number;
  /** Лічильник, напр. «7 / 15». */
  count?: string;
  /** Серія, напр. «3 правильних поспіль»; null — рядка серії немає. */
  streak?: string | null;
  /** Підпис кнопки праворуч; без нього кнопки немає. */
  actionLabel?: string;
  /** Отримує елемент кнопки дії. */
  onAction?: (button: HTMLButtonElement) => void;
}
/** Top of the play screen: progress bar, question counter, streak and an action button. */
export declare const Progress: React.ForwardRefExoticComponent<ProgressProps & React.RefAttributes<HTMLDivElement>>;

export interface UaToggleProps {
  /** Переклад українською; null або порожній рядок ховає блок. */
  text?: string | null;
  /** Чи показано переклад. На клік компонент перемикається сам. */
  open?: boolean;
  onToggle?: (open: boolean) => void;
}
/** Toggle that reveals the Ukrainian translation of a sentence, Feedback already includes one. */
export declare const UaToggle: React.ForwardRefExoticComponent<UaToggleProps & React.RefAttributes<HTMLDivElement>>;

export interface FeedbackProps {
  /** true — «Правильно», false — «Правильна відповідь: {answer}». */
  correct: boolean;
  /** Правильна відповідь; видно, коли correct = false. */
  answer: string;
  /** Пояснення правила, українською. */
  explain: string;
  /** Переклад речення; null — без перемикача перекладу. */
  ua?: string | null;
  /** Одразу показати переклад. */
  uaOpen?: boolean;
  onUaToggle?: (open: boolean) => void;
}
/** Block shown after an answer: verdict, explanation and translation toggle. */
export declare const Feedback: React.ForwardRefExoticComponent<FeedbackProps & React.RefAttributes<HTMLDivElement>>;

export interface QuestionCardProps {
  /** Категорія українською; показується великими літерами. */
  category?: string;
  /** Завдання англійською; пропуск позначається ___. */
  prompt?: string;
  /** Помаранчева мітка біля категорії, напр. «Перевірка рівня»; порожній рядок ховає. */
  badge?: string;
  /** Показати мітку «Повторення». */
  review?: boolean;
  /** Варіанти або поле відповіді, Feedback і головна кнопка. */
  children?: React.ReactNode;
}
/** Question card: category tag, prompt, and answer controls as children. */
export declare const QuestionCard: React.ForwardRefExoticComponent<QuestionCardProps & React.RefAttributes<HTMLDivElement>>;

export interface LevelBadgeProps {
  /** Рівень CEFR, у кожного свій колір; null ховає бейдж. */
  level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | null;
}
/** Small coloured CEFR level badge for the bottom edge of the avatar button. */
export declare const LevelBadge: React.ForwardRefExoticComponent<LevelBadgeProps & React.RefAttributes<HTMLSpanElement>>;

export interface CategoryBarProps {
  /** Назва категорії, українською. */
  name: string;
  /** Точність 0…1; null — відповідей ще немає. Колір: жовтий до 0.5, блакитний від 0.5, фіолетовий від 0.7, зелений від 0.85. */
  accuracy?: number | null;
  /** Підпис праворуч замість відсотка, напр. «4/5». */
  value?: string;
}
/** Accuracy row: category name, coloured bar and percentage, stack rows in div.temper-bars. */
export declare const CategoryBar: React.ForwardRefExoticComponent<CategoryBarProps & React.RefAttributes<HTMLDivElement>>;

export interface ResultRowProps {
  /** Назва категорії, українською. */
  label: string;
  /** Рахунок «правильні/усі», напр. «4/5»; з нього ж рахується смуга. */
  value: string;
}
/** Session-summary row: category, bar and score, stack rows in div.res-breakdown. */
export declare const ResultRow: React.ForwardRefExoticComponent<ResultRowProps & React.RefAttributes<HTMLDivElement>>;
