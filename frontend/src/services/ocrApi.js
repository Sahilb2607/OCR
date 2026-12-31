const API_URL = import.meta.env.VITE_API_BASE_URL;
export const uploadDocument = async (file) => {
  const formData = new FormData();

  formData.append("document", file);

  const response = await fetch(`${API_URL}/upload`, {
    method: "POST",
    body: formData,
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Document upload failed");
  }

  return result.data;
};

export const getOCRHistory = async (page = 1, limit = 10) => {
  const response = await fetch(
    `${API_URL}/history?page=${page}&limit=${limit}`
  );

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Unable to fetch history");
  }

  return result;
};
export const getOCRHistoryById = async (id) => {
  const response = await fetch(`${API_URL}/history/${id}`);

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Unable to fetch document");
  }

  return result.data;
};

export const getImageUrl = (id) => {
  return `${API_URL}/history/${id}/image`;
};