"use strict";

const CHAT_CHARSETS = {
  chat: " ░▒▓█",
  "chat-dots": " .:+#",
  "chat-shade": " ░▒▓█",
  "chat-lines": " -=#",
};

const DEFAULT_FENCE = "```";

function padLines(lines, cols) {
  return lines.map((line) => {
    const width = Array.from(line).length;
    if (width >= cols) return line;
    return line + " ".repeat(cols - width);
  });
}

function wrap(text, opts = {}) {
  const lines = text.split("\n");
  const cols = opts.columns || Math.max(...lines.map((line) => Array.from(line).length), 0);
  const body = opts.pad === false ? lines : padLines(lines, cols);
  const fence = opts.fence === undefined ? DEFAULT_FENCE : opts.fence;
  if (!fence) return body.join("\n");
  return `${fence}\n${body.join("\n")}\n${fence}`;
}

function fence(text, opts = {}) {
  return wrap(text, opts);
}

function unwrap(text) {
  return String(text).replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "");
}

module.exports = {
  CHAT_CHARSETS,
  DEFAULT_FENCE,
  wrap,
  fence,
  unwrap,
  padLines,
};
