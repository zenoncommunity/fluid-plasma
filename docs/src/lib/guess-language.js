export function guessLanguage(code) {
  const text = code.trim();
  if (text.startsWith("<")) return "html";
  if (/^(import|export|const|let|function)\b|\/\/ /m.test(text)) return "ts";
  if (/^[.:@[\w-][^\n{]*\{/m.test(text) && text.includes(":")) return "css";
  return "sh";
}
