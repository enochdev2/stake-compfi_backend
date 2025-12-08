import mongoose from "mongoose";
const Schema = mongoose.Schema;

const pointsSchema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    points: {
      type: Number,
      default: 0,
    },
    totalPoints: {
      type: Number,
      default: 0,
    },
    currentStreak: {
      type: Number,
      default: 0,
    },
    lastClaimed: {
      type: Date, // Timestamp of the last claim
      required: true,
    },
    dailyPoints: { type: Number, default: 0 }, // Today's fixed points (0.2% of balance at 00:00 KST)
    lastBalanceSnapshot: { type: Number, default: 0 }, // Balance used to calculate dailyPoints
    lastSnapshotDate: { type: Date }, // Date when daily snapshot was taken (KST day)
  },
  { timestamps: true }
);

export const pointsModel = mongoose.model("Points", pointsSchema);
