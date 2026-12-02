/**
 * Malware scanning port for uploads.
 *
 *   clamav        streams the bytes to a clamd daemon (INSTREAM over TCP) and reads its verdict.
 *   development   detects only the industry-standard EICAR test file. It exists so the quarantine
 *                 pipeline can be exercised without a daemon. IT IS NOT AN ANTIVIRUS ENGINE and
 *                 configuration refuses it in production unless a staging override is set.
 *
 * A scanner that cannot give a verdict throws. Callers treat that as "not clean":
 * the file stays in quarantine and is retried later. Nothing is ever released on an error.
 */
import { connect } from "node:net";
import { loadConfig } from "./config";

export type ScanVerdict = { verdict: "clean" } | { verdict: "infected"; signature: string };

export interface ScannerPort {
  readonly name: string;
  /** True for an engine with real signatures; false for the development stand-in. */
  readonly realEngine: boolean;
  scan(bytes: Buffer): Promise<ScanVerdict>;
}

const EICAR = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*", "latin1");

export function developmentScanner(): ScannerPort {
  return {
    name: "development (EICAR only, not an antivirus)",
    realEngine: false,
    async scan(bytes) {
      return bytes.includes(EICAR) ? { verdict: "infected", signature: "Eicar-Test-Signature" } : { verdict: "clean" };
    },
  };
}

const CHUNK = 64 * 1024;

/**
 * clamd INSTREAM: "zINSTREAM\0", then length-prefixed chunks (4-byte big-endian), then a zero-length
 * chunk. The reply is "stream: OK", "stream: <signature> FOUND" or "<reason> ERROR".
 */
export function clamavScanner(options: { host: string; port: number; timeoutMs: number }): ScannerPort {
  return {
    name: `clamav (${options.host}:${options.port})`,
    realEngine: true,
    scan(bytes) {
      return new Promise<ScanVerdict>((resolve, reject) => {
        const socket = connect({ host: options.host, port: options.port });
        const chunks: Buffer[] = [];
        let settled = false;
        const finish = (error: Error | null, verdict?: ScanVerdict) => {
          if (settled) return;
          settled = true;
          socket.destroy();
          if (error) reject(error);
          else resolve(verdict!);
        };
        socket.setTimeout(options.timeoutMs, () => finish(new Error("The malware scanner did not answer in time")));
        socket.on("error", (error) => finish(new Error(`The malware scanner is unreachable: ${error.message}`)));
        socket.on("connect", () => {
          socket.write("zINSTREAM\0");
          for (let offset = 0; offset < bytes.length; offset += CHUNK) {
            const part = bytes.subarray(offset, offset + CHUNK);
            const size = Buffer.alloc(4);
            size.writeUInt32BE(part.length);
            socket.write(size);
            socket.write(part);
          }
          socket.write(Buffer.alloc(4));
        });
        socket.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          if (Buffer.concat(chunks).length > 4096) finish(new Error("The malware scanner sent an unexpected reply"));
        });
        socket.on("end", () => {
          const reply = Buffer.concat(chunks).toString("utf8").replace(/\0/g, "").trim();
          const found = /^stream: (.+) FOUND$/.exec(reply);
          if (reply === "stream: OK") finish(null, { verdict: "clean" });
          else if (found) finish(null, { verdict: "infected", signature: found[1]!.slice(0, 200) });
          // Includes "INSTREAM size limit exceeded. ERROR" and an empty reply: no verdict, so not clean.
          else finish(new Error(`The malware scanner could not scan the file${reply ? `: ${reply.slice(0, 200)}` : ""}`));
        });
      });
    },
  };
}

let override: ScannerPort | null = null;
let cached: ScannerPort | null = null;

export function getScanner(): ScannerPort {
  if (override) return override;
  if (!cached) {
    const config = loadConfig();
    cached = config.scanner.adapter === "clamav" ? clamavScanner(config.scanner) : developmentScanner();
  }
  return cached;
}

/** Tests only. */
export function setScannerForTests(scanner: ScannerPort | null): void {
  override = scanner;
  cached = null;
}
