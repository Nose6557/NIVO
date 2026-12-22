/* Тонкі React-обгортки над фабриками window.NivoUI з ui/*.js — для Claude Design.
   Розмітку, класи й поведінку створює справжня фабрика; тут лише монтування. */
import { createElement, forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import "../../ui/answer-option.js";
import "../../ui/token.js";
import "../../ui/order-board.js";
import "../../ui/fill-input.js";
import "../../ui/progress.js";
import "../../ui/ua-toggle.js";
import "../../ui/feedback.js";
import "../../ui/question-card.js";
import "../../ui/level-badge.js";
import "../../ui/category-bar.js";
import "../../ui/result-row.js";

/* data — пропси, зміна яких перестворює вузол; live — ті, що йдуть у el.update();
   events — колбеки, завжди викликається найсвіжіший. */
function wrap(name, { data = [], live = [], events = [], slot = false }) {
  const factory = window.NivoUI["create" + name];
  const take = (props, keys) => {
    const out = {};
    keys.forEach(k => { if (props[k] !== undefined) out[k] = props[k]; });
    return out;
  };

  const Component = forwardRef(function (props, ref) {
    const latest = useRef(props);
    const host = useRef(null);
    /* Чи є кнопка дії / рядок серії, фабрика вирішує під час створення. */
    const shape = name === "Progress" ? props.streak == null : null;
    const dataKey = JSON.stringify([take(props, data), shape]);
    const liveKey = JSON.stringify(take(props, live));

    const node = useMemo(() => {
      const handlers = {};
      events.forEach(k => {
        handlers[k] = (...args) => latest.current[k] && latest.current[k](...args);
      });
      return factory({ ...take(props, data), ...take(props, live), ...handlers });
    }, [dataKey]);

    useLayoutEffect(() => { latest.current = props; });
    useLayoutEffect(() => { host.current.replaceChildren(node); }, [node]);

    const applied = useRef(null);
    useLayoutEffect(() => {
      if (applied.current && applied.current.node === node && applied.current.liveKey !== liveKey) {
        node.update(take(latest.current, live));
      }
      applied.current = { node, liveKey };
    }, [node, liveKey]);

    useImperativeHandle(ref, () => node, [node]);

    return createElement("span", { ref: host, "data-nivo": name, style: { display: "contents" } },
      slot ? createPortal(props.children, node) : null);
  });
  Component.displayName = name;
  return Component;
}

export const AnswerOption = wrap("AnswerOption", { data: ["text", "state", "disabled"], events: ["onClick"] });
export const Token = wrap("Token", { data: ["text", "used"], events: ["onClick"] });
export const OrderBoard = wrap("OrderBoard", { data: ["tokens", "picked", "result"] });
export const FillInput = wrap("FillInput", { data: ["value", "disabled"], events: ["onSubmit"] });
export const Progress = wrap("Progress", {
  data: ["actionLabel"], live: ["value", "count", "streak"], events: ["onAction"]
});
export const UaToggle = wrap("UaToggle", { live: ["text", "open"], events: ["onToggle"] });
export const Feedback = wrap("Feedback", {
  live: ["correct", "answer", "explain", "ua", "uaOpen"], events: ["onUaToggle"]
});
export const QuestionCard = wrap("QuestionCard", { live: ["category", "prompt", "badge", "review"], slot: true });
export const LevelBadge = wrap("LevelBadge", { data: ["level"] });
export const CategoryBar = wrap("CategoryBar", { data: ["name", "accuracy", "value"] });
export const ResultRow = wrap("ResultRow", { data: ["label", "value"] });
