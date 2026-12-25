import { http } from "./environment.js";
import winston from "winston";
export const logger = winston.createLogger({
  level: http.LOG_LEVEL,
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json(),
  ),
  transports: [new winston.transports.Console()],
});
export type Logger = {
  warn: (message: string, meta: object) => unknown;
  info: (message: string, meta: object) => unknown;
  error: (message: string, meta: object) => unknown;
};
