import "../ui/theory-card.js";
import { frame, UI } from "./frame.js";
import presentPerfect from "../theory/present-perfect.json";
import articleA from "../theory/article-a-an.json";
import sayTell from "../theory/say-tell.json";

export default {
  title: "Теорія/TheoryCard",
  render: args => frame(UI().createTheoryCard(args), 420),
  args: { card: presentPerfect, levels: ["A2", "B1"], eyebrow: "Теорія · Часи", ua: true }
};

// Повна картка: формула, випадки, помилки, порівняння
export const Full = {};

// Без перекладу прикладів — як на B2+
export const WithoutTranslation = { args: { ua: false } };

// Картка без формули, лише випадки
export const CasesOnly = { args: { card: articleA, levels: ["A1", "A2", "B1"], eyebrow: "Теорія · Артиклі" } };

// Коротка картка: формула, приклади, помилки
export const Short = { args: { card: sayTell, levels: ["A2"], eyebrow: "Теорія · Лексика" } };
