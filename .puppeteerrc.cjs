// Where Puppeteer keeps its copy of Chrome (used to make the PDFs).
// On Render, the default place (~/.cache/puppeteer) is outside the project and is not kept from the build to the
// running service, so PDF downloads fail with "Could not find Chrome". Inside the project folder it is kept.
// Everywhere else the default place is used. PUPPETEER_CACHE_DIR, when set, still wins.
const { join } = require('path');
module.exports = process.env.RENDER ? { cacheDirectory: join(__dirname, '.cache', 'puppeteer') } : {};
