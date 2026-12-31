export const validateOutput = (data) => {
  if (!data || typeof data !== "object") {
    throw new Error("Invalid LLM response");
  }

  if (
    typeof data.documentType !== "string" ||
    !data.documentType.trim()
  ) {
    throw new Error("Document type is missing");
  }

  if (!Array.isArray(data.fields)) {
    throw new Error("Fields must be an array");
  }

  const fields = data.fields.map((field) => {
    if (
      !field ||
      typeof field.key !== "string" ||
      !field.key.trim()
    ) {
      throw new Error("Invalid field key");
    }

    if (
      field.value !== null &&
      typeof field.value !== "string"
    ) {
      throw new Error("Invalid field value");
    }

    return {
      key: field.key.trim(),
      value: field.value
    };
  });

  return {
    documentType: data.documentType.trim(),
    fields
  };
};