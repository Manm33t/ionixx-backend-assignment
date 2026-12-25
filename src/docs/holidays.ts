import { z } from "zod";
import { holidayBody, holidayUpdate } from "../validation/holiday.schema.js";
import { storageNote } from "../controllers/holiday.controller.js";
import {
  requestBody,
  response,
  bearer,
  secured,
  noContent,
  errors,
} from "./contracts.js";
const sample = { date: "2027-01-01", name: "New Year" };
const read = errors(400, 401, 403);
const write = {
  ...errors(400, 401, 403, 413, 415, 503),
  409: response(
    "Date already exists",
    z.object({ code: z.string(), message: z.string() }),
    {
      code: "HOLIDAY_EXISTS",
      message: "A holiday already exists on this date",
    },
  ),
};
export const holidaySpec = {
  openapi: "3.1.0",
  info: {
    title: "Holiday calendar",
    version: "1.0.0",
    description: storageNote,
  },
  components: { securitySchemes: { accessToken: bearer } },
  security: secured,
  paths: {
    "/api/v1/holidays": {
      get: {
        summary: "List closures in date order",
        responses: {
          200: response(
            "Calendar",
            z.object({ holidays: z.array(holidayBody), note: z.string() }),
            { holidays: [sample], note: storageNote },
          ),
          ...read,
        },
      },
      post: {
        summary: "Create a UTC closure (admin)",
        requestBody: requestBody(holidayBody, sample),
        responses: { 201: response("Created", holidayBody, sample), ...write },
      },
    },
    "/api/v1/holidays/{date}": {
      parameters: [
        {
          name: "date",
          in: "path",
          required: true,
          schema: { type: "string", format: "date" },
          example: sample.date,
        },
      ],
      get: {
        summary: "Get a holiday",
        responses: {
          200: response("Holiday", holidayBody, sample),
          ...errors(404),
          ...read,
        },
      },
      patch: {
        summary: "Change the date or name (admin)",
        requestBody: requestBody(holidayUpdate, { name: "Observed closure" }),
        responses: {
          200: response("Updated", holidayBody),
          ...errors(404),
          ...write,
        },
      },
      delete: {
        summary: "Remove a closure (admin)",
        responses: { 204: noContent, ...errors(400, 401, 403, 404, 503) },
      },
    },
  },
};
