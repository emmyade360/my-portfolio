import { createRemoteJWKSet, jwtVerify } from "jose";

// Verifies Firebase ID tokens with `jose` instead of firebase-admin/auth. Loading
// firebase-admin/auth pulls in jwks-rsa, which require()s the ESM-only jose and
// crashes the function at load time on runtimes without require(esm) support.
// The checks match the ones Firebase documents for verifying ID tokens.

const GOOGLE_KEYS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

const readProjectId = () => {
  const explicit = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  if (explicit) return explicit.trim();
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!raw) return "";
  try {
    const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    return JSON.parse(text).project_id || "";
  } catch {
    return "";
  }
};

// Resolves the Firebase user behind `Authorization: Bearer <idToken>`, or null.
export const verifyCaller = async (request) => {
  const authorization = request.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const projectId = readProjectId();
  if (!token || !projectId) return null;
  try {
    const { payload } = await jwtVerify(token, GOOGLE_KEYS, {
      algorithms: ["RS256"],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      requiredClaims: ["sub", "iat", "exp", "auth_time"],
    });
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) return null;
    if (typeof payload.auth_time !== "number" || payload.auth_time > now + 60) return null;
    return { ...payload, uid: payload.sub };
  } catch {
    return null;
  }
};
