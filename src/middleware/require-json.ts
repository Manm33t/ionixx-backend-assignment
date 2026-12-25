import type { RequestHandler } from "express";
export const requireJson: RequestHandler = (req, res, next) => {
  if (req.is("application/json") === false) {
    res.status(415).json({
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Send application/json",
    });
    return;
  }
  next();
};
