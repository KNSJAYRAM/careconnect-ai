// Shared filtering, sorting, and grouping helpers for MongoDB and in-memory modes.
export const safeTimestamp = (dateStr, timeStr = '') => {
  if (!dateStr) return 0;
  const combo = timeStr ? `${dateStr} ${timeStr}` : dateStr;
  const t = new Date(combo).getTime();
  return isNaN(t) ? 0 : t;
};

export const groupRecordsByField = (records, groupBy) => {
  const groups = {};
  for (const record of records) {
    const key = record[groupBy] ? String(record[groupBy]) : 'Unspecified';
    if (!groups[key]) groups[key] = [];
    groups[key].push(record);
  }
  return { grouped: true, groupBy, total: records.length, groups };
};

export const applyFilterSortGroup = (items, { filters = {}, search = '', searchFields = [], sortBy = '', order = 'desc', allowedSortFields = [], groupBy = '' }) => {
  let result = [...items];

  for (const [field, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== 'All') {
      const target = String(value).toLowerCase();
      result = result.filter((item) => String(item[field] || '').toLowerCase() === target);
    }
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    result = result.filter((item) =>
      searchFields.some((f) => String(item[f] || '').toLowerCase().includes(q))
    );
  }

  if (sortBy && allowedSortFields.includes(sortBy)) {
    const dir = order === 'asc' ? 1 : -1;
    result.sort((a, b) => {
      const valA = a[sortBy];
      const valB = b[sortBy];
      if (valA instanceof Date || valB instanceof Date || sortBy === 'date' || sortBy === 'uploadDate' || sortBy === 'dueDate' || sortBy === 'createdAt') {
        const tA = new Date(valA || 0).getTime() || 0;
        const tB = new Date(valB || 0).getTime() || 0;
        return (tA - tB) * dir;
      }
      return String(valA || '').localeCompare(String(valB || '')) * dir;
    });
  }

  if (groupBy) {
    return groupRecordsByField(result, groupBy);
  }

  return result;
};

export const buildMongoSort = (sortBy, order = 'desc', allowedSortFields = [], defaultSort = { createdAt: -1 }) => {
  if (sortBy && allowedSortFields.includes(sortBy)) {
    return { [sortBy]: order === 'asc' ? 1 : -1 };
  }
  return defaultSort;
};
