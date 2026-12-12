import mongoose from 'mongoose';

const { Schema } = mongoose;

// A buyer's saved property (FR-034). One small document per (user, property)
// pair, instead of an array of ids inside the User document:
//   - the User document stays small and doesn't grow without limit;
//   - "who saved this property?" (a future listing metric, FR-051) is a simple query;
//   - the unique index below makes saving twice impossible, even under concurrency.
const favouriteSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    property: { type: Schema.Types.ObjectId, ref: 'Property', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

favouriteSchema.index({ user: 1, property: 1 }, { unique: true });
favouriteSchema.index({ user: 1, createdAt: -1 }); // "my favourites", newest first

export default mongoose.model('Favourite', favouriteSchema);
