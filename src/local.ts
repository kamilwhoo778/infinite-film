import { createRenderer } from "./renderer";

export type Bridge = Pick<Worker, "onerror" | "terminate" | "postMessage"> & {
  onmessage: ((event: MessageEvent) => void) | null;
};
export function localRenderer(): Bridge {
  let closed = false;
  const engine = createRenderer((data) => {
    if (!closed)
      queueMicrotask(() => {
        if (!closed) bridge.onmessage?.(new MessageEvent("message", { data }));
      });
  });
  const bridge: Bridge = {
    onmessage: null,
    onerror: null,
    postMessage(data) {
      if (!closed)
        queueMicrotask(() => {
          if (!closed)
            void engine.receive(new MessageEvent("message", { data }));
        });
    },
    terminate() {
      closed = true;
      engine.dispose();
    },
  };
  return bridge;
}
