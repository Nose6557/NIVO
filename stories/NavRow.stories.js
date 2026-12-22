import "../ui/nav-row.js";
import { frame, UI } from "./frame.js";

export default {
  title: "Теорія/NavRow",
  render: args => {
    const box = document.createElement("div");
    box.className = "nav-list";
    box.appendChild(UI().createNavRow(args));
    return frame(box);
  },
  args: { title: "Past Simple", value: "A2" }
};

export const Default = {};

export const List = {
  render: () => {
    const box = document.createElement("div");
    box.className = "nav-list";
    [["Past Simple", "A2"], ["Артикль a / an", "A1"],
     ["Фразові дієслова: put off, run out of, figure out, point out", "B1–B2"],
     ["Усі теми", "120"]]
      .forEach(([title, value]) => box.appendChild(UI().createNavRow({ title, value })));
    return frame(box);
  }
};
