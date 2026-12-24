import { afterEach, describe, expect, it, vi } from "vitest";

// Mock the disk and S3 so saving uploads writes nothing.
const writeFile = vi.fn();
const mkdir = vi.fn();
vi.mock("node:fs/promises", () => ({ writeFile: (...a: unknown[]) => writeFile(...a), mkdir: (...a: unknown[]) => mkdir(...a) }));
const send = vi.fn();
vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: class {
    send = send;
  },
  PutObjectCommand: class {
    constructor(public input: Record<string, unknown>) {}
  },
}));

const png = () => new File(["\x89PNG"], "room.png", { type: "image/png" });

describe("saveImages", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("saves to ./uploads with a random name when no cloud storage is set", async () => {
    const { saveImages } = await import("@/lib/uploads");
    const [url] = await saveImages([png()]);
    expect(url).toMatch(/^\/uploads\/[0-9a-f-]{36}\.png$/);
    expect(writeFile).toHaveBeenCalledOnce();
    expect(String(writeFile.mock.calls[0][0])).toMatch(/uploads\/[0-9a-f-]{36}\.png$/);
  });

  it("uploads to S3-compatible storage when S3_BUCKET and S3_PUBLIC_URL are set", async () => {
    vi.stubEnv("S3_BUCKET", "my-bucket");
    vi.stubEnv("S3_PUBLIC_URL", "https://cdn.example.com/");
    const { saveImages } = await import("@/lib/uploads");
    const [url] = await saveImages([png()]);
    expect(url).toMatch(/^https:\/\/cdn\.example\.com\/uploads\/[0-9a-f-]{36}\.png$/);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0][0].input).toMatchObject({ Bucket: "my-bucket", ContentType: "image/png" });
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("does nothing for an empty list", async () => {
    const { saveImages } = await import("@/lib/uploads");
    expect(await saveImages([])).toEqual([]);
    expect(writeFile).not.toHaveBeenCalled();
  });
});
