export default {
  name: 'broadcast',
  aliases: ['bc'],
  category: 'general',
  usage: 'nonaktif sementara',
  description: 'Dinonaktifkan sampai registri opt-in penerima tersedia dan terverifikasi.',
  privateOnly: true,
  premiumOnly: true,
  async execute({ m }) {
    return m.reply(
      'Fitur broadcast dinonaktifkan sementara. Runtime belum memiliki registri persetujuan penerima (opt-in) per grup, sehingga Ocha tidak akan mengirim pesan massal tanpa verifikasi persetujuan penerima.',
    );
  },
};
