/**
 * 家人牌权威服务端入口。
 *
 * 组装：express(http) + socket.io 网关 + 房间管理。
 * 生产部署：nginx 反代 wss → 本服务（pm2 守护，PORT 环境变量）。
 */
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { attachGateway } from './gateway.js';

const PORT = Number(process.env.PORT ?? 3000);

const httpServer = createServer((req, res) => {
  // 健康检查（nginx 探活）
  if (req.url === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('家人牌服务端运行中');
});

const io = new Server(httpServer, {
  cors: { origin: '*' }, // v1 全开放；生产由 nginx 同源反代
  // 心跳：默认 pingInterval 25s / pingTimeout 20s，弱网友好
});

attachGateway(io);

httpServer.listen(PORT, () => {
  console.log(`[家人牌服务端] http://localhost:${PORT}（ws 端点同端口）`);
});
