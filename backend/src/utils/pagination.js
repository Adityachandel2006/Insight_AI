import mongoose from 'mongoose';

export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || defaultLimit;
  const limit = Math.min(maxLimit, Math.max(1, rawLimit));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export function buildPaginationMeta(total, page, limit) {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    hasNextPage: page * limit < total,
    hasPrevPage: page > 1,
  };
}

export async function paginateQuery(
  Model,
  filter = {},
  { page = 1, limit = 20, sort = { createdAt: -1 }, select = null, populate = null } = {}
) {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(100, Math.max(1, limit));
  const skip = (safePage - 1) * safeLimit;

  let query = Model.find(filter).sort(sort).skip(skip).limit(safeLimit);
  if (select) query = query.select(select);
  if (populate) query = query.populate(populate);

  const [items, total] = await Promise.all([
    query.lean(),
    Model.countDocuments(filter),
  ]);

  return {
    items,
    meta: buildPaginationMeta(total, safePage, safeLimit),
  };
}

export function ensureUserScope(userId, extraFilter = {}, fieldName = 'userId') {
  return {
    ...extraFilter,
    [fieldName]: new mongoose.Types.ObjectId(userId),
  };
}
