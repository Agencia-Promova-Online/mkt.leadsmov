import type { Express, Request, Response } from "express";
import { getMetaWebhookVerifyToken, markWebhookReceived } from "./metaAds";

export function registerMetaWebhook(app: Express) {
  app.get("/api/webhooks/meta", (req: Request, res: Response) => {
    const mode = String(req.query["hub.mode"] ?? "");
    const token = String(req.query["hub.verify_token"] ?? "");
    const challenge = String(req.query["hub.challenge"] ?? "");
    const expected = getMetaWebhookVerifyToken();
    if (mode === "subscribe" && expected && token === expected) {
      res.status(200).send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  app.post("/api/webhooks/meta", (req: Request, res: Response) => {
    const body = req.body as { object?: string; entry?: unknown[] };
    if (body?.object !== "ad_account") {
      res.sendStatus(404);
      return;
    }
    markWebhookReceived();
    res.status(200).json({ received: true });
  });
}
