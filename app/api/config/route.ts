import { getAppConfig } from "../../../lib/config";
import { json } from "../../../lib/server";

/** Public read-only live configuration consumed by the frontend and 3D map. */
export async function GET() {
  const config = await getAppConfig();
  return json(config);
}
