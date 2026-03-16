import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { DatabaseModel } from "@/lib/types/domain";

const isServerless = !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
const DATA_DIR = isServerless ? path.join("/tmp", ".data") : path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "highstakes.json");

const EMPTY_DB: DatabaseModel = {
  executives: [],
  sources: [],
  personas: [],
  images: [],
  sessions: [],
  events: [],
  reports: [],
  transcriptSegments: [],
  analytics: [],
  suggestions: []
};

let queue: Promise<void> = Promise.resolve();

async function ensureDataFile(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  try {
    await readFile(DATA_FILE, "utf8");
  } catch {
    await writeFile(DATA_FILE, JSON.stringify(EMPTY_DB, null, 2), "utf8");
  }
}

export async function readDb(): Promise<DatabaseModel> {
  await ensureDataFile();
  const raw = await readFile(DATA_FILE, "utf8");
  const parsed = JSON.parse(raw) as Partial<DatabaseModel>;

  return {
    ...EMPTY_DB,
    ...parsed,
    transcriptSegments: parsed.transcriptSegments ?? [],
    analytics: parsed.analytics ?? [],
    suggestions: parsed.suggestions ?? []
  };
}

export async function writeDb(db: DatabaseModel): Promise<void> {
  await ensureDataFile();
  await writeFile(DATA_FILE, JSON.stringify(db, null, 2), "utf8");
}

export async function withWriteLock<T>(
  operation: (db: DatabaseModel) => Promise<T> | T
): Promise<T> {
  let operationResult: T | undefined;

  queue = queue.then(async () => {
    const db = await readDb();
    operationResult = await operation(db);
    await writeDb(db);
  });

  await queue;

  if (operationResult === undefined) {
    throw new Error("Write operation produced no result.");
  }

  return operationResult;
}
