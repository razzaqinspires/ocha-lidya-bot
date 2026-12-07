import { getOchaGitPullStatus, pullOchaRepository } from '../../core/git-pull-update.js';
import { logger } from '../../core/logger.js';

function formatAutoPush(statuses) {
  if (!statuses) return 'Auto-push: status runtime belum tersedia';
  return ['ocha', 'ac']
    .map(name => {
      const item = statuses[name] || {};
      return `${name.toUpperCase()}: ${item.enabled ? 'ON' : 'OFF'} · lock=${item.maintenanceLocked ? 'YES' : 'NO'} · pending=${item.pendingChanges ?? '-'}`;
    })
    .join('\n');
}

function formatFailure(result) {
  const details = {
    github_pat_missing: 'GITHUB_PAT belum tersedia di .env.',
    auto_push_runtime_not_ready:
      'Runtime auto-push belum siap; tidak dilakukan pull agar penguncian publikasi tetap terjamin.',
    ocha_git_root_mismatch: 'Folder aktif bukan root clone Git Ocha yang diharapkan.',
    ocha_branch_mismatch: `Branch lokal harus main. Branch terdeteksi: ${result.branch || '(tidak diketahui)'}.`,
    ocha_origin_mismatch: 'Remote origin tidak cocok dengan repository resmi Ocha yang diizinkan.',
    sync_drain_timeout: 'Operasi auto-push yang sedang berjalan belum selesai dalam batas waktu. Pull dibatalkan.',
    auto_push_drain_failed: 'Auto-push tidak berhasil dikunci dan dikosongkan dari operasi aktif. Pull dibatalkan.',
    source_update_batch_active: `Transactional source watcher masih memproses ${result.pendingSourceFiles ?? 'satu'} batch. Tunggu sampai batch selesai, lalu ulangi.`,
    source_update_maintenance_locked: 'Source watcher sedang berada dalam maintenance lock lain. Pull dibatalkan.',
    source_watcher_not_ready:
      'Source watcher belum siap; Git pull dibatalkan agar file tidak dimuat dari checkout parsial.',
    dirty_worktree: `Working tree memiliki ${result.dirtyPathCount} perubahan lokal. Commit/push atau amankan perubahan terlebih dahulu, lalu ulangi.`,
    git_pull_non_fast_forward_or_local_conflict:
      'Git menolak fast-forward. Riwayat lokal dan remote perlu ditinjau manual; tidak ada rebase/force-push otomatis.',
    github_pat_rejected: 'GitHub menolak GITHUB_PAT atau izin repository tidak mencukupi.',
    github_remote_timeout: 'Koneksi GitHub melewati batas waktu.',
    github_remote_unreachable: 'Repository GitHub tidak dapat dijangkau.',
    git_pull_failed: 'Git pull gagal. Periksa akses GitHub dan log Git lokal.',
    post_pull_head_unavailable:
      'Pull berhasil dijalankan, tetapi HEAD baru tidak dapat diverifikasi. Jangan anggap runtime sudah diperbarui.',
    post_pull_worktree_not_clean: `Pull mengubah repository, tetapi working tree setelah pull tidak bersih (${result.dirtyPathCount ?? 'unknown'} path). Auto-push tidak akan menerbitkan perubahan hasil pull secara otomatis.`,
    git_binary_unavailable: 'Git tidak tersedia pada PATH host.',
    git_pull_process_state_unknown:
      'Sistem operasi belum mengonfirmasi proses Git berhenti. Auto-push sengaja tetap dikunci untuk mencegah akses Git bersamaan; periksa proses Git pada VPS dan restart Ocha secara terkontrol setelah dipastikan aman.',
    git_update_already_running: 'Operasi .gitpull lain masih berjalan.',
    local_head_unavailable: 'HEAD lokal tidak dapat dibaca.',
    git_status_failed: 'Status working tree tidak dapat dibaca.',
  };
  const lines = [
    `GITHUB UPDATE DIBATALKAN: ${result.reason || 'unknown'}`,
    details[result.reason] || 'Operasi berhenti dengan aman. Tidak ada force-push atau rebase otomatis.',
  ];
  if (result.reason === 'github_remote_timeout') {
    if (result.remoteUpdated === true)
      lines.push(
        '',
        `HEAD sempat maju ke ${result.currentCommit || '(commit tidak terbaca)'}. Working tree: ${result.workingTreeClean === true ? 'CLEAN' : result.workingTreeClean === false ? 'DIRTY' : 'TIDAK DIKETAHUI'}. Pull tidak dijadwalkan untuk auto-push; tinjau status sebelum operasi Git berikutnya.`,
      );
    else if (result.remoteUpdated === false)
      lines.push(
        '',
        'HEAD lokal terverifikasi tidak berubah sebelum timeout. Auto-push tidak dipicu dari percobaan pull ini.',
      );
    else
      lines.push(
        '',
        'Status HEAD setelah timeout tidak dapat diverifikasi. Periksa `.gitpull status` dan working tree sebelum operasi Git berikutnya.',
      );
  }
  if (result.maintenanceLockRetained)
    lines.push(
      '',
      'MAINTENANCE LOCK AUTO-PUSH DAN SOURCE WATCHER DIPERTAHANKAN. Jangan jalankan `.autopush push` atau proses Git lain sampai proses Git yang tertinggal dipastikan berhenti. Restart terkontrol diperlukan untuk membersihkan lock in-memory.',
    );
  if (Array.isArray(result.dirtyPaths) && result.dirtyPaths.length) {
    lines.push('', 'Perubahan lokal:', ...result.dirtyPaths.map(file => `• ${file}`));
  }
  return lines.join('\n');
}

