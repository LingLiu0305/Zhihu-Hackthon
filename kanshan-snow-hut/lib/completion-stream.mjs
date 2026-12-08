/** @param {ReadableStream<Uint8Array>} body @param {(delta: string) => void} emit */
export async function readCompletionStream(body, emit) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let content = "";
  let finished = false;
  try {
    for (;;) {
      const { value = "", done } = await reader.read();
      const lines = (buffer + value).split("\n");
      buffer = lines.pop() ?? "";
      if (done && buffer) lines.push(buffer);
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const text = line.slice(5).trim();
        if (text === "[DONE]") {
          if (!content.trim()) throw new Error("empty stream");
          return content;
        }
        const frame = JSON.parse(text);
        if (frame.error) throw new Error("upstream error");
        const choice = frame.choices?.[0];
        if (choice?.finish_reason === "stop") finished = true;
        const delta = choice?.delta?.content;
        if (typeof delta === "string" && delta) {
          content += delta;
          if (content.length > 100_000) throw new Error("response too large");
          emit(delta);
        }
      }
      if (done) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (finished && content.trim()) return content;
  throw new Error("incomplete model reply");
}
