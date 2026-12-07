import { readRecentWhatsAppIncidents } from '../src/runtime/whatsapp-incident-journal.js';

const requested = Number(process.argv.find(value => /^--limit=/.test(value))?.split('=')[1] ?? 50);
try {
  const result = await readRecentWhatsAppIncidents({ limit: requested });
  process.stdout.write(`${JSON.stringify({ count: result.incidents.length, incidents: result.incidents }, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`WhatsApp incident journal unavailable: ${error?.message || error}\n`);
  process.exitCode = 1;
}
