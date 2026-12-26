import { analyze } from "./analyze.ts";

self.onmessage = async (event: MessageEvent<string | File>) => {
  try {
    const raw = typeof event.data === "string" ? event.data : await event.data.arrayBuffer();
    self.postMessage(await analyze(raw));
  } catch {
    self.postMessage({ error: "invalid" });
  }
};
