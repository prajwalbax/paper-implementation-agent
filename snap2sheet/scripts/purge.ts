import nextEnv from "@next/env";

const { loadEnvConfig } = nextEnv;

loadEnvConfig(process.cwd());

const { purgeExpiredImages } = await import("../lib/receipts");
const n = await purgeExpiredImages();
console.log(`Purged ${n} expired image(s).`);
process.exit(0);
