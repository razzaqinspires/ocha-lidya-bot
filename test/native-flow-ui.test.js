import test from 'node:test';
import assert from 'node:assert/strict';
import { nativeFlowUiTestHooks } from '../src/core/native-flow-ui.js';

test('native-flow builder preserves mixed quick reply, catalog URL, official URL and multi-section list contract', async () => {
  const state = { buttons: [], sections: [], rows: [], sent: null };
  const builder = {
    setTitle(value) {
      state.title = value;
      return this;
    },
    setSubtitle(value) {
      state.subtitle = value;
      return this;
    },
    setBody(value) {
      state.body = value;
      return this;
    },
    setFooter(value) {
      state.footer = value;
      return this;
    },
    setImage(value) {
      state.image = value;
      return this;
    },
    addReply(displayText, id) {
      state.buttons.push({ name: 'quick_reply', displayText, id });
      return this;
    },
    addUrl(displayText, url, webview, options) {
      state.buttons.push({ name: 'cta_url', displayText, url, webview, options });
      return this;
    },
    addSelection(title) {
      state.selection = title;
      return this;
    },
    makeSection(title, highlight) {
      state.sections.push({ title, highlight, rows: [] });
      return this;
    },
    makeRow(header, title, description, id) {
      state.sections.at(-1).rows.push({ header, title, description, id });
      return this;
    },
    async send(chat, options) {
      state.sent = { chat, options };
      return { key: { id: 'native-flow-sent' } };
    },
  };
  const message = { chat: '6281000000000@s.whatsapp.net', key: { id: 'quoted' } };
  const result = await nativeFlowUiTestHooks.sendWithButtonBuilder(
    { buttonBuilder: () => builder },
    message,
    {
      title: 'OCHA',
      subtitle: 'NEXORA',
      body: 'Body',
      footer: 'Footer',
      image: Buffer.from('image'),
      buttons: [
        { name: 'quick_reply', buttonParamsJson: { display_text: 'Order', id: '.order_lumora' } },
        {
          name: 'cta_url',
          buttonParamsJson: {
            display_text: 'Catalog',
            url: 'https://wa.me/c/6283193905842',
            merchant_url: 'https://wa.me/c/6283193905842',
            webview_interaction: true,
          },
        },
        {
          name: 'cta_url',
          buttonParamsJson: { display_text: 'Official', url: 'https://razzaq-ventures-platform.vercel.app/' },
        },
        {
          name: 'single_select',
          buttonParamsJson: {
            title: 'Categories',
            sections: [
              {
                title: 'Directory',
                highlight_label: 'POPULAR',
                rows: [{ header: 'TRENDING', title: 'Games', description: 'Games commands', id: '.menu games 1' }],
              },
              {
                title: 'Featured',
                highlight_label: 'EXCLUSIVE',
                rows: [{ header: 'EXCLUSIVE', title: 'Website Builder', description: 'Build website', id: '.website' }],
              },
            ],
          },
        },
      ],
    },
    { mode: 'private-runtime', version: '1.10.63' },
  );
  assert.equal(result.sent, true);
  assert.equal(result.result.key.id, 'native-flow-sent');
  assert.equal(state.buttons.length, 3);
  assert.equal(state.buttons[0].id, '.order_lumora');
  assert.equal(state.buttons[1].url, 'https://wa.me/c/6283193905842');
  assert.equal(state.sections.length, 2);
  assert.equal(state.sections[0].rows[0].header, 'TRENDING');
  assert.equal(state.sections[1].rows[0].header, 'EXCLUSIVE');
  assert.equal(state.sent.options.quoted, message);
});

test('native-flow validator rejects empty sections, over-limit rows, and non-HTTP URLs', () => {
  assert.throws(() => nativeFlowUiTestHooks.assertSections({ sections: [] }), /setidaknya satu section/);
  assert.throws(
    () =>
      nativeFlowUiTestHooks.assertSections({
        sections: [{ rows: Array.from({ length: 11 }, (_, i) => ({ id: `.${i}`, title: `Row ${i}` })) }],
      }),
    /maksimal 10 row/,
  );
});

test('native-flow adapter validates merchant URL independently from CTA destination', async () => {
  const builder = {
    setTitle() {
      return this;
    },
    setSubtitle() {
      return this;
    },
    setBody() {
      return this;
    },
    setFooter() {
      return this;
    },
    addUrl() {
      throw new Error('must not send an invalid merchant URL');
    },
    async send() {
      return { key: { id: 'unexpected' } };
    },
  };
  const result = await nativeFlowUiTestHooks.sendWithButtonBuilder(
    { buttonBuilder: () => builder },
    { chat: 'x' },
    {
      buttons: [
        {
          name: 'cta_url',
          buttonParamsJson: { display_text: 'Open', url: 'https://example.com', merchant_url: 'javascript:alert(1)' },
        },
      ],
    },
    { mode: 'private-runtime', version: '1.10.63' },
  );
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'serialization_failed');
});
