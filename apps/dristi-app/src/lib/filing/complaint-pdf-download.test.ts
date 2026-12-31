import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { complaintPdfFileName, downloadComplaintPdf } from "./complaint-pdf-download";

describe("complaintPdfFileName", () => {
  it("names the file after the case, as the backend does", () => {
    assert.equal(complaintPdfFileName("d4ee-1"), "complaint-d4ee-1.pdf");
  });
});

describe("downloadComplaintPdf", () => {
  it("saves the backend's PDF for the case under its name", async () => {
    const pdf = new Blob(["%PDF-1.7"], { type: "application/pdf" });
    const asked: string[] = [];
    const saved: { blob: Blob; fileName: string }[] = [];
    await downloadComplaintPdf("case-9", {
      repo: {
        getComplaintPdf: async (caseId) => {
          asked.push(caseId);
          return pdf;
        },
      },
      save: (blob, fileName) => saved.push({ blob, fileName }),
    });
    assert.deepEqual(asked, ["case-9"]);
    assert.deepEqual(saved, [{ blob: pdf, fileName: "complaint-case-9.pdf" }]);
  });

  it("saves nothing when the PDF can't be fetched", async () => {
    const saved: string[] = [];
    await assert.rejects(
      downloadComplaintPdf("case-9", {
        repo: {
          getComplaintPdf: async () => {
            throw new Error("offline");
          },
        },
        save: (_blob, fileName) => saved.push(fileName),
      }),
      /offline/,
    );
    assert.deepEqual(saved, []);
  });
});
