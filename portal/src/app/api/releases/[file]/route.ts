import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const RELEASE_DIR = "/mgu-releases";
const SAFE_FILE_RE = /^[a-zA-Z0-9._@-]+$/;

export async function GET(
  _req: Request,
  context: { params: { file: string } }
) {
  const file = String(context?.params?.file || "");
  if (!SAFE_FILE_RE.test(file) || file.includes("..")) {
    return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
  }

  const resolved = path.resolve(RELEASE_DIR, file);
  if (!resolved.startsWith(RELEASE_DIR + path.sep)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stat = fs.lstatSync(resolved);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const buf = fs.readFileSync(resolved);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${file}"`,
        "Content-Length": String(buf.length),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
}
