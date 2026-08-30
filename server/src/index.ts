import { createServer } from 'node:http';
import { Server } from 'socket.io';

const PORT = Number(process.env.PORT ?? 3000);

const httpServer = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end('家人牌服务端运行中');
});

const io = new Server(httpServer, {
  cors: { origin: '*' },
  // 心跳：默认 pingInterval 25s / pingTimeout 20s，弱网友好
});

io.on('connection', (socket) => {
  console.log(`[连接] ${socket.id}`);
  socket.emit('hello', { message: '欢迎来到家人牌', time: Date.now() });
  socket.on('disconnect', (reason) => {
    console.log(`[断开] ${socket.id} reason=${reason}`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`[家人牌服务端] http://localhost:${PORT}`);
});
