import { createApp } from './app.js';
const { server } = createApp({
  publicDir: process.env.PUBLIC_DIR || 'public',
  dataDir: process.env.DATA_DIR || 'data-store',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  proxyHops: Number(process.env.PROXY_HOPS || 0),
  adminUsername: process.env.ADMIN_USERNAME,
  adminPassword: process.env.ADMIN_PASSWORD,
});
const port = Number(process.env.PORT || 8080);
server.listen(port, '0.0.0.0', () => console.log(`exam-app listening on ${port}`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => server.close(() => process.exit(0)));
