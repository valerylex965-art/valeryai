import { describe, expect, it } from "vitest";

import { composeTrack, encodeWav, fileNameFor } from "@/components/apex/AutoStorageAndMediaFactory";

describe("files the characters save", () => {
  it("names each kind with the ending its app expects", () => {
    expect(fileNameFor("pdf", "Q3 Board Report")).toBe("Q3-Board-Report.pdf");
    expect(fileNameFor("excel", "Fleet: costs / 2026")).toBe("Fleet-costs-2026.xlsx");
    expect(fileNameFor("folder", "")).toBe("apex-folder.zip");
    expect(fileNameFor("music", "Night Drive")).toBe("Night-Drive.wav");
    expect(fileNameFor("picture", "Skyline")).toBe("Skyline.png");
  });

  it("writes a playable WAV: correct header and length for the music it composed", () => {
    const samples = composeTrack("Night Drive", 8000, 2);
    const wav = encodeWav(samples, 8000);
    const header = String.fromCharCode(...wav.slice(0, 4), ...wav.slice(8, 12));
    const view = new DataView(wav.buffer);

    expect(header).toBe("RIFFWAVE");
    expect(samples.length).toBe(16000);
    expect(wav.length).toBe(44 + 16000 * 2);
    expect(view.getUint32(24, true)).toBe(8000);
    expect(samples.some((value) => Math.abs(value) > 0.05)).toBe(true);
    expect(samples.every((value) => Math.abs(value) <= 1)).toBe(true);
  });
});
