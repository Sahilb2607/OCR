import { useCallback, useEffect, useState } from "react";
import { History } from "lucide-react";

import Navbar from "./components/Navbar";
import UploadSection from "./components/Upload";
import VoiceAssistant from "./components/VoiceAssistant";
import HistoryList from "./components/HistoryList";
import ResultDetails from "./components/ResultDetails";

import {
  uploadDocument,
  getOCRHistory,
  getOCRHistoryById,
} from "./services/ocrApi";

const PAGE_LIMIT = 10;

function App() {
  const [history, setHistory] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);

  const [loadingHistory, setLoadingHistory] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [error, setError] = useState("");

  // Fetch history for a particular page
  const fetchHistory = useCallback(async (pageNumber = page) => {
    try {
      setLoadingHistory(true);
      setError("");

      const result = await getOCRHistory(pageNumber, PAGE_LIMIT);

      setHistory(result.data || []);
      setPagination(result.pagination || null);
    } catch (err) {
      setError(err.message || "Unable to load document history");
    } finally {
      setLoadingHistory(false);
    }
  }, [page]);

  // Fetch individual document details
  const fetchDocument = async (id) => {
    try {
      setSelectedId(id);
      setSelectedDocument(null);
      setError("");

      const document = await getOCRHistoryById(id);

      setSelectedDocument(document);
    } catch (err) {
      setError(err.message || "Unable to load document details");
    }
  };

  const handleHistorySelect = async (id) => {
    await fetchDocument(id);
    setHistoryOpen(false);
  };

  // Load history when page changes
  useEffect(() => {
    fetchHistory(page);
  }, [page, fetchHistory]);

  // Upload document
  const handleUpload = async (file) => {
    try {
      setUploading(true);
      setError("");

      const uploadedDocument = await uploadDocument(file);

      // Select the newly uploaded document
      setSelectedId(uploadedDocument.historyId);

      // Display the result returned by the upload API
      const document = await getOCRHistoryById(
        uploadedDocument.historyId
      );

      setSelectedDocument(document);

      // Return to first page because newest records appear first
      if (page !== 1) {
        setPage(1);
      } else {
        await fetchHistory(1);
      }
    } catch (err) {
      setError(err.message || "Document upload failed");
    } finally {
      setUploading(false);
    }
  };

  // Refresh history
  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setError("");
      setSelectedId(null);
      setSelectedDocument(null);
      setSelectedFile(null);
      await fetchHistory(page);
    } catch (err) {
      setError(err.message || "Unable to refresh data");
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar
        onRefresh={handleRefresh}
        refreshing={refreshing}
        processing={uploading}
      />

      <main className="mx-auto max-w-7xl px-5 py-8">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">
              Document Processing Dashboard
            </h1>

            <p className="mt-2 text-sm text-gray-500">
              Upload documents, extract information and manage your
              document history.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-expanded={historyOpen}
            aria-controls="document-history"
            className="flex shrink-0 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <History size={18} />
            History
          </button>
        </div>

        {error && (
          <div className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <p>{error}</p>

            <button
              onClick={() => setError("")}
              className="font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left column */}
          <div className="space-y-6 lg:col-span-4">
            <UploadSection
              file={selectedFile}
              setFile={setSelectedFile}
              onUpload={handleUpload}
              uploading={uploading}
            />
            <VoiceAssistant />
          </div>

          {/* Right column */}
          <div className="lg:col-span-8">
            <ResultDetails document={selectedDocument} />
          </div>
        </div>

        {historyOpen && (
          <div className="fixed inset-0 z-50">
            <button
              type="button"
              aria-label="Close document history"
              onClick={() => setHistoryOpen(false)}
              className="absolute inset-0 h-full w-full bg-gray-900/40"
            />

            <aside
              id="document-history"
              role="dialog"
              aria-modal="true"
              aria-labelledby="document-history-title"
              className="relative ml-auto h-full w-full max-w-md overflow-y-auto bg-white shadow-2xl"
            >
              <HistoryList
                history={history}
                selectedId={selectedId}
                onSelect={handleHistorySelect}
                onClose={() => setHistoryOpen(false)}
                pagination={pagination}
                onPageChange={setPage}
                loading={loadingHistory}
              />
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;