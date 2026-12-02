import { useEffect, useState } from "react";

export type ColorPreference = "system" | "light" | "dark";
const preferenceKey = "molplot-color-mode";

export function useColorMode() {
  const [preference, setPreference] = useState<ColorPreference>(() => {
    const saved = localStorage.getItem(preferenceKey);
    return saved === "light" || saved === "dark" ? saved : "system";
  });
  const [query] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)"),
  );
  const [systemDark, setSystemDark] = useState(query.matches);
  useEffect(() => {
    const update = () => setSystemDark(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, [query]);
  const choose = (next: ColorPreference) => {
    localStorage.setItem(preferenceKey, next);
    setPreference(next);
  };
  return {
    preference,
    choose,
    dark: preference === "system" ? systemDark : preference === "dark",
  };
}
