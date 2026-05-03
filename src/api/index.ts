#!/usr/bin/env node

import { createApp } from './server.js';

const DEFAULT_PORT = 3001;
const DEFAULT_HOST = '0.0.0.0';

function parseArgs(): { port: number; host: string } {
  const args = process.argv.slice(2);
  let port = DEFAULT_PORT;
  let host = DEFAULT_HOST;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && i + 1 < args.length) {
      port = parseInt(args[i + 1], 10);
      if (isNaN(port) || port < 1 || port > 65535) {
        console.error('无效的端口号，使用默认端口', DEFAULT_PORT);
        port = DEFAULT_PORT;
      }
      i++;
    } else if (args[i] === '--host' && i + 1 < args.length) {
      host = args[i + 1];
      i++;
    } else if (args[i] === '--help') {
      console.log('阶梯弈 API 服务器');
      console.log('');
      console.log('用法:');
      console.log('  node src/api/index.ts [选项]');
      console.log('');
      console.log('选项:');
      console.log('  --port <number>    端口号（默认: 3001）');
      console.log('  --host <string>    主机地址（默认: 0.0.0.0）');
      console.log('  --help             显示帮助信息');
      process.exit(0);
    }
  }

  return { port, host };
}

const { port, host } = parseArgs();
const app = createApp();

app.listen(port, host, () => {
  console.log(`🏥 阶梯弈 API 服务器启动成功`);
  console.log(`📡 地址: http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  console.log(`🔍 健康检查: http://localhost:${port}/api/health`);
  console.log(`📋 API 端点: /api/games, /api/cases, /api/players, /api/reports`);
});
