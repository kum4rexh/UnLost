/**
 * Paste the web config from Firebase console > Project settings > Your apps.
 * These three values are public identifiers, not secrets: the server checks every sign-in itself.
 * While they are empty, only the local dev server can be used, with its test accounts.
 */
export const firebaseConfig = {
  apiKey: "AIzaSyBcxMMQbRdbVR17OvEzY7o6hCdf0x0DLMw",
  authDomain: import.meta.env.DEV
    ? "project-d2cf84c5-8ddd-4bcc-a14.firebaseapp.com"
    : "unlost.abv-iiitm.workers.dev",
  projectId: "project-d2cf84c5-8ddd-4bcc-a14",
};

export const firebaseReady = Boolean(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId);
