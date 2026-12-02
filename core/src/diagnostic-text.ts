/** Preserve diagnostic line breaks and indentation while omitting empty lines. */
export function diagnosticText(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .join("\n");
}
