import { GET as getAvailabilityCoverage } from "../coverage/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return getAvailabilityCoverage(request);
}
