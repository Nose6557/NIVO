import { frame } from "./frame.js";
import { pick } from "./markup.js";

/* Встановлення PWA: картка на головній і шторка з кроками для iPhone/iPad.
   Розмітка — з index.html; показ і приховування робить app.js. */
export default { title: "Головна/InstallPrompt" };

export const Card = {
  render: () => {
    const el = pick("#install-card");
    el.hidden = false;
    return frame(el, 640);
  }
};

export const MenuItem = {
  name: "Пункт у меню аватара",
  render: () => {
    const el = pick("#btn-install-menu");
    el.hidden = false;
    return frame(el, 280);
  }
};

export const IosSheet = {
  name: "Шторка iOS",
  parameters: { layout: "fullscreen" },
  render: () => {
    const el = pick("#install-sheet");
    el.hidden = false;
    return el;
  }
};
