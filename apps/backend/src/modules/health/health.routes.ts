import { Router } from "express";
import mongoose from "mongoose";
import { sendData } from "../../http/response.js";

async function mongoReady() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }
  try {
    await mongoose.connection.db.admin().command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export function createHealthRouter() {
  const router = Router();

  router.get("/health", (_req, res) => {
    sendData(res, { status: "ok" });
  });

  router.get("/health/live", (_req, res) => {
    sendData(res, { status: "ok" });
  });

  router.get("/health/ready", async (_req, res) => {
    const ready = await mongoReady();
    sendData(res, { status: ready ? "ready" : "not_ready" }, {}, ready ? 200 : 503);
  });

  router.get("/health/metrics", async (_req, res) => {
    const ready = await mongoReady();
    const memory = process.memoryUsage();
    sendData(res, {
      uptimeSeconds: Math.round(process.uptime()),
      mongoReady: ready,
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
    });
  });

  return router;
}
