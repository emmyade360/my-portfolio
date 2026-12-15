// Creates (or updates) the Firebase account you sign in with on the phone app and
// marks it as the site owner, which is what the Firestore rules check.
//
//   node scripts/live-chat-owner.mjs you@example.com            # asks for a password (hidden)
//   node scripts/live-chat-owner.mjs you@example.com --keep     # existing account: only grant owner
//
// The password is read from a hidden prompt, never from the command line, so it
// stays out of shell history. Needs FIREBASE_SERVICE_ACCOUNT in the environment or .env.
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { getAuth } from "firebase-admin/auth";
import { firebaseApp } from "../api/_lib/firebaseAdmin.js";

if (existsSync(".env")) process.loadEnvFile(".env");

const [email, flag] = process.argv.slice(2);
if (!email || email.startsWith("-")) {
  console.error("Usage: node scripts/live-chat-owner.mjs <email> [--keep]");
  process.exit(1);
}
if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  console.error("FIREBASE_SERVICE_ACCOUNT is missing. Add the service-account JSON to .env first (see mobile/README.md).");
  process.exit(1);
}

const askHidden = (question) => new Promise((resolve) => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let muted = false;
  rl._writeToOutput = (text) => { if (!muted) rl.output.write(text); };
  rl.question(question, (answer) => {
    rl.close();
    process.stdout.write("\n");
    resolve(answer);
  });
  muted = true;
});

const readPassword = async () => {
  const first = await askHidden("New password: ");
  if (first.length < 8) {
    console.error("Use at least 8 characters.");
    process.exit(1);
  }
  if ((await askHidden("Repeat it: ")) !== first) {
    console.error("The two passwords don't match. Nothing was changed.");
    process.exit(1);
  }
  return first;
};

const auth = getAuth(firebaseApp());
let user = null;
try {
  user = await auth.getUserByEmail(email);
} catch (error) {
  if (error.code !== "auth/user-not-found") throw error;
}

if (!user && flag === "--keep") {
  console.error(`No account for ${email} yet. Run without --keep to create it.`);
  process.exit(1);
}

if (flag !== "--keep") {
  const password = await readPassword();
  if (user) {
    await auth.updateUser(user.uid, { password });
    console.log(`Updated the password for ${email}. Signed-in devices will need to sign in again.`);
  } else {
    user = await auth.createUser({ email, password, emailVerified: true });
    console.log(`Created ${email}.`);
  }
}

await auth.setCustomUserClaims(user.uid, { ...(user.customClaims || {}), owner: true });
console.log(`${email} is the live-chat owner. Sign in with it on the phone app.`);
