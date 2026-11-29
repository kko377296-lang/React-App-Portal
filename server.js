require('dotenv').config();
const createApp = require('./app');
const connectDB = require('./config/database');
const { publishDueExamResults } = require('./services/resultReleaseScheduler');

const app = createApp();

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

connectDB().then(() => {
  let isPublishingDueResults = false;
  const releaseDueResults = () => {
    if (isPublishingDueResults) {
      return;
    }

    isPublishingDueResults = true;
    publishDueExamResults().catch((error) => {
      console.error('Failed to publish scheduled exam results:', error);
    }).finally(() => {
      isPublishingDueResults = false;
    });
  };

  releaseDueResults();
  setInterval(releaseDueResults, 5000);

  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
});
