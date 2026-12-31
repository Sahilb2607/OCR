import { FileText, ChevronLeft, ChevronRight, X } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { getImageUrl } from "../services/ocrApi";

const HistoryList = ({
  history,
  selectedId,
  onSelect,
  onClose,
  pagination,
  onPageChange,
  loading,
}) => {
  return (
    <section className="min-h-full p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h2
            id="document-history-title"
            className="text-lg font-bold text-gray-900"
          >
            Document History
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Previously uploaded documents
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close document history"
          className="rounded-lg p-2 text-gray-500 transition hover:bg-gray-100 hover:text-gray-800"
        >
          <X size={20} />
        </button>
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-gray-500">
          Loading history...
        </div>
      ) : history.length === 0 ? (
        <div className="flex flex-col items-center py-10 text-center">
          <FileText size={35} className="text-gray-300" />

          <p className="mt-3 font-medium text-gray-600">
            No documents found
          </p>

          <p className="mt-1 text-sm text-gray-400">
            Upload a document to get started.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => (
            <button
              key={item._id}
              onClick={() => onSelect(item._id)}
              className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                selectedId === item._id
                  ? "border-indigo-400 bg-indigo-50"
                  : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
              }`}
            >
              <img
                src={getImageUrl(item._id)}
                alt="Document thumbnail"
                className="h-14 w-12 shrink-0 rounded-lg border border-gray-200 bg-gray-100 object-cover"
              />

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-800">
                  {item.documentType || "Unknown Document"}
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  {new Date(item.createdAt).toLocaleString()}
                </p>

                <div className="mt-2">
                  <StatusBadge status={item.status} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalRecords > 0 && (
        <div className="mt-5 border-t border-gray-100 pt-4">
          <p className="mb-3 text-center text-xs text-gray-500">
            Showing page {pagination.currentPage} of{" "}
            {pagination.totalPages} ({pagination.totalRecords} records)
          </p>

          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() =>
                onPageChange(pagination.currentPage - 1)
              }
              disabled={
                !pagination.hasPreviousPage || loading
              }
              className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={16} />
              Previous
            </button>

            <span className="text-sm font-medium text-gray-600">
              {pagination.currentPage} / {pagination.totalPages}
            </span>

            <button
              onClick={() =>
                onPageChange(pagination.currentPage + 1)
              }
              disabled={!pagination.hasNextPage || loading}
              className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default HistoryList;