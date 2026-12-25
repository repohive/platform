export const PATTERN_TABS = [
  { id: "css", label: "CSS classes", group: "" },
  { id: "colors", label: "Colors", group: "Design" },
  { id: "typography", label: "Typography", group: "Design" },
  { id: "layout", label: "Layout", group: "Design" },
  { id: "fonts", label: "Fonts", group: "Design" },
  { id: "center", label: "Center elements", group: "Styling" },
  { id: "helpers", label: "Helpers", group: "Styling" },
  { id: "layouts", label: "Layouts", group: "Styling" },
  { id: "text", label: "Text manipulation", group: "Styling" },
] as const;
export type PatternTab = (typeof PATTERN_TABS)[number]["id"];
