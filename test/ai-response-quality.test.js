import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isGreetingOnlyInput,
  isAcknowledgementOnlyInput,
  isSubstantiveUserTurn,
  isGenericNonAnswerResponse,
  buildNonAnswerFallback,
} from '../src/ai/response-quality.js';

test('pure greetings remain eligible for the deterministic greeting path', () => {
  assert.equal(isGreetingOnlyInput('halo'), true);
  assert.equal(isGreetingOnlyInput('Assalamualaikum'), true);
  assert.equal(isGreetingOnlyInput('Bagaimana keadaan Gaza hari ini'), false);
});

test('substantive factual questions are distinguished from short acknowledgements', () => {
  assert.equal(isSubstantiveUserTurn('Bagaimana keadaan Gaza hari ini'), true);
  assert.equal(isSubstantiveUserTurn('Kenapa server tidak merespons?'), true);
  assert.equal(isSubstantiveUserTurn('halo'), false);
  assert.equal(isSubstantiveUserTurn('sip'), false);
});

test('generic invitation answers are identified as non-answers', () => {
  assert.equal(isGenericNonAnswerResponse('Apa yang ingin kamu lakukan hari ini?'), true);
  assert.equal(isGenericNonAnswerResponse('Halo. Apa yang ingin kamu lakukan hari ini?'), true);
  assert.equal(isGenericNonAnswerResponse('Mau mulai dari mana?'), true);
  assert.equal(isGenericNonAnswerResponse('Ada yang bisa saya bantu?'), true);
});

test('a substantive response is not blocked by the generic non-answer guard', () => {
  assert.equal(
    isGenericNonAnswerResponse(
      'Keadaan Gaza perlu dilihat dari laporan kemanusiaan, kondisi akses bantuan, dan perkembangan diplomatik. Saya belum memiliki data real-time untuk memastikan situasi hari ini.',
    ),
    false,
  );
  assert.equal(
    isGenericNonAnswerResponse('Berikut tiga penyebab umum koneksi WhatsApp terputus dan cara memeriksanya.'),
    false,
  );
});

test('time-sensitive Gaza fallback refuses to invent current events and keeps the topic', () => {
  const fallback = buildNonAnswerFallback('Bagaimana keadaan Gaza hari ini');
  assert.match(fallback, /Gaza/i);
  assert.match(fallback, /real-time/i);
  assert.match(fallback, /tidak akan mengarang/i);
  assert.doesNotMatch(fallback, /apa yang ingin kamu lakukan/i);
});

test('generic fallback preserves the user request and does not send a greeting', () => {
  const fallback = buildNonAnswerFallback('Jelaskan perbedaan ESM dan CommonJS');
  assert.match(fallback, /ESM dan CommonJS/);
  assert.doesNotMatch(fallback, /Halo|Hai/i);
});

test('standalone acknowledgements and delivery confirmations do not need an AI reply', () => {
  for (const value of ['Terima kasih', 'Oke', 'Baik, noted', 'Sudah saya kirim', 'Selesai.', 'Siap']) {
    assert.equal(isAcknowledgementOnlyInput(value), true, value);
  }
  assert.equal(isAcknowledgementOnlyInput('Terima kasih, sekarang periksa file yang saya kirim.'), false);
  assert.equal(isAcknowledgementOnlyInput('Saya sudah kirim, tolong cek sekarang.'), false);
  assert.equal(isAcknowledgementOnlyInput('Lanjutkan'), false, 'explicit continuation remains an AI request');
});

test('generic empty-intent and receipt-style model replies are detected', () => {
  assert.equal(isGenericNonAnswerResponse('Tidak ada permintaan yang terdeteksi.'), true);
  assert.equal(isGenericNonAnswerResponse('Silakan beri pertanyaan atau permintaan Anda.'), true);
  assert.equal(isGenericNonAnswerResponse('Siap membantu. Silakan beri pertanyaan atau permintaan Anda.'), true);
  assert.equal(
    isGenericNonAnswerResponse(
      'Terima kasih, saya mencatat pesan Anda. Jika ada hal yang ingin Anda tanyakan atau butuh bantuan, silakan beri tahu.',
    ),
    true,
  );
});
