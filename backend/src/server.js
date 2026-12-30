import 'dotenv/config';
import { createExpressApp } from './app.js';
import { connectDB } from './config/db.js';
import {
  startAlertMonitorScheduler,
  stopAlertMonitorScheduler,
} from './services/alertMonitorService.js';

const PORT = Number(process.env.PORT || 5000);
const app = createExpressApp();

connectDB()
  .then(() => {
    startAlertMonitorScheduler();
    const srv = app.listen(PORT, () => {
      console.log(`[Express] InsightAI API listening on http://localhost:${PORT}`);
    });

    const shutdown = () => {
      stopAlertMonitorScheduler();
      srv.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('[Startup Failed] Could not connect to MongoDB:', err.message);
    process.exit(1);
  });
