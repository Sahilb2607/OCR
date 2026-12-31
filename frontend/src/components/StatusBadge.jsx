import { CheckCircle2, Clock, XCircle } from "lucide-react";

const StatusBadge = ({ status }) => {
  const styles = {
    processing: "bg-yellow-50 text-yellow-700 border-yellow-200",
    complete: "bg-green-50 text-green-700 border-green-200",
    failed: "bg-red-50 text-red-700 border-red-200",
  };

  const icons = {
    processing: <Clock size={14} />,
    complete: <CheckCircle2 size={14} />,
    failed: <XCircle size={14} />,
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
        styles[status] || "bg-gray-50 text-gray-600 border-gray-200"
      }`}
    >
      {icons[status]}
      {status?.charAt(0).toUpperCase() + status?.slice(1)}
    </span>
  );
};

export default StatusBadge;