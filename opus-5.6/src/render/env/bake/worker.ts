import { BakeRunner, type BakeTask } from './tasks';

const runner = new BakeRunner();
const port = self as unknown as { onmessage: ((e: MessageEvent<BakeTask>) => void) | null; postMessage(m: unknown, t?: ArrayBufferLike[]): void };
port.onmessage = (e) => {
  try {
    const { result, transfer } = runner.run(e.data);
    if (e.data.kind !== 'scene') port.postMessage({ result }, transfer);
  } catch (err) {
    port.postMessage({ error: String(err) });
  }
};
