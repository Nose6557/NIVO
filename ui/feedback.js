/* ui/feedback.js — блок після відповіді (.feedback): вердикт, пояснення
   і переклад. Потребує ui/ua-toggle.js.

   el.update({ correct, answer, explain, ua, uaOpen, theory }) заповнює блок наново.
   theory — необов'язкове { label, onOpen }: посилання на картку теорії теми. */
(function () {
  "use strict";
  const UI = (window.NivoUI = window.NivoUI || {});

  /** @param {{correct?:boolean, answer?:string, explain?:string, ua?:string|null, uaOpen?:boolean, theory?:{label:string,onOpen:Function}|null, onUaToggle?:Function}} props */
  UI.createFeedback = function (props = {}) {
    const el = document.createElement("div");
    el.className = "feedback";

    const verdict = document.createElement("p");
    verdict.className = "verdict";
    el.appendChild(verdict);

    const explain = document.createElement("p");
    explain.className = "explain";
    el.appendChild(explain);

    const ua = UI.createUaToggle({ onToggle: props.onUaToggle });
    el.appendChild(ua);

    const theory = document.createElement("button");
    theory.type = "button";
    theory.className = "link-btn theory-link";
    theory.hidden = true;
    el.appendChild(theory);

    el.update = next => {
      verdict.textContent = next.correct ? "Правильно" : "Правильна відповідь: " + next.answer;
      verdict.className = "verdict " + (next.correct ? "ok" : "no");
      explain.textContent = next.explain;
      ua.update({ text: next.ua, open: next.uaOpen });
      theory.hidden = !next.theory;
      if (next.theory) {
        theory.textContent = "Теорія: " + next.theory.label + " →";
        theory.onclick = next.theory.onOpen;
      }
    };

    if (props.explain !== undefined) el.update(props);
    return el;
  };
})();
