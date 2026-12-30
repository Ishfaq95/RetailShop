import { handleRequest } from "../../dist/functions/serverless.cjs";

export default handleRequest;

export const config = {
  path: ["/api/*", "/health", "/health/*", "/pay/*"],
  // These Swagger UI assets are served as static files from dist/netlify/api/docs.
  excludedPath: [
    "/api/docs/swagger-ui.css",
    "/api/docs/swagger-ui-bundle.js",
    "/api/docs/swagger-ui-standalone-preset.js",
    "/api/docs/favicon-16x16.png",
    "/api/docs/favicon-32x32.png",
  ],
  rateLimit: {
    windowLimit: 300,
    windowSize: 60,
    aggregateBy: ["ip", "domain"],
  },
};
