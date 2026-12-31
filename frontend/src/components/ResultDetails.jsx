import { FileText, CalendarDays, ImageIcon } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { getImageUrl } from "../services/ocrApi";

const ResultDetails = ({ document }) => {
  if (!document) {
    return (
      <section className="flex min-h-[400px] flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div className="rounded-full bg-indigo-50 p-5 text-indigo-500">
          <FileText size={35} />
        </div>

        <h2 className="mt-4 text-lg font-bold text-gray-800">
          No Document Selected
        </h2>

        <p className="mt-2 max-w-sm text-sm text-gray-500">
          Upload a document or select a document from your history
          to view its extracted information.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Extraction Results
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Document information and extracted fields
          </p>
        </div>

        <StatusBadge status={document.status} />
      </div>

      {/* Document image */}
      <div className="mb-6">
        <div className="mb-3 flex items-center gap-2">
          <ImageIcon size={17} className="text-gray-500" />

          <h3 className="font-semibold text-gray-800">
            Original Document
          </h3>
        </div>

        <div className="flex justify-center rounded-xl border border-gray-200 bg-gray-50 p-4">
          <img
            src={getImageUrl(document._id)}
            alt="Original uploaded document"
            className="max-h-80 max-w-full rounded-lg object-contain"
          />
        </div>
      </div>

      {/* Document information */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl bg-gray-50 p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Document Type
          </p>

          <p className="mt-2 font-semibold text-gray-900">
            {document.documentType || "Not available"}
          </p>
        </div>

        <div className="rounded-xl bg-gray-50 p-4">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-gray-500">
            <CalendarDays size={14} />
            Uploaded On
          </p>

          <p className="mt-2 font-semibold text-gray-900">
            {document.createdAt
              ? new Date(document.createdAt).toLocaleString()
              : "Not available"}
          </p>
        </div>
      </div>

      {/* Processing states */}
      {document.status === "processing" && (
        <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-5">
          <p className="font-semibold text-yellow-800">
            Document is being processed
          </p>

          <p className="mt-1 text-sm text-yellow-700">
            Please wait while OCR extracts the document information.
          </p>
        </div>
      )}

      {document.status === "failed" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <p className="font-semibold text-red-700">
            Document processing failed
          </p>

          <p className="mt-1 text-sm text-red-600">
            We couldn't extract information from this document.
            Please try uploading it again.
          </p>
        </div>
      )}

      {/* Extracted fields */}
      {document.status === "complete" && (
        <div>
          <h3 className="mb-3 font-semibold text-gray-800">
            Extracted Information
          </h3>

          {document.fields?.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-gray-200">
              {document.fields.map((field, index) => (
                <div
                  key={`${field.key}-${index}`}
                  className={`grid grid-cols-1 gap-1 p-4 sm:grid-cols-2 sm:gap-4 ${
                    index !== document.fields.length - 1
                      ? "border-b border-gray-100"
                      : ""
                  }`}
                >
                  <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-gray-500">
                    {field.key}
                  </p>

                  <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-semibold text-gray-900">
                    {field.value || "Not available"}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl bg-gray-50 p-5 text-center text-sm text-gray-500">
              No fields were extracted from this document.
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default ResultDetails;