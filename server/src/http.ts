/**
 * HTTP 入口（非 socket.io 请求）。
 *
 * /healthz 供 nginx / 容器探活：对局空转导致事件循环被打满时该接口会超时，
 * 因此回归测试也直接复用这里的实现（而不是在测试里另写一份路由）。
 */
import { createServer, type Server } from 'node:http';

export function createHttpServer(): Server {
  return createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('ok');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('家人牌服务端运行中');
  });
}
