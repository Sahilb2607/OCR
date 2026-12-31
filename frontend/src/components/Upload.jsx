import { useEffect, useState } from "react";
import {
  UploadCloud,
  Image as ImageIcon,
  X,
  LoaderCircle,
} from "lucide-react";

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

const UploadSection = ({ file, setFile, onUpload, uploading }) => {
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }

    const url = URL.createObjectURL(file);
    setPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFileChange = (e) => {
    const selectedFile = e.target.files?.[0];

    setError("");

    if (!selectedFile) return;

    if (!ALLOWED_TYPES.includes(selectedFile.type)) {
      setError("Only JPEG, PNG and WEBP images are allowed.");
      e.target.value = "";
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE) {
      setError("File size must be less than 5 MB.");
      e.target.value = "";
      return;
    }

    setFile(selectedFile);
  };

  const handleUpload = () => {
    if (!file || uploading) return;

    onUpload(file);
  };

  const removeFile = () => {
    setFile(null);
    setError("");
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-gray-900">
          Upload Document
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          Upload an image to extract its information using OCR.
        </p>
      </div>

      {!file ? (
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-gray-300 bg-gray-50 px-5 py-12 transition hover:border-indigo-400 hover:bg-indigo-50/30">
          <div className="mb-4 rounded-full bg-indigo-100 p-4 text-indigo-600">
            <UploadCloud size={30} />
          </div>

          <p className="font-semibold text-gray-700">
            Click to upload your document
          </p>

          <p className="mt-2 text-xs text-gray-500">
            JPEG, PNG or WEBP · Maximum 5 MB
          </p>

          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>
      ) : (
        <div className="rounded-xl border border-gray-200 p-4">
          <div className="flex items-start gap-4">
            <img
              src={preview}
              alt="Document preview"
              className="h-28 w-24 rounded-lg border border-gray-200 object-cover"
            />

            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-800">
                    {file.name}
                  </p>

                  <p className="mt-1 text-sm text-gray-500">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>

                <button
                  onClick={removeFile}
                  disabled={uploading}
                  className="rounded-lg p-2 text-gray-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="mt-4 flex items-center gap-2 text-xs text-green-600">
                <ImageIcon size={14} />
                Image ready for processing
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-3 text-sm text-red-600">{error}</p>
      )}

      <button
        onClick={handleUpload}
        disabled={!file || uploading}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-gray-300"
      >
        {uploading ? (
          <>
            <LoaderCircle size={18} className="animate-spin" />
            Processing Document...
          </>
        ) : (
          <>
            <UploadCloud size={18} />
            Upload and Extract
          </>
        )}
      </button>
    </section>
  );
};

export default UploadSection;