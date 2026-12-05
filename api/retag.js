// Vercel function: /api/retag. The logic lives in server/handlers/retag.js.
import { handler } from '../server/handlers/retag.js';
import { toWebHandler } from '../server/lib/web.js';

const web = toWebHandler(handler);
export const GET = web;
export const POST = web;
export const OPTIONS = web;
