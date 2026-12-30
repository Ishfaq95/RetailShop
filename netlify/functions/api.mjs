import { handleRequest } from "../../dist/functions/serverless.cjs";

export default handleRequest;

export const config = {
  path: ["/api/*", "/health", "/health/*", "/pay/*"],
  // Lets the static Swagger UI assets in dist/netlify/api/docs win.
  preferStatic: true,
  rateLimit: {
    windowLimit: 300,
    windowSize: 60,
    aggregateBy: ["ip", "domain"],
  },
};
