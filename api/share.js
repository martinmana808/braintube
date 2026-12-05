// Vercel function: /api/share. The logic lives in server/handlers/share.js.
import { handler } from '../server/handlers/share.js';
import { toWebHandler } from '../server/lib/web.js';

const web = toWebHandler(handler);
export const GET = web;
export const POST = web;
export const OPTIONS = web;
