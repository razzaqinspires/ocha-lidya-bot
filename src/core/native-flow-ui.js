import { loadPrivateRuntime, getPrivateRuntimeStatus } from '../private-runtime/loader.js';
import { logger } from './logger.js';

function parseButtonParams(button) {
  if (typeof button?.buttonParamsJson === 'string') return JSON.parse(button.buttonParamsJson);
  return button?.buttonParamsJson && typeof button.buttonParamsJson === 'object' ? button.buttonParamsJson : {};
}

function assertSections(params) {
  if (!Array.isArray(params.sections) || !params.sections.length)
    throw new Error('single_select membutuhkan setidaknya satu section.');
  for (const section of params.sections) {
    if (!Array.isArray(section.rows) || !section.rows.length)
      throw new Error('Setiap section single_select harus memiliki row.');
    if (section.rows.length > 10) throw new Error('single_select dibatasi maksimal 10 row per section.');
    for (const row of section.rows) {
      if (!String(row.id || '').trim() || !String(row.title || '').trim())
        throw new Error('Setiap row single_select membutuhkan id dan title.');
    }
  }
}

async function sendWithButtonBuilder(sock, message, payload = {}, status = {}) {
  try {
    const builder = sock
      .buttonBuilder()
      .setTitle(String(payload.title || 'OCHA LIDYA AI').slice(0, 80))
      .setSubtitle(String(payload.subtitle || 'NEXORA · RAZZAQ VENTURES').slice(0, 80))
      .setBody(String(payload.body || '').slice(0, 10000))
      .setFooter(String(payload.footer || 'Razzaq Ventures').slice(0, 80));
    if (payload.image) builder.setImage(payload.image);

    for (const button of Array.isArray(payload.buttons) ? payload.buttons : []) {
      const name = String(button?.name || '').toLowerCase();
      const params = parseButtonParams(button);
      if (name === 'quick_reply') {
        if (!params.display_text || !params.id) throw new Error('quick_reply membutuhkan display_text dan id.');
        builder.addReply(
          params.display_text,
          params.id,
          Object.fromEntries(Object.entries(params).filter(([key]) => !['display_text', 'id'].includes(key))),
        );
      } else if (name === 'cta_url') {
        const url = new URL(String(params.url || ''));
        const merchantUrl = params.merchant_url ? new URL(String(params.merchant_url)) : null;
        if (
          !['http:', 'https:'].includes(url.protocol) ||
          (merchantUrl && !['http:', 'https:'].includes(merchantUrl.protocol)) ||
          !params.display_text
        )
          throw new Error('cta_url membutuhkan label dan URL HTTP/HTTPS.');
        builder.addUrl(params.display_text, url.toString(), params.webview_interaction !== false, {
          ...Object.fromEntries(
            Object.entries(params).filter(
              ([key]) => !['display_text', 'url', 'merchant_url', 'webview_interaction'].includes(key),
            ),
          ),
          ...(merchantUrl ? { merchant_url: merchantUrl.toString() } : {}),
        });
      } else if (name === 'cta_copy') {
        if (!params.display_text || typeof params.copy_code !== 'string')
          throw new Error('cta_copy membutuhkan display_text dan copy_code.');
        builder.addCopy(
          params.display_text,
          params.copy_code,
          Object.fromEntries(Object.entries(params).filter(([key]) => !['display_text', 'copy_code'].includes(key))),
        );
      } else if (name === 'cta_call') {
        if (!params.display_text || !params.phone_number)
          throw new Error('cta_call membutuhkan display_text dan phone_number.');
        builder.addCall(params.display_text, params.phone_number);
      } else if (name === 'single_select') {
        assertSections(params);
        builder.addSelection(params.title || 'Pilih');
        for (const section of params.sections) {
          builder.makeSection(section.title || 'Pilihan', section.highlight_label || '');
          for (const row of section.rows) builder.makeRow(row.header || '', row.title, row.description || '', row.id);
        }
      } else {
        throw new Error(`Native Flow button type tidak didukung helper: ${name || '(empty)'}`);
      }
    }

    const result = await builder.send(message.chat, { quoted: message });
    return { sent: true, result, runtimeMode: status.mode, runtimeVersion: status.version };
  } catch (error) {
    logger.warn(
      { err: error, chat: message?.chat, runtimeVersion: status.version },
      'Native Flow card serialization failed',
    );
    return { sent: false, reason: 'serialization_failed', error, runtimeMode: status.mode };
  }
}

/**
 * Deliver the same mixed native-flow ButtonBuilder contract used by the private
 * runtime. Returns sent:false in public compatibility mode; callers must then
 * provide an explicit text fallback.
 */
export async function sendNativeFlowCard(sock, message, payload = {}) {
  await loadPrivateRuntime();
  const status = getPrivateRuntimeStatus();
  const supported =
    status.available === true &&
    status.capabilities.includes('native_flow_interactive_messages') &&
    typeof sock?.buttonBuilder === 'function';
  if (!supported) {
    return { sent: false, reason: status.reason || 'native_flow_capability_unavailable', runtimeMode: status.mode };
  }
  return sendWithButtonBuilder(sock, message, payload, status);
}

export const nativeFlowUiTestHooks = Object.freeze({ parseButtonParams, assertSections, sendWithButtonBuilder });
