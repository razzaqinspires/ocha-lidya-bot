import { getConfig, updateConfig } from '../../core/config.js';
import { getCommandSanction, formatDuration } from '../../core/command-governor.js';
import {
  flushWhatsAppTrafficAudit,
  getWhatsAppTrafficSnapshot,
  pauseWhatsAppOutbound,
  readRecentWhatsAppTrafficAudit,
  resumeWhatsAppOutbound,
} from '../../core/whatsapp-traffic-guard.js';
import { getModelCatalogWorkerRuntimeStatus } from '../../ai/model-catalog-worker-manager.js';
import { getConsciousnessStatus } from '../../runtime/consciousness-runtime.js';
import { getKernelTelemetrySnapshot } from '../../runtime/kernel-telemetry.js';

function formatJakartaTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '-';
  return date.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'short', timeStyle: 'medium' });
}

export default {
  name: 'guard',
  aliases: ['commandguard', 'antispam'],
  category: 'owner',
  ownerOnly: true,
  privateOnly: true,
  usage: '<cooldown|antispam|traffic|status> [on|off|status|diagnose|history|pause|resume]',
  description: 'Kontrol command anti-spam, pembatas outbound WhatsApp, dan observability trafik',
  async execute({ m, args }) {
    const [key = 'status', value = 'status'] = args;
    const config = getConfig();
    if (key === 'traffic' || key === 'outbound') {
      const action = String(value).toLowerCase();
      if (action === 'pause') {
        await pauseWhatsAppOutbound('manual owner pause via .guard traffic', {
          kind: 'owner_manual',
          source: 'command:guard',
        });
        return m.reply(
          'Outbound WhatsApp dijeda. Pesan otomatis dan balasan baru ditahan; penerimaan pesan tetap berjalan. Gunakan .guard traffic resume setelah pemeriksaan.',
        );
      }
      if (action === 'resume') {
        await resumeWhatsAppOutbound({ source: 'command:guard' });
        return m.reply('Outbound WhatsApp dilanjutkan. Pemeriksaan rate limit dan duplicate suppression tetap aktif.');
      }
      const t = getWhatsAppTrafficSnapshot();
      const kernel = getKernelTelemetrySnapshot();
      if (action === 'diagnose' || action === 'doctor') {
        await flushWhatsAppTrafficAudit();
        const history = await readRecentWhatsAppTrafficAudit({ limit: 100, sinceMs: 24 * 60 * 60_000 });
        const relevantCodes = new Set([
          'manual_pause',
          'circuit_open',
          'global_rate_limit',
          'chat_rate_limit',
          'unattributed_background_burst',
          'duplicate_payload',
          'access_denied_manual_pause',
          'rate_limit_circuit_opened',
          'manual_outbound_pause',
        ]);
        const events = history.filter(
          item =>
            relevantCodes.has(item.code) ||
            ['outbound_resumed', 'outbound_auto_resumed', 'outbound_failure'].includes(item.event),
        );
        const latestEvents =
          events
            .slice(-8)
            .map(item => {
              const detail = [
                item.code || item.event,
                item.source || 'unknown-source',
                item.transport || null,
                item.statusCode ? `HTTP ${item.statusCode}` : null,
              ]
                .filter(Boolean)
                .join(' · ');
              return `${formatJakartaTime(item.at)} — ${detail}`;
            })
            .join('\n') || '- Belum ada event relevan dalam audit 24 jam';
        const connectionStatus = String(kernel.connection.status || 'unknown').toUpperCase();
        const guardState = !t.outbound.enabled
          ? 'DISABLED'
          : t.outbound.manuallyPaused
            ? 'MANUAL PAUSE'
            : t.outbound.circuitOpen
              ? 'CIRCUIT OPEN'
              : 'ACTIVE';
        let diagnosis = 'Guard aktif. Tidak ada pause atau circuit terbuka saat pemeriksaan.';
        let recommendation = 'Uji .ping atau command ringan. Jika gagal lagi, jalankan .guard traffic history.';
        if (!t.outbound.enabled) {
          diagnosis =
            'Traffic guard dinonaktifkan melalui konfigurasi. Pemeriksaan rate/dedup lokal tidak sedang diberlakukan.';
          recommendation = 'Periksa konfigurasi whatsappTrafficGuard.enabled sebelum mengaktifkan kembali.';
        } else if (t.outbound.manuallyPaused) {
          diagnosis = `Outbound sedang dijeda (${t.outbound.pauseKind || 'legacy/unknown'}). Alasan: ${t.outbound.pauseReason || 'tidak tercatat'}.`;
          recommendation = 'Periksa event dan status koneksi terlebih dahulu. Resume hanya setelah penyebab ditangani.';
        } else if (t.outbound.circuitOpen) {
          diagnosis = `Circuit outbound terbuka sampai ${formatJakartaTime(t.outbound.pauseUntil)} (${t.outbound.pauseKind || 'cooldown'}). Alasan: ${t.outbound.pauseReason || 'tidak tercatat'}.`;
          recommendation = 'Tunggu cooldown lokal berakhir dan periksa penyebab rate limit. Jangan memaksa pengiriman.';
        } else if (connectionStatus === 'CLOSE' || connectionStatus === 'UNKNOWN') {
          diagnosis = `Traffic guard tidak sedang pause, tetapi status koneksi WhatsApp adalah ${connectionStatus}. Masalah balasan dapat berasal dari lifecycle koneksi, bukan traffic guard.`;
          recommendation =
            'Periksa log connection.update, status socket aktif, dan proses reconnect. Jangan hapus file autentikasi untuk Connection Failure generik.';
        } else if (connectionStatus === 'CONNECTING') {
          diagnosis =
            'Traffic guard aktif dan socket masih dalam fase connecting; belum dapat dipastikan bahwa outbound siap.';
          recommendation = 'Tunggu status koneksi menjadi OPEN, lalu uji satu command ringan.';
        } else if (events.some(item => relevantCodes.has(item.code))) {
          const lastBlock = [...events].reverse().find(item => relevantCodes.has(item.code));
          diagnosis = `Guard saat ini aktif, tetapi audit mencatat penahanan/pause terakhir: ${lastBlock.code || lastBlock.event}${lastBlock.reason ? ` — ${lastBlock.reason}` : ''}.`;
          recommendation = 'Periksa riwayat dan waktu event. Penahanan lama tidak membuktikan bahwa guard masih pause.';
        }
        return m.reply(
          `*WHATSAPP TRAFFIC DIAGNOSTICS*\nConnection: ${connectionStatus} | reconnects=${kernel.connection.reconnects}\nOutbound guard: ${guardState}\nCurrent pause kind: ${t.outbound.pauseKind || '-'}\nCurrent pause reason: ${t.outbound.pauseReason || '-'}\nCurrent pause since: ${formatJakartaTime(t.outbound.pausedAt)}\nLast pause: ${t.outbound.lastPauseKind || '-'} | ${formatJakartaTime(t.outbound.lastPauseAt)}\nLast pause source: ${t.outbound.lastPauseSource || '-'} | status=${t.outbound.lastPauseStatusCode || '-'}\nLast transition: ${t.outbound.lastTransition || '-'} | ${formatJakartaTime(t.outbound.lastTransitionAt)}\nOutbound counters: attempted/min=${t.outbound.attemptedLastMinute}, sent=${t.outbound.sent}, suppressed=${t.outbound.suppressed}, failed=${t.outbound.failed}\n\n*DIAGNOSIS*\n${diagnosis}\n\n*RECOMMENDATION*\n${recommendation}\n\n*RECENT GUARD EVENTS · 24H*\n${latestEvents}\n\nDetail audit: data/operations/whatsapp-traffic.jsonl`,
        );
      }
      if (action === 'history') {
        await flushWhatsAppTrafficAudit();
        const history = await readRecentWhatsAppTrafficAudit({ limit: 30, sinceMs: 24 * 60 * 60_000 });
        const relevant = history.filter(
          item =>
            item.event === 'alert' ||
            item.event === 'outbound_failure' ||
            item.event === 'outbound_resumed' ||
            item.event === 'outbound_auto_resumed',
        );
        const lines = relevant.slice(-20).map(item => {
          const label = item.code || item.event;
          const fields = [
            item.source,
            item.transport,
            item.statusCode ? `HTTP ${item.statusCode}` : null,
            item.pauseKind,
            item.reason,
          ].filter(Boolean);
          return `${formatJakartaTime(item.at)} — ${label}${fields.length ? ` — ${fields.join(' | ')}` : ''}`;
        });
        return m.reply(
          `*WHATSAPP TRAFFIC HISTORY · 24 JAM*\n${lines.join('\n') || 'Belum ada event audit dalam rentang ini.'}\n\nAudit tersimpan di data/operations/whatsapp-traffic.jsonl; isi pesan dan JID mentah tidak ditampilkan.`,
        );
      }
      await flushWhatsAppTrafficAudit();
      const audit = await readRecentWhatsAppTrafficAudit({ limit: 12, sinceMs: 60 * 60_000 });
      const modelWorker = await getModelCatalogWorkerRuntimeStatus().catch(() => ({
        lifecycle: 'UNKNOWN',
        healthy: false,
      }));
      const nadi = getConsciousnessStatus();
      const hosts = t.fetch.hosts.map(item => `${item.host}: ${item.count}`).join('\n') || '-';
      const fetchSources = t.fetch.sources.map(item => `${item.source}: ${item.count}`).join('\n') || '-';
      const tasks =
        t.backgroundTasks
          .map(
            item =>
              `${item.name}: running=${item.running}, total=${item.started}, failed=${item.failed}, last=${item.lastFinishedAt || '-'}`,
          )
          .join('\n') || '-';
      const recentAlerts =
        [
          ...t.alerts.slice(-8).map(item => `${item.code} (${item.source || item.host || 'system'})`),
          ...audit
            .slice(-8)
            .map(
              item =>
                `${item.event}${item.code ? `:${item.code}` : ''} (${item.source || item.host || 'system'}, pid=${item.processId || '-'})`,
            ),
        ]
          .slice(-12)
          .join('\n') || '-';
      return m.reply(
        `*WHATSAPP ↔ AC/NADI OPERATIONS*\nWhatsApp connection: ${kernel.connection.status.toUpperCase()} | reconnects=${kernel.connection.reconnects}\nNADI component: ${nadi.ready ? 'READY' : 'UNAVAILABLE'} | heartbeat=${nadi.heartbeatCount || 0} | lastBeat=${nadi.lastBeatAt || '-'}\nNADI version/source: ${nadi.componentVersion || '-'} / ${nadi.componentSource || '-'}\nNADI last error: ${nadi.lastError || '-'}\nAggregate messages: inbound=${kernel.counters.incomingMessages} | outbound=${kernel.counters.botOutputMessages} | AI requests=${kernel.counters.aiRequests} | AI failures=${kernel.counters.aiFailures}\n\n*WHATSAPP TRAFFIC GUARD*\nOutbound guard: ${t.outbound.enabled ? 'ON' : 'OFF'}\nManual pause: ${t.outbound.manuallyPaused ? 'YES' : 'NO'}\nPause kind: ${t.outbound.pauseKind || '-'} | since=${formatJakartaTime(t.outbound.pausedAt)}\nLast transition: ${t.outbound.lastTransition || '-'} | ${formatJakartaTime(t.outbound.lastTransitionAt)}\nCircuit open: ${t.outbound.circuitOpen ? 'YES' : 'NO'}\nPause reason: ${t.outbound.pauseReason || '-'}\nPause until: ${t.outbound.pauseUntil || '-'}\nAttempts/min: ${t.outbound.attemptedLastMinute} / ${t.outbound.maxGlobalPerMinute}\nSent since process start: ${t.outbound.sent}\nSuppressed: ${t.outbound.suppressed}\nFailed: ${t.outbound.failed}\n\n*FETCH / 60s*\nTotal: ${t.fetch.totalLastMinute} (process total ${t.fetch.totalSinceProcessStart})\n${hosts}\n\n*FETCH SOURCES / 60s*\n${fetchSources}\n\n*BACKGROUND TASKS*\n${tasks}\n\n*DETACHED MODEL CATALOG WORKER*\nState: ${modelWorker.lifecycle} | healthy=${modelWorker.healthy ? 'YES' : 'NO'} | pid=${modelWorker.pid || '-'} | heartbeat=${modelWorker.heartbeatAgeMs == null ? '-' : `${Math.round(modelWorker.heartbeatAgeMs / 1000)}s`}\n\n*RECENT ALERTS / PERSISTED AUDIT*\n${recentAlerts}\n\nAudit: data/operations/whatsapp-traffic.jsonl`,
      );
    }
    if (key === 'status' || key === 'show') {
      const guard = config.commandGuard;
      const traffic = getWhatsAppTrafficSnapshot().outbound;
      return m.reply(
        `COMMAND GOVERNOR\nCooldown adaptif: ${guard.cooldown.enabled ? 'ON' : 'OFF'}\nAnti-spam command: ${guard.antiSpam.enabled ? 'ON' : 'OFF'}\nOutbound traffic guard: ${traffic.enabled ? 'ON' : 'OFF'}\nOutbound pause: ${traffic.manuallyPaused || traffic.circuitOpen ? 'ACTIVE' : 'OFF'}\nPeringatan harian: ${guard.antiSpam.dailyWarnings}\nZona reset: Asia/Jakarta\nDetail: .guard traffic status`,
      );
    }
    if (!['on', 'off'].includes(String(value || '').toLowerCase()))
      return m.reply(
        'Gunakan .guard cooldown on|off, .guard antispam on|off, atau .guard traffic status|diagnose|history|pause|resume.',
      );
    const enabled = value.toLowerCase() === 'on';
    if (key === 'cooldown')
      await updateConfig(
        c => {
          c.commandGuard.cooldown.enabled = enabled;
        },
        { actor: m.sender, reason: `adaptive command cooldown ${enabled ? 'on' : 'off'}` },
      );
    else if (['antispam', 'spam'].includes(key))
      await updateConfig(
        c => {
          c.commandGuard.antiSpam.enabled = enabled;
        },
        { actor: m.sender, reason: `anti spam ${enabled ? 'on' : 'off'}` },
      );
    else
      return m.reply(
        'Gunakan: .guard cooldown on|off | .guard antispam on|off | .guard traffic status|diagnose|history|pause|resume | .guard status',
      );
    return m.reply(`${key === 'cooldown' ? 'Adaptive cooldown' : 'Anti-spam'} global: *${enabled ? 'ON' : 'OFF'}*.`);
  },
};
