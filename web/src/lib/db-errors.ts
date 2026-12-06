export function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    code?: string;
    errno?: number;
    cause?: { code?: string; errno?: number };
  };
  return (
    err.code === "ER_DUP_ENTRY" ||
    err.errno === 1062 ||
    err.cause?.code === "ER_DUP_ENTRY" ||
    err.cause?.errno === 1062
  );
}
