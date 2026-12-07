// Vercel function: /api/data. The logic lives in server/handlers/data.js.
import { handler } from '../server/handlers/data.js';
import { toWebHandler } from '../server/lib/web.js';

const web = toWebHandler(handler);
export const GET = web;
export const POST = web;
