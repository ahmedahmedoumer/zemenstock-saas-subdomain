/**
 * PM2 process for the Ade Wire shop.
 * Prefer /var/www/adewire-new/deploy/ecosystem.config.cjs on the VPS.
 */
module.exports = {
  apps: [
    {
      name: "adewire-shop",
      script: "node_modules/.bin/next",
      args: "start -H 127.0.0.1 -p 3000",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      kill_timeout: 8000,
      env: {
        NODE_ENV: "production",
        PORT: 3000,
      },
    },
  ],
};
