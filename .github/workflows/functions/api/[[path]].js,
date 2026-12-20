export async function onRequest({ request, env }) {
  if (!env.BACKEND) {
    return new Response(JSON.stringify({ error: 'Service binding BACKEND belum dipasang di Pages (Settings → Bindings).' }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
  return env.BACKEND.fetch(request);
}
