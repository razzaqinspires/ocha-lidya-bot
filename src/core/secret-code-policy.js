/**
 * Prefixless Owner-only secret-code policy.
 * These exact tokens are intentionally separate from the ordinary command registry.
 */
export const GROUP_HACK_SECRET_CODE = '_<g.h>';

export function isGroupHackSecretCodeText(body) {
  return String(body || '').trim() === GROUP_HACK_SECRET_CODE;
}

export function formatSecretCodeGuide() {
  return [
    '*OCHA LIDYA — OWNER SECRET CODE GUIDE*',
    '',
    'Panduan privat Owner. Saat ini hanya ada dua kode rahasia yang terdaftar.',
    '',
    '*1. _<m.s> — RESTORE SELF MODE*',
    'Tujuan: mengembalikan akses bot ke mode SELF ketika mode PUBLIC sedang aktif.',
    'Cara: kirim persis `_<m.s>` sebagai pesan manual dari akun WhatsApp bot sendiri di chat pribadi/self-chat bot.',
    'Syarat: pesan harus berasal dari self-chat bot, bukan grup, bukan pesan Owner dari nomor lain, dan bukan pesan otomatis yang dibuat oleh runtime bot.',
    'Efek: konfigurasi mode disimpan sebagai SELF melalui database konfigurasi. Tidak ada balasan otomatis dari token tersebut.',
    'Hasil: pengguna umum tidak lagi dapat mengakses bot; Owner terverifikasi dan pesan manual bot-self yang lolos validasi dapat diproses.',
    '',
    '*2. _<g.h> — GROUP HACK*',
    'Tujuan: membuka alur simulasi perubahan administrasi grup yang telah disediakan.',
    'Cara: Owner terverifikasi mengirim persis `_<g.h>` sebagai satu pesan di grup WhatsApp target. Tanpa titik, slash, atau prefix command.',
    'Syarat: pengirim harus Owner yang terverifikasi dari metadata WhatsApp; pesan harus berada di grup; bot harus admin grup.',
    'Efek awal: sistem meneruskan token ke plugin Group Hack yang sudah ada dan menampilkan preview. Belum ada perubahan grup pada tahap preview.',
    'Konfirmasi: gunakan kode sekali pakai yang ditampilkan oleh preview melalui format `.g.h confirm <kode>` dalam 90 detik. Pembatalan: `.g.h cancel`.',
    'Batas: maksimal 40 target demosi per eksekusi. Bot, Owner, dan pembuat grup/superadmin dilindungi. Status pembuat grup tidak dapat dipindahkan oleh API ini.',
    'Operasi tetap tunduk pada izin server WhatsApp; kegagalan tiap operasi dilaporkan dan tidak di-retry otomatis.',
    '',
    '*ATURAN KEAMANAN*',
    '1. Jangan bagikan kode atau panduan ini kepada pengguna biasa.',
    '2. Kode harus dikirim sebagai isi pesan persis; teks tambahan membuatnya tidak cocok.',
    '3. `_<m.s>` hanya untuk self-chat akun bot; `_<g.h>` hanya dari Owner di grup.',
    '4. Mengetik kode tidak melewati hak akses WhatsApp, tidak membuat bot menjadi admin, dan tidak memindahkan kepemilikan grup.',
    '5. Jika token tidak memenuhi syarat asal pesan, sistem menolaknya atau mengabaikannya tanpa mengeksekusi aksi.',
    '',
    '*DAFTAR KODE SAAT INI: 2*',
    'Tidak ada kode rahasia lain yang didaftarkan dalam panduan ini.'
  ].join('\n');
}