export default {
  name: 'gitpull',
  aliases: ['gitupdate'],
  category: 'owner',
  menu: false,
  description: 'Ambil update Ocha dari GitHub dengan mengunci sementara kedua auto-push lane',
  usage: '.gitpull [status]',
  ownerOnly: true,
  privateOnly: true,
  async execute({ m, args = [] }) {
    const action = String(args[0] || 'pull')
      .trim()
      .toLowerCase();
    if (['status', 'cek', 'check'].includes(action)) {
      const status = await getOchaGitPullStatus();
      if (!status.ok)
        return m.reply(
          `GIT UPDATE STATUS: ${status.reason || 'UNAVAILABLE'}\nBranch: ${status.branch || '-'}\nRepository: ${status.repository || '-'}`,
        );
      return m.reply(
        [
          '*GITHUB UPDATE STATUS*',
          `Repository: ${status.repository}`,
          `Branch: ${status.branch}`,
          `Commit: ${status.commit || '-'}`,
          `Working tree: ${status.clean ? 'CLEAN' : `DIRTY (${status.dirtyPathCount} path)`}`,
          '',
          formatAutoPush(status.autoPush),
        ].join('\n'),
      );
    }
    if (!['pull', 'update', 'latest'].includes(action)) {
      return m.reply(
        'Gunakan `.gitpull` untuk mengambil update terbaru atau `.gitpull status` untuk pemeriksaan lokal.',
      );
    }

    logger.info(
      'Owner meminta Git pull Ocha; kedua lane auto-push akan dikunci dan dikosongkan dari operasi aktif sebelum update.',
    );
    await m.reply(
      'Permintaan update diterima. Auto-push Ocha dan AC sedang dikunci sementara; Git pull hanya akan berjalan jika working tree bersih dan repository sesuai.',
    );
    const result = await pullOchaRepository();
    if (!result.ok) {
      logger.warn(
        {
          reason: result.reason || 'unknown',
          maintenanceLockRetained: Boolean(result.maintenanceLockRetained),
          remoteUpdated: result.remoteUpdated ?? null,
        },
        'Owner Git pull gagal atau dibatalkan',
      );
      return m.reply(formatFailure(result));
    }
    logger.info(
      {
        repository: result.repository,
        branch: result.branch,
        previousCommit: result.previousCommit,
        currentCommit: result.currentCommit,
        commitCount: result.commitCount,
        changedFileCount: result.changedFileCount,
        version: result.version,
        upToDate: result.upToDate,
      },
      'Owner Git pull selesai diverifikasi',
    );

    const lines = [
      '*GITHUB UPDATE BERHASIL*',
      `Repository: ${result.repository}`,
      `Branch: ${result.branch}`,
      `Versi source: ${result.version || 'tidak terbaca'}`,
      `Commit: ${result.previousCommit} → ${result.currentCommit}`,
      `Commit baru: ${result.commitCount ?? '-'}`,
      `File berubah: ${result.changedFileCount}`,
      result.upToDate ? 'Status: sudah paling baru; tidak ada perubahan.' : 'Status: fast-forward berhasil.',
      '',
      'Auto-push Ocha dan AC sudah dilepas kembali sesuai konfigurasi sebelumnya. Perubahan hasil pull tidak dijadwalkan untuk dipush ulang.',
    ];
    if (result.changedFiles?.length) lines.push('', 'File contoh:', ...result.changedFiles.map(file => `• ${file}`));
    if (result.moreChangedFiles) lines.push(`… dan ${result.moreChangedFiles} file lainnya.`);
    if (result.dependenciesChanged) {
      lines.push(
        '',
        'PERHATIAN: package manifest berubah. Review dependency diff dan jalankan instalasi dependency terkontrol sebelum restart.',
      );
    }
    if (!result.upToDate) {
      lines.push(
        '',
        'Runtime note: GitHub memperbarui file pada disk. Modul yang sudah dimuat di proses Node tidak otomatis semuanya berubah. Ikuti controlled handoff/restart yang tercatat di log; batch besar tetap memerlukan restart Owner setelah review.',
      );
    }
    return m.reply(lines.join('\n'));
  },
};
