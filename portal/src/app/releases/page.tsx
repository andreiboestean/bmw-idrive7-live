import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const RELEASE_DIR = "/mgu-releases";

function fmtBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export default function ReleasesPage() {
  let files: { name: string; size: number; mtime: string }[] = [];
  let shaMap: Record<string, string> = {};

  try {
    const entries = fs.readdirSync(RELEASE_DIR);
    for (const name of entries) {
      if (name.startsWith(".")) continue;
      const full = path.join(RELEASE_DIR, name);
      const st = fs.lstatSync(full);
      if (!st.isFile() || st.isSymbolicLink()) continue;
      files.push({
        name,
        size: st.size,
        mtime: st.mtime.toISOString().slice(0, 16).replace("T", " "),
      });
    }
    files.sort((a, b) => a.name.localeCompare(b.name));

    const shaPath = path.join(RELEASE_DIR, "SHA256SUMS.txt");
    if (fs.existsSync(shaPath)) {
      const lines = fs.readFileSync(shaPath, "utf8").split(/\r?\n/);
      for (const line of lines) {
        const m = /^([a-f0-9]{64})\s+(.+)$/i.exec(line.trim());
        if (m) shaMap[path.basename(m[2].trim())] = m[1];
      }
    }
  } catch {
    files = [];
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5 py-4">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
        <h1 className="text-xl font-bold text-white">MGU Store Releases (`x5-mgu-apps`)</h1>
        <p className="text-sm text-zinc-400 mt-1">
          Fișierele curente din <code>release-out/</code> — actualizate automat la fiecare build. Apasă pe orice fișier pentru descărcare directă pe telefon.
        </p>
      </div>

      {files.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-200">
          Nu s-au găsit fișiere în <code>/mgu-releases</code>.
        </div>
      ) : (
        <div className="space-y-3">
          {files.map((f) => (
            <a
              key={f.name}
              href={`/api/releases/${encodeURIComponent(f.name)}`}
              download={f.name}
              className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.08] px-4 py-3.5 transition"
            >
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">{f.name}</div>
                <div className="text-xs text-zinc-400 mt-0.5">
                  {fmtBytes(f.size)} · {f.mtime} UTC
                  {shaMap[f.name] ? ` · sha256:${shaMap[f.name].slice(0, 12)}…` : ""}
                </div>
              </div>
              <span className="shrink-0 rounded-xl bg-sky-500/20 border border-sky-400/30 px-3 py-1.5 text-xs font-semibold text-sky-300">
                Download
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
