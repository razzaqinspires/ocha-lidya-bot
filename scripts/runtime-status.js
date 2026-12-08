import { readWhatsAppRuntimeStatus } from '../src/runtime/whatsapp-runtime-status.js';
import { getModelCatalogWorkerRuntimeStatus } from '../src/ai/model-catalog-worker-manager.js';

const [whatsapp, worker] = await Promise.all([
  readWhatsAppRuntimeStatus(),
  getModelCatalogWorkerRuntimeStatus()
]);
const output = {
  checkedAt: new Date().toISOString(),
  whatsapp: {
    state: whatsapp.liveState,
    reason: whatsapp.reason,
    processAlive: whatsapp.processAlive,
    heartbeatFresh: whatsapp.heartbeatFresh,
    heartbeatAgeMs: whatsapp.heartbeatAgeMs,
    pid: whatsapp.status?.pid ?? null,
    connectionState: whatsapp.status?.connectionState ?? null,
    socket: whatsapp.status?.socket ?? null,
    socketGeneration: whatsapp.status?.socketGeneration ?? null,
    reconnectPending: whatsapp.status?.reconnectPending ?? null,
    interventionRequired: whatsapp.status?.interventionRequired ?? null,
    lastDisconnect: whatsapp.status?.lastDisconnect ?? null,
    lastInboundAt: whatsapp.status?.lastInboundAt ?? null,
    eventLoopDelayMs: whatsapp.status?.eventLoopDelayMs ?? null
  },
  modelCatalogWorker: worker
};
process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
if (whatsapp.liveState !== 'SOCKET_OPEN' && process.env.OCHA_RUNTIME_STATUS_STRICT === '1') process.exitCode = 1;
