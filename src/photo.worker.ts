import { createRenderer } from "./renderer";
const engine = createRenderer((data, options) =>
  self.postMessage(data, options),
);
self.onmessage = engine.receive;
