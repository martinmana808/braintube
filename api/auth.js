// Vercel function: /api/auth/* (sign-in with Google, session, sign-out).
// vercel.json rewrites every /api/auth/... path here; Better Auth routes on
// the original path, which Vercel keeps in request.url.
import { getAuth } from '../server/lib/betterAuth.js';

async function handle(request) {
  let auth;
  try {
    auth = getAuth();
  } catch (error) {
    console.error('[auth] configuration error:', error?.message);
    return Response.json({ ok: false, message: 'Sign-in is not configured on the server' }, { status: 500 });
  }
  return auth.handler(request);
}

export const GET = handle;
export const POST = handle;
