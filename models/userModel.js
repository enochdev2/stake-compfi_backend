import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import crypto from "crypto";
const Schema = mongoose.Schema;

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
    },
    password: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    // Added phone number field
    phone: {
      type: String,
      required: true,
    },
    img: {
      type: String,
      required: true,
    },
    telegramId: {
      type: String,
      required: false,
    },

    main_wallet_address: {
      type: String,
      required: false,
    },

    reward_wallet_address: {
      type: String,
      required: false,
    },

    // Admin & access control fields
    isVerified: { type: Boolean, default: false },
    admin: {
      type: Boolean,
      default: false, // Assume users are not admins by default
    },
    isAdminUnlocked: { type: Boolean, default: false },
    adminUnlockedAt: { type: Date }, // When it was unlocked
    manager: {
      type: Boolean,
      default: false, // Assume users are not admins by default
    },

    // Registration Info
    registration_ip: {
      type: String,
      trim: true,
      required: false,
    },
    registration_date: {
      type: Date,
      default: Date.now,
    },

    // Referral system fields
    referralCode: {
      type: String,
      unique: true,
    },
    referredBy: {
      type: String,
      default: null,
    },

    referredByName: {
      type: String,
      default: null,
    },

    referredByEmail: {
      type: String,
      default: null,
    },

    points: { type: mongoose.Schema.Types.ObjectId, ref: "Points" },

    // === NEW: Financial Profile Survey Fields ===
    occupation: {
      type: String,
      enum: [
        "employee",
        "self-employed",
        "student",
        "retired",
        "unemployed",
        "other",
      ],
      default: null,
    },

    occupationOther: { type: String, default: null },

    annualIncome: {
      type: String,
      enum: ["below-30m", "30m-50m", "50m-100m", "100m-200m", "above-200m"],
      default: null,
    },

    sourceOfFunds: {
      type: [String],
      default: [],
      validate: {
        validator: function (arr) {
          const valid = [
            "Salary",
            "Business income",
            "Investment income (stocks, crypto, etc.)",
            "Inheritance / Gift",
            "Real estate income",
            "Other",
            // Korean ones (optional but harmless)
            "급여",
            "사업 소득",
            "투자 수익 (주식, 코인 등)",
            "상속 / 증여",
            "부동산 수익",
            "기타 (직접 입력)",
          ];
          return arr.every((v) => valid.includes(v));
        },
        message: "Invalid source of funds selected",
      },
    },

    // sourceOfFunds: {
    // type: [String], // Array of strings
    // default: [],
    // validate: {
    //   validator: function (arr) {
    //     const validSources = [
    //       "Salary",
    //       "급여",
    //       "Business income",
    //       "사업 소득",
    //       "Investment income (stocks, crypto, etc.)",
    //       "투자 수익 (주식, 코인 등)",
    //       "Inheritance / Gift",
    //       "상속 / 증여",
    //       "Real estate income",
    //       "부동산 수익",
    //       "Other",
    //       "기타 (직접 입력)",
    //     ];
    //     return arr.every((item) => validSources.includes(item));
    //   },
    //   message: "Invalid source of funds selected",
    // },
    // validate: {
    //   validator: function (arr) {
    //     const validSources = [
    //       "Salary",
    //       "Investment income (stocks, crypto, etc.)",
    //       "Business income",
    //       "Inheritance",
    //       "Other",
    //     ];
    //     return arr.every((item) => validSources.includes(item));
    //   },
    //   message: "Invalid source of funds selected",
    // },
    // },
    sourceOfFundsOther: { type: String, default: null },

    // Optional: Track when financial profile was completed
    financialProfileCompleted: {
      type: Boolean,
      default: false,
    },
    financialProfileCompletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

// Generate referral code before saving
userSchema.pre("save", async function (next) {
  if (!this.referralCode) {
    this.referralCode = crypto.randomBytes(4).toString("hex").toUpperCase();
  }
  next();
});

// Hash password before saving the user document
userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next(); // Skip if password hasn't been modified

  try {
    const salt = await bcrypt.genSalt(10); // Generate salt
    this.password = await bcrypt.hash(this.password, salt); // Hash the password
    next();
  } catch (error) {
    next(error);
  }
});

// Compare password for login
userSchema.methods.comparePassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password); // Compare hashed password
};

export const userModel = mongoose.model("User", userSchema);

// Utility functions
export const getUsers = () => userModel.find();
export const getUserByEmail = (email) => userModel.findOne({ email });
export const createUser = async (values) => {
  const user = new userModel(values);
  await user.save();
  return user.toObject();
};
export const deleteUserByEmail = (email) =>
  userModel.findOneAndDelete({ email });

export const updateUserByEmail = (email, values, newOption = true) =>
  userModel.findOneAndUpdate({ email }, values, {
    new: newOption,
    runValidators: false,
  });
