import { json } from "./_lib/adminAuth.js";
import { isFirebaseConfigured } from "./_lib/firebaseAdmin.js";
import { verifyCaller } from "./_lib/firebaseToken.js";

// ICE servers for voice calls. STUN alone fails on many mobile networks, so when
// Cloudflare TURN keys are set this returns short-lived TURN credentials as well.
// Callers must be signed in to Firebase, which keeps the relay from being free for anyone.

const STUN_ONLY = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
const TTL_SECONDS = 4 * 60 * 60;

const fetchCloudflareTurn = async () => {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN;
  if (!keyId || !apiToken) return null;

  const result = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ttl: TTL_SECONDS }),
  });
  if (!result.ok) throw new Error(`Cloudflare TURN responded ${result.status}`);
  const body = await result.json();
  const servers = Array.isArray(body.iceServers) ? body.iceServers : [body.iceServers];
  return servers.filter(Boolean);
};

export default async function handler(request, response) {
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return json(response, 405, { error: "Method not allowed" });
  }
  if (!isFirebaseConfigured()) return json(response, 503, { error: "Live chat is not configured" });
  if (!(await verifyCaller(request))) return json(response, 401, { error: "Sign in first" });

  try {
    const turn = await fetchCloudflareTurn();
    return json(response, 200, { iceServers: turn?.length ? [...STUN_ONLY, ...turn] : STUN_ONLY });
  } catch (error) {
    console.error("live-ice failed", error);
    return json(response, 200, { iceServers: STUN_ONLY });
  }
}
