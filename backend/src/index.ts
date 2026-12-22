import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import { flightsRouter } from './routes/flights.js';

const app = express();

app.use(cors());
app.use(express.json());

app.use('/api/v1', flightsRouter);

app.use((_req, res) => {
  res.status(404).json({ error: '找不到指定的 API 路徑' });
});

app.listen(config.port, '127.0.0.1', () => {
  const keyState = config.serpApiKey ? 'configured' : 'missing (defaulting to mock)';
  console.log(`[SingAway API] http://127.0.0.1:${config.port} | SERPAPI_KEY: ${keyState} | TTL: ${config.cacheTtlSeconds}s`);
});
