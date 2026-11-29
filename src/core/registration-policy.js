export const REGISTRATION_ALLOWED_COMMANDS = Object.freeze(
  new Set(['menu', 'register', 'reg', 'daftar', 'registrasi']),
);

export function isRegistrationCommandAllowed(parsedCommand) {
  const command = String(parsedCommand?.command || '')
    .trim()
    .toLowerCase();
  return REGISTRATION_ALLOWED_COMMANDS.has(command);
}

export function registrationRequiredMessage() {
  return 'Akun WhatsApp Anda belum terdaftar di Ocha Lidya. Ketik .menu, lalu tekan tombol *Daftar Akun* atau ketik .register untuk membuka akses command.';
}
