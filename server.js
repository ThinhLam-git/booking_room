const path = require('path');
const Fastify = require('fastify');
const fastifyStatic = require('@fastify/static');
const { migrate } = require('./db');

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';

async function main() {
  migrate();

  // Require route module *after* migrate so its prepared statements see the schema.
  const bookingRoutes = require('./routes/bookings');

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL || 'info' },
    bodyLimit: 4096,
  });

  await app.register(fastifyStatic, {
    root: path.join(__dirname, 'public'),
    prefix: '/',
  });

  await app.register(bookingRoutes);

  app.get('/healthz', async () => ({ ok: true }));

  try {
    await app.listen({ port: PORT, host: HOST });
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

main();
