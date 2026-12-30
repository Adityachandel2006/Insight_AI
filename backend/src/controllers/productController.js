import mongoose from 'mongoose';
import { Analysis } from '../models/Analysis.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { sendSuccess } from '../utils/apiResponse.js';

export async function createProduct(req, res, next) {
  try {
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const name = String(req.body.name || '').trim();
    const brand = String(req.body.brand || '').trim();
    const category = String(req.body.category || 'General').trim();
    const description = String(req.body.description || '').trim();
    const isCompetitor = Boolean(req.body.isCompetitor);

    const product = await Product.create({
      ownerId,
      name,
      brand,
      category,
      description,
      isCompetitor,
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Product created successfully.',
      data: product,
    });
  } catch (err) {
    return next(err);
  }
}

export async function listProducts(req, res, next) {
  try {
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const [products, reviewStats] = await Promise.all([
      Product.find({ ownerId }).sort({ createdAt: -1 }).lean(),
      Analysis.aggregate([
        { $match: { userId: ownerId, productName: { $nin: [null, ''] } } },
        {
          $group: {
            _id: '$productName',
            reviewCount: { $sum: 1 },
            positiveCount: {
              $sum: { $cond: [{ $eq: ['$overallSentiment', 'Positive'] }, 1, 0] },
            },
            negativeCount: {
              $sum: { $cond: [{ $eq: ['$overallSentiment', 'Negative'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const statsMap = new Map(reviewStats.map((s) => [s._id, s]));
    const enriched = products.map((p) => {
      const st = statsMap.get(p.name);
      return {
        ...p,
        reviewCount: st?.reviewCount || 0,
        positiveCount: st?.positiveCount || 0,
        negativeCount: st?.negativeCount || 0,
      };
    });

    return sendSuccess(res, {
      message: 'Products retrieved successfully.',
      data: enriched,
      meta: { total: enriched.length },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getProductById(req, res, next) {
  try {
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const product = await Product.findOne({ _id: req.params.id, ownerId }).lean();
    if (!product) {
      return next(new ApiError(404, 'Product not found for your account.'));
    }

    const reviewsCount = await Analysis.countDocuments({
      userId: ownerId,
      productName: product.name,
    });

    return sendSuccess(res, {
      message: 'Product retrieved successfully.',
      data: { ...product, reviewCount: reviewsCount },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteProductById(req, res, next) {
  try {
    const ownerId = new mongoose.Types.ObjectId(req.user.id);
    const deleted = await Product.findOneAndDelete({ _id: req.params.id, ownerId });
    if (!deleted) {
      return next(new ApiError(404, 'Product not found or not owned by you.'));
    }

    return sendSuccess(res, {
      message: 'Product deleted successfully.',
      data: { deletedId: req.params.id },
    });
  } catch (err) {
    return next(err);
  }
}
