import { parentPort, workerData } from 'node:worker_threads';
import { openWorkshop } from '../../examples/workshop/booking.mjs';

const { filename, member, gate } = workerData;
const workshop = openWorkshop(filename);
try {
  parentPort.postMessage('ready');
  if (Atomics.wait(gate, 0, 0, 10_000) === 'timed-out') throw new Error('启动超时');
  parentPort.postMessage({ member, ...workshop.register(member) });
} finally {
  workshop.close();
}
