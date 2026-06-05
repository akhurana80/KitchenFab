module.exports = {
  apps: [
    {
      name: 'amberkitchen-backend',
      script: 'dist/server.js',
      cwd: __dirname,
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      restart_delay: 3000,
      out_file: '/tmp/amberkitchen-backend.log',
      error_file: '/tmp/amberkitchen-backend-error.log',
      merge_logs: true,
      // NODE_ENV intentionally not set — inherits from shell (.env uses development)
      // Set NODE_ENV=production only when Azure SMS credentials are configured
    },
    {
      name: 'amberkitchen-watchdog',
      script: 'watchdog.js',
      cwd: __dirname,
      exec_mode: 'fork',
      instances: 1,
      autorestart: true,
      watch: false,
      restart_delay: 5000,
      out_file: '/tmp/amberkitchen-watchdog.log',
      error_file: '/tmp/amberkitchen-watchdog-error.log',
      merge_logs: true,
    },
  ],
};
