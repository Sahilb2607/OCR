import { FileSearch, RefreshCw } from "lucide-react";

const Navbar = ({ onRefresh, refreshing, processing }) => {
  return (
    <nav className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-indigo-600 p-2 text-white">
            <FileSearch size={24} />
          </div>

          <div>
            <h1 className="text-lg font-bold text-gray-900">
              OCR Document Assistant
            </h1>
            <p className="text-xs text-gray-500">
              Extract information from your documents
            </p>
          </div>
        </div>

        <button
          onClick={onRefresh}
          disabled={refreshing || processing}
          className="flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={refreshing ? "animate-spin" : ""}
          />
          Refresh
        </button>
      </div>
    </nav>
  );
};

export default Navbar;