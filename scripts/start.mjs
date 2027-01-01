import { parseArgs } from "node:util";
import { startLocal } from "../server/index.ts";

const { values } = parseArgs({
  options: {
    lan: { type: "boolean" },
    host: { type: "string" },
    advertise: { type: "string" },
    port: { type: "string" },
  },
});

if (values.lan) {
  const { startLan } = await import("./start-lan.mjs");
  await startLan(values);
} else {
  if (Object.keys(values).length)
    throw Error("Network options require npm start -- --lan");
  await startLocal();
}
