import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { parsePagination, paginateQuery } from '../utils/pagination.js';

export async function listAllUsers(req, res, next) {
  try {
    const { page, limit } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
    const { items, meta } = await paginateQuery(
      User,
      {},
      {
        page,
        limit,
        sort: { createdAt: -1 },
        select: 'name email company role createdAt',
      }
    );

    return sendSuccess(res, {
      message: 'Users retrieved successfully.',
      data: items,
      meta,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateUserRole(req, res, next) {
  try {
    const targetId = req.params.id;
    const nextRole = req.body?.role;

    if (String(targetId) === String(req.user.id)) {
      return next(new ApiError(400, 'Admins cannot demote or alter their own active role.'));
    }

    const updated = await User.findByIdAndUpdate(
      targetId,
      { $set: { role: nextRole } },
      { new: true, runValidators: true }
    )
      .select('name email company role createdAt')
      .lean();

    if (!updated) {
      return next(new ApiError(404, 'Target user not found.'));
    }

    return sendSuccess(res, {
      message: `Updated ${updated.email} role to ${updated.role}.`,
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
}
