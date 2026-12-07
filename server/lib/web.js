// Runs our Lambda-style handlers ({ httpMethod, headers, body } in,
// { statusCode, headers, body } out) as Web-standard Vercel functions
// (Request in, Response out). The handlers keep the event shape so the tests
// and the handler code didn't have to change when BrainTube moved from
// Netlify to Vercel.

export function toWebHandler(handler) {
  return async (request) => {
    const method = request.method.toUpperCase();
    const body = method === 'GET' || method === 'HEAD' ? '' : await request.text();
    const result = await handler({
      httpMethod: method,
      headers: Object.fromEntries(request.headers), // Headers keys are already lower-case
      queryStringParameters: Object.fromEntries(new URL(request.url).searchParams),
      body,
      isBase64Encoded: false,
    });
    // An empty body must be null: Response refuses any body with 204 (CORS preflight).
    return new Response(result.body || null, { status: result.statusCode, headers: result.headers });
  };
}

