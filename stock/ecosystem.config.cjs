module.exports = {
  apps: [
    {
      name: "zemen-stock",
      cwd: `${__dirname}/.next/standalone`,
      script: "server.js",
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "768M",
      kill_timeout: 8000,
      env: {
        NODE_ENV: "production",
        HOSTNAME: "127.0.0.1",
        PORT: 3001,
      },
    },
  ],
};
