module.exports = {
  apps: [
    {
      name: 'ocha-lidya-bot',
      cwd: __dirname,
      script: './src/index.js',
      interpreter: 'node',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      min_uptime: '10s',
      max_restarts: 20,
      restart_delay: 5000,
      exp_backoff_restart_delay: 1000,
      kill_timeout: 20000,
      listen_timeout: 15000,
      time: true,
      merge_logs: true,
      out_file: './logs/pm2-out.log',
      error_file: './logs/pm2-error.log',
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
