import { Router } from "express";
export function healthRoutes(ready: () => Promise<void>) {
  const router = Router();
  router.get("/live", (_req, res) => {
    res.sendStatus(200);
  });
  router.get("/ready", async (_req, res) => {
    try {
      await ready();
      res.sendStatus(200);
    } catch {
      res.sendStatus(503);
    }
  });
  return router;
}
