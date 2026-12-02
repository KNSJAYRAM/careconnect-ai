/**
 * Query Filtering, Ordering, and Grouping Helpers
 *
 * Provides uniform filtering, sorting, and optional grouping across both
 * Mongoose queries (MongoDB mode) and array datasets (In-Memory mode).
 */

/**
 * Safely filters, orders, and optionally groups an in-memory array of records.
 */
export const applyFilterSortGroup = (items, { filters = {}, search = '', searchFields = [], sortBy = '', order = 'desc', allowedSortFields = [], groupBy = '' }) => {
  let result = [...items];

  // 1. Exact/case-insensitive field filters
  for (const [field, value] of Object.entries(filters)) {
    if (value !== undefined && value !== '' && value !== 'All') {
      const target = String(value).toLowerCase();
      result = result.filter((item) => String(item[field] || '').toLowerCase() === target);
    }
  }

  // 2. Substring text search across configured fields
  if (search && search.trim()) {
    const q = search.trim().toLowerCase();
    result = result.filter((item) =>
      searchFields.some((f) => String(item[f] || '').toLowerCase().includes(q))
    );
  }

  // 3. Sorting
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

  // 4. Optional Grouping
  if (groupBy) {
    const groups = {};
    for (const item of result) {
      const key = item[groupBy] ? String(item[groupBy]) : 'Unspecified';
      if (!groups[key]) groups[key] = [];
      groups[key].push(item);
    }
    return { grouped: true, groupBy, total: result.length, groups };
  }

  return result;
};

/**
 * Builds a Mongoose sort object safely from allowlisted fields.
 */
export const buildMongoSort = (sortBy, order = 'desc', allowedSortFields = [], defaultSort = { createdAt: -1 }) => {
  if (sortBy && allowedSortFields.includes(sortBy)) {
    return { [sortBy]: order === 'asc' ? 1 : -1 };
  }
  return defaultSort;
};

/**
 * Groups an already-fetched Mongoose result array by a field when `?groupBy=` is requested.
 */
export const groupRecordsByField = (records, groupBy) => {
  const groups = {};
  for (const record of records) {
    const key = record[groupBy] ? String(record[groupBy]) : 'Unspecified';
    if (!groups[key]) groups[key] = [];
    groups[key].push(record);
  }
  return { grouped: true, groupBy, total: records.length, groups };
};
