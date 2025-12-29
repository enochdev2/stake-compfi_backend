import { v2 as cloudinary } from "cloudinary";
import jwt from "jsonwebtoken";
import { Readable } from "stream";
import fs from "fs";
import path from "path";
import {
  deleteUserByEmail,
  getUserByEmail,
  getUsers,
  updateUserByEmail,
  userModel,
} from "../models/userModel.js";
import { pointsModel } from "../models/pointsModel.js";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "1z2x3c4v5b*23";

import { fileURLToPath } from "url";

// Polyfill for __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper function to generate JWT token
const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      email: user.email,
      manager: user.manager,
      admin: user.admin,
    },
    process.env.JWT_SECRET_KEY,
    { expiresIn: "1d" }
  );
};

// Reusable create function based on your controller logic
export const createUserProfileBatch = async (userData) => {
  const {
    email,
    password,
    name,
    phone,
    telegramId,
    referralCode,
    referralEmail,
    image,
  } = userData;

  if (!email || !password || !phone || !name || !telegramId || !image) {
    throw new Error(
      "Email, password, phone, name, image and telegramId are required"
    );
  }

  const existingUser = await getUserByEmail(email);
  if (existingUser) {
    console.log(`User with email ${email} already exists. Skipping...`);
    return null;
  }

  const newUser = new userModel({
    email,
    password,
    name,
    phone,
    telegramId,
    referredBy: referredBy?._id || null,
    referredByName: referredBy?.name || null,
    referredByEmail: referralEmail || "",
    img: image,
  });

  // Create points for this user
  const pointsDoc = await pointsModel.create({
    userId: newUser._id,
    points: 100,
    totalPoints: 300,
    lastClaimed: new Date(),
  });

  // Link to user
  newUser.points = pointsDoc._id;
  await newUser.save();

  const { password: _, ...userObj } = newUser.toObject();
  return userObj;
};

export const createUserProfile = async (req, res) => {
  try {
    const {
      email,
      password,
      name,
      phone,
      telegramId,
      referralCode,
      image,
      referralEmail,
    } = req.body;

    if (!email || !password || !phone || !name || !telegramId || !image) {
      res.status(400).json({
        error:
          "Email, password, phone, name, image and telegramId are required",
      });
      return;
    }

    // Get user's IP address (works behind proxies too)
    const getIp = () => {
      // Common headers used by proxies (Cloudflare, Nginx, etc.)
      return (
        req.headers["x-forwarded-for"]?.split(",")[0] ||
        req.headers["x-real-ip"] ||
        req.connection.remoteAddress ||
        req.socket.remoteAddress ||
        req.connection.socket?.remoteAddress ||
        "unknown"
      ).replace("::ffff:", ""); // Remove IPv6 prefix if present
    };

    const userIp = getIp();

    let referredBy;

    if (referralCode) {
      referredBy = await userModel.findOne({ referralCode: referralCode });
    }

    const existingUser = await getUserByEmail(email);

    if (existingUser) {
      res.status(400).json({ error: "User with this Email already exists." });
      return;
    }

    const newUser = new userModel({
      email,
      password,
      name,
      phone,
      telegramId,
      referredBy: referredBy?.email || null,
      referredByName: referredBy?.name || null,
      referredByEmail: referralEmail || referredBy?.email,
      img: image,
      registration_ip: userIp, // IP saved here
      // registration_date: new Date(),             // Optional: also save timestamp
    });

    // create points for this user
    const pointsDoc = await pointsModel.create({
      userId: newUser._id,
      points: 100,
      totalPoints: 0,
      lastClaimed: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000), // 3 days ago
      // lastClaimed: new Date(),
    });

    // link to user
    newUser.points = pointsDoc._id;
    await newUser.save();

    const { password: _, ...userData } = newUser.toObject();

    // Respond with the newly created user profile
    res.status(201).json(userData);
  } catch (error) {
    res.status(400).json({ error: error.message });
    console.log("🚀 ~ createUserProfile ~ error.message:", error.message);
  }
};

// POST /api/admin/unlock
export const unlockAdminAccess = async (req, res) => {
  const { password } = req.body;
  const { admin, manager, id } = req.user;

  // Input validation
  if (!password) {
    return res.status(400).json({
      success: false,
      error: "Password is required",
    });
  }

  try {
    const user = await userModel.findById(id);
    console.log("🚀 ~ unlockAdminAccess ~ user:", user);

    if (!user) {
      return res.status(404).json({ success: false, error: "User not found" });
    }
    const isAuthorized = admin || manager;

    // 2. Must be an admin
    if (!isAuthorized) {
      return res
        .status(403)
        .json({ success: false, error: "Admin access required" });
    }

    // 3. Verify admin password
    if (password !== ADMIN_PASSWORD) {
      return res
        .status(401)
        .json({ success: false, error: "Invalid admin password" });
    }

    // 4. Unlock admin access for 6 hours
    user.isAdminUnlocked = true;
    user.adminUnlockedAt = new Date();
    // await user.save();
    await user.save({ validateModifiedOnly: true });

    return res.status(200).json({
      success: true,
      message: "Admin access unlocked for 6 hours",
      unlockedUntil: new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString(),
    });
  } catch (error) {
    console.log("🚀 ~ unlockAdminAccess ~ error:", error);
    console.error("Admin unlock failed:", error.message);

    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError"
    ) {
      return res
        .status(401)
        .json({ success: false, error: "Invalid or expired token" });
    }

    return res.status(500).json({ success: false, error: error.message });
  }
};

export const checkUnlockAdminAccess = async (req, res) => {
  try {
    const user = req.user; // Already attached by protect middleware
    const { id } = req.user; // Already attached by protect middleware

    // Double-check (defense in depth)
    const unlockedAdmmin = await userModel.findById(id);

    const isAuthorized = unlockedAdmmin.admin || unlockedAdmmin.manager;
    if (!unlockedAdmmin || !isAuthorized) {
      return res.status(403).json({
        success: false,
        isUnlocked: false,
        error: "Admin access required",
      });
    }

    // Not unlocked at all
    if (!unlockedAdmmin.isAdminUnlocked || !unlockedAdmmin.adminUnlockedAt) {
      return res.json({
        success: true,
        isUnlocked: false,
        message: "Admin password required",
        requiresPassword: true,
      });
    }

    // Check if 6-hour window has expired
    const unlockedTime = new Date(unlockedAdmmin.adminUnlockedAt);
    const now = new Date();
    const hoursSinceUnlock = (now - unlockedTime) / (1000 * 60 * 60);

    if (hoursSinceUnlock > 6) {
      // Auto-expire
      user.isAdminUnlocked = false;
      user.adminUnlockedAt = null;
      await user.save();

      return res.json({
        success: true,
        isUnlocked: false,
        message: "Admin session expired",
        requiresPassword: true,
      });
    }

    // Still valid!
    return res.json({
      success: true,
      isUnlocked: true,
      message: "Admin access active",
      unlockedUntil: new Date(
        unlockedTime.getTime() + 6 * 60 * 60 * 1000
      ).toISOString(),
      timeLeft: Math.round((6 - hoursSinceUnlock) * 60), // minutes left
    });
  } catch (error) {
    console.error("checkUnlockAdminAccess error:", error);
    return res.status(500).json({
      success: false,
      isUnlocked: false,
      error: "Server error",
    });
  }
};

// Optional: Manual lock (e.g., for logout)
export const lockAdminAccess = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      return res.status(401).json({ error: "No token provided" });
    }

    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await userModel.findById(decoded.id);

    if (user && user.admin) {
      user.isAdminUnlocked = false;
      user.adminUnlockedAt = null;
      await user.save();
    }

    res.json({ success: true, message: "Admin access locked" });
  } catch (err) {
    res.status(400).json({ error: "Failed to lock admin access" });
  }
};

// Get all users referred by a specific code
export const getReferralList = async (req, res) => {
  const { id } = req.user;

  const { referralCode } = req.params;

  try {
    const userEmail = await userModel.findById(id);

    // const referredUsers = await userModel
    //   .find(
    //     { referredBy: userEmail.email || referredByEmail: userEmail.email  },
    //     { name: 1, email: 1, createdAt: 1, points: 1 }
    //   )
    //   .populate("points", "totalPoints") // Populate the 'points' field with 'totalPoints' from the Points model
    //   .sort({ createdAt: -1 });

    const referredUsers = await userModel
      .find({
        isVerified: true,
        $or: [
          { referredBy: userEmail.email },
          { referredByEmail: userEmail.email },
        ],
      })
      .select("name email createdAt points") // cleaner than { field: 1 }
      .populate("points", "totalPoints")
      .sort({ createdAt: -1 });

    res.status(200).json(referredUsers);
  } catch (error) {
    console.error("Error fetching referral list:", error);
    res.status(500).json({ error: "Failed to fetch referral list" });
  }
};

export const getReferralListByAdmin = async (req, res) => {
  const { id } = req.params;

  const { referralCode } = req.params;

  try {
    const referredUsers = await userModel
      .find({ referredBy: id }, { name: 1, email: 1, createdAt: 1, points: 1 })
      .populate("points", "totalPoints") // Populate the 'points' field with 'totalPoints' from the Points model
      .sort({ createdAt: -1 });

    res.status(200).json(referredUsers);
  } catch (error) {
    console.error("Error fetching referral list:", error);
    res.status(500).json({ error: "Failed to fetch referral list" });
  }
};

export const getActiveReferral = async (req, res) => {
  try {
    // Step 1: Find all verified users who were referred by someone
    const referredUsers = await userModel
      .find({
        isVerified: true,
        referredBy: {
          $nin: [null, "", undefined], // removes null, undefined, and empty string
          $exists: true,
        },
      })
      .select("referredBy")
      .lean();

    // Step 2: Build a map: inviterEmail → inviterName (we'll resolve names later)
    const inviterEmailToName = {};
    const emailSet = new Set(referredUsers.map((u) => u.referredBy));

    // Fetch names of all inviters in one query (efficient!)
    const inviters = await userModel
      .find({ email: { $in: Array.from(emailSet) } })
      .select("email name")
      .lean();

    for (const inviter of inviters) {
      inviterEmailToName[inviter.email] =
        inviter.name || inviter.email.split("@")[0];
    }

    // Step 3: Count referrals per inviter
    const referralCount = {};

    for (const user of referredUsers) {
      const inviterEmail = user.referredBy;
      const inviterName = inviterEmailToName[inviterEmail] || inviterEmail;

      referralCount[inviterEmail] = {
        inviter: inviterName,
        count: (referralCount[inviterEmail]?.count || 0) + 1,
      };
    }

    // Step 4: Convert to array and sort by count (descending)
    const activatedReferrals = Object.values(referralCount).sort(
      (a, b) => b.count - a.count
    );

    return res.status(200).json({
      success: true,
      count: activatedReferrals.length,
      data: activatedReferrals,
    });
  } catch (error) {
    console.error("Error fetching active referrals:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to fetch referral leaderboard",
    });
  }
};

export const getLiveReferral = async (req, res) => {
  try {
    const liveReferrals = await userModel.aggregate([
      {
        $match: {
          isVerified: true,
          referredBy: {
            $nin: [null, "", undefined], // removes null, undefined, and empty string
            $exists: true,
          },
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: "users",
          localField: "referredBy",
          foreignField: "email",
          as: "inviter",
        },
      },
      { $unwind: { path: "$inviter", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          time: {
            $dateToString: { format: "%Y-%m-%d/%H:%M:%S", date: "$createdAt" },
          },
          inviter: { $ifNull: ["$inviter.name", "$referredBy"] },
          invitee: { $ifNull: ["$name", "$email"] },
        },
      },
    ]);

    return res.status(200).json({
      success: true,
      count: liveReferrals.length,
      data: liveReferrals,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false, error: "Server error" });
  }
};

// Check if a nickname exists
export const checkEmailExists = async (req, res) => {
  try {
    const email = req.params.email;

    if (!email) {
      return res.status(400).json({ error: "email is required" });
    }

    // 2️⃣ Normalize email (trim and lowercase)
    const normalizedEmail = email.trim().toLowerCase();

    // 3️⃣ Check existence (case-insensitive exact match)
    const existingUser = await userModel.findOne({
      email: { $regex: new RegExp(`^${normalizedEmail}$`, "i") },
    });

    res.status(200).json({ exists: !!existingUser });
  } catch (error) {
    console.log("🚀 ~ checkNicknameExists ~ error:", error);
    return res.status(500).json({ error: error.message });
  }
};

export const searchUserByNameAndPhone = async (req, res) => {
  try {
    const { name, phone } = req.body;

    if (!name || !phone) {
      res.status(400).json({
        error: "Name and phone number are required",
      });
      return;
    }

    const existingUser = await userModel.findOne({ name, phone });

    if (!existingUser) {
      res
        .status(404)
        .json({ error: "No user found with this name and phone number." });
      return;
    }

    // Exclude sensitive fields like password
    const { password: _, ...userData } = existingUser.toObject();

    // Respond with the user data, including email
    res.status(200).json(userData);
  } catch (error) {
    res.status(400).json({ error: error.message });
    console.log(
      "🚀 ~ searchUserByNameAndPhone ~ error.message:",
      error.message
    );
  }
};

export const searchUserByNameAndPhoneAndEmail = async (req, res) => {
  try {
    const { name, phone, email } = req.body;

    if (!name || !phone || !email) {
      res.status(400).json({
        error: "Name, phone and email number are required",
      });
      return;
    }

    const existingUser = await userModel.findOne({ name, phone, email });

    if (!existingUser) {
      res
        .status(404)
        .json({ error: "No user found with this name and phone number." });
      return;
    }

    // if (existingUser?.admin || existingUser?.manager) {
    //   res
    //     .status(404)
    //     .json({ error: "manager or admin account can not be changed." });
    //   return;
    // }

    // Exclude sensitive fields like password
    const { password: _, ...userData } = existingUser.toObject();

    // Respond with the user data, including email
    res.status(200).json(userData);
  } catch (error) {
    res.status(400).json({ error: error.message });
    console.log(
      "🚀 ~ searchUserByNameAndPhone ~ error.message:",
      error.message
    );
  }
};

export const resetPassword = async (req, res) => {
  try {
    const { newPassword, email } = req.body;

    if (!email || !newPassword) {
      res.status(400).json({
        error: "Email and new password are required",
      });
      return;
    }

    const existingUser = await userModel.findOne({ email });

    if (!existingUser) {
      res.status(404).json({ error: "No user found with this email." });
      return;
    }

    // Update the password (assuming your userModel schema auto-hashes it, e.g., via pre-save middleware with bcrypt)
    existingUser.password = newPassword;
    await existingUser.save({ validateModifiedOnly: true });
    

    // Respond with success message (no sensitive data returned)
    res.status(200).json({ message: "Password reset successfully." });
  } catch (error) {
    res.status(400).json({ error: error.message });
    console.log("🚀 ~ resetPassword ~ error.message:", error.message);
  }
};

export const checkTelegramExists = async (req, res) => {
  try {
    const telegramId = req.params.telegramId;

    if (!telegramId) {
      return res.status(400).json({ error: "telegramId is required" });
    }

    // 1️⃣ Normalize handle: trim, lowercase, remove leading @ if present
    const normalizedHandle = telegramId.trim().toLowerCase().replace(/^@/, "");
    const normalizedHandles = telegramId.trim().toLowerCase();

    // 2️⃣ Check existence (case-insensitive exact match)
    const existingUser = await userModel.findOne({
      telegramId: { $regex: new RegExp(`^${normalizedHandle}$`, "i") },
    });
    const existingUse = await userModel.findOne({
      telegramId: { $regex: new RegExp(`^${normalizedHandles}$`, "i") },
    });

    const existing = existingUser ? existingUser : existingUse;

    res.status(200).json({ exists: !!existing });
  } catch (error) {
    console.log("🚀 ~ checkTelegramExists ~ error:", error);
    return res.status(500).json({ error: error.message });
  }
};

// 3. Controller to check if the phone number is verified
export const checkVerificationStatus = async (req, res) => {
  const { phone } = req.params;

  if (!phone) {
    return res.status(400).json({ error: "Phone number is required" });
  }

  try {
    const userRecord = await verificationCodeModel.findOne({ phone });

    if (!userRecord) {
      return res.status(404).json({ error: "Phone number not found." });
    }

    return res.status(200).json({ isVerified: userRecord.isVerified });
  } catch (err) {
    console.error("Error checking verification status:", err);
    return res
      .status(500)
      .json({ error: "Failed to check verification status." });
  }
};

// Login user (with JWT token generation)
export const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      res.status(400).json({ error: "Username and password are required" });
      return;
    }

    // Find the user by username
    const user = await getUserByEmail(email);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    // if (!user.isVerified) {
    //   return res.status(404).json({ message: "User not Verified" });
    // }

    // Check if password is correct
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res
        .status(400)
        .json({ message: "The email or password is incorrect." });
    }

    // Generate JWT token
    const token = generateToken(user);

    // Send the token via a secure, HttpOnly cookie
    res.cookie("token", token, {
      httpOnly: true,
      // secure: process.env.NODE_ENV === "production", // Only set cookies over HTTPS in production
      secure: true,
      sameSite: "none", // This helps mitigate CSRF attacks
      maxAge: 24 * 60 * 60 * 1000,
    });

    const { password: _, ...userData } = user.toObject(); // Destructure and remove the password field

    // Send the user data along with the JWT token
    res.status(200).json({
      message: "Login successful",
      user: userData, // Send user data without the password field
      token,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Logout user
export const logoutUser = (req, res) => {
  res.clearCookie("token", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production", // Secure cookie in production
    sameSite: "Strict", // SameSite to avoid CSRF
  });

  res.status(200).json({ message: "Logged out successfully" });
};

// Get all users
export const getAllNotVerifiedUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const users = await userModel
      .find({ isVerified: false }) // Filter for unverified users
      .select("-password -__v")
      .populate({
        path: "points",
        model: "Points",
        select: "points totalPoints lastClaimed", // exclude unwanted fields
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments({ isVerified: false }); // Count only unverified

    res.status(200).json({
      users,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getAllUsers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const users = await userModel
      .find()
      .select("-password -__v")
      .populate({
        path: "points",
        model: "Points",
        select: "points totalPoints lastClaimed", // exclude unwanted fields
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments();

    res.status(200).json({
      users,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// export const getAllUsers = async (req, res) => {
//   try {
//     const users = await userModel
//       .find()
//       .select("-password -__v") // Hide sensitive fields
//       .populate({
//         path: "points",
//         model: "Points",
//         select: "points totalPoints lastClaimed",
//       })
//       .sort({ createdAt: -1 });

//     // Step 1: Collect unique valid ObjectId strings from referredBy
//     const uniqueReferredByIds = new Set();
//     users.forEach((user) => {
//       const ref = user.referredBy;
//       if (ref && mongoose.Types.ObjectId.isValid(ref)) {
//         uniqueReferredByIds.add(ref);
//       }
//     });

//     // Step 2: Batch query all referrers by their _ids (one query)
//     const referrerMap = {}; // { id: { email: '...' } }
//     if (uniqueReferredByIds.size > 0) {
//       const referrers = await userModel.find(
//         { _id: { $in: Array.from(uniqueReferredByIds) } },
//         { email: 1 } // Only fetch email for efficiency
//       );
//       referrers.forEach((ref) => {
//         referrerMap[ref._id.toString()] = { email: ref.email };
//       });
//     }

//     // Step 3: Transform each user to set referredBy as email
//     const transformedUsers = users.map((user) => {
//       const transformed = user.toObject();
//       const ref = user.referredBy;

//       if (ref) {
//         if (mongoose.Types.ObjectId.isValid(ref)) {
//           // Valid ID: Use looked-up email (or fallback to denormalized)
//           transformed.referredBy =
//             referrerMap[ref]?.email || user.referredByEmail || ref;
//         } else if (ref.includes("@")) {
//           // Already an email: Keep it
//           transformed.referredBy = ref;
//         } else {
//           // Invalid/non-email string: Fallback to denormalized or keep
//           transformed.referredBy = user.referredByEmail || ref;
//         }
//       } else {
//         transformed.referredBy = null;
//       }

//       // Optional: Hide raw referredBy if you don't want it in response
//       // delete transformed.referredByEmail;  // Or keep for frontend use
//       // delete transformed.referredByName;

//       return transformed;
//     });

//     res.status(200).json(transformedUsers);
//   } catch (error) {
//     res.status(500).json({ error: error.message });
//   }
// };

// export const getAllUsers = async (req, res) => {
//   try {
//     const users = await userModel
//       .find()
//       .select('-password -__v') // Hide password and version field (add more exclusions as needed, e.g., '-phone -telegramId')
//       .populate({
//         path: "points",
//         model: "Points",
//         select: "points totalPoints lastClaimed", // Keep existing points population
//       })
//       .populate({
//         path: "referredBy", // Populate referrer with only email (replaces ID with email value)
//         model: "User",
//         select: "email",
//       })
//       .sort({ createdAt: -1 });

//     res.status(200).json(users);
//   } catch (error) {
//     res.status(500).json({ error: error.message });
//   }
// };

export const getAllManagers = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const managers = await userModel
      .find({
        $or: [{ manager: true }, { admin: true }],
      })
      .select("email")
      .sort({ createdAt: 1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments({ manager: true });

    res.status(200).json({
      managers,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalManagers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getAllUsersXadminNmanager = async (req, res) => {
  try {
    const users = await userModel
      .find({ manager: false, admin: false })
      .sort({ createdAt: 1 });

    const total = await userModel.countDocuments({
      manager: false,
      admin: false,
    });

    res.status(200).json({
      users,
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getAllManagersReferral = async (req, res) => {
  const email = req.user.email;
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const users = await userModel
      .find()
      .select("email name phone telegramId referredByEmail createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments();

    const formattedUsers = users.map((user) => ({
      email: user.email,
      name: user.name,
      phone: user.phone,
      telegram: `@${user.telegramId}`,
      referral: user.referredByEmail || null,
      registrationDate: new Date(user.createdAt).toISOString().split("T")[0],
    }));

    res.status(200).json({
      users: formattedUsers,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getManagersReferral = async (req, res) => {
  const email = req.user.email;
  const { managerEmail, page: queryPage } = req.query; // CHANGED: Extract managerEmail from query
  try {
    const page = parseInt(queryPage) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    // CHANGED: Determine filter - use managerEmail if provided, else current user's email
    const filter = managerEmail
      ? { referredByEmail: managerEmail }
      : { referredByEmail: email };

    const users = await userModel
      .find(filter) // CHANGED: Apply the filter
      .select("email name phone telegramId referredByEmail createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments(filter); // CHANGED: Count with filter

    const formattedUsers = users.map((user) => ({
      email: user.email,
      name: user.name,
      phone: user.phone,
      telegram: `@${user.telegramId}`,
      referral: user.referredByEmail || null,
      registrationDate: new Date(user.createdAt).toISOString().split("T")[0],
    }));

    res.status(200).json({
      users: formattedUsers,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getAllManagersReferrals = async (req, res) => {
  const email = req.user.email;
  try {
    // Check if the user is a manager
    const currentUser = await userModel.findOne({ email }).select("manager");
    if (!currentUser || !currentUser.manager) {
      return res.status(403).json({ error: "Access denied: Not a manager" });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const users = await userModel
      .find({ isVerified: true, referredByEmail: email })
      .select("email name phone telegramId referredByEmail createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await userModel.countDocuments({ referredByEmail: email });

    const formattedUsers = users.map((user) => ({
      email: user.email,
      name: user.name,
      phone: user.phone,
      telegram: `@${user.telegramId}`,
      referral: user.referredByEmail || null,
      registrationDate: new Date(user.createdAt).toISOString().split("T")[0],
    }));

    res.status(200).json({
      users: formattedUsers,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      totalUsers: total,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

export const getTotalUsers = async (req, res) => {
  try {
    // Count the number of users in the database
    const userCount = await userModel.find().countDocuments();
    const totalPoints = await pointsModel.aggregate([
      {
        $lookup: {
          from: "users", // Joining with the users collection
          localField: "userId",
          foreignField: "_id",
          as: "userDetails",
        },
      },
      { $unwind: "$userDetails" },
      {
        $group: {
          _id: null, // No grouping by any field, just to sum all points
          totalPoints: { $sum: "$points" }, // Sum all points
        },
      },
    ]);

    // If totalPoints array is empty, return 0, otherwise, return the total points
    const total = totalPoints.length > 0 ? totalPoints[0].totalPoints : 0;

    // res.status(200).json({ totalPoints: total });

    // Return the count as the response
    res.status(200).json({ totalUsers: userCount, totalPoints: total });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get single user by username (instead of wallet address)
export const getUserProfile = async (req, res) => {
  try {
    const { email } = req.params; // Get username from request params
    const { admin } = req.user; // Access the admin status from the decoded token
    const nick = req.user.email;

    if (email !== req.user.email && !admin) {
      return res
        .status(403)
        .json({ error: "You do not have permission to update this profile" });
    }

    const user = await userModel.findOne({ email }).populate({
      path: "points",
      model: "Points",
      select:
        "points totalPoints currentStreak lastClaimed CurrentDayClaimed PreviusDayOneClaimed previosDayTwoClaimed", // exclude unwanted fields
    });

    if (!user) {
      res.status(404).json({ message: "User not found" });
    }

    const { password: _, ...userData } = user.toObject();
    res.status(200).json(userData);
  } catch (error) {
    console.log("🚀 ~ getUserProfile ~ error:", error);
    res.status(500).json({ error: error.message });
  }
};

// Update user by username (instead of wallet address)
export const updateUserProfile = async (req, res) => {
  try {
    const { email } = req.params; // Get nickname from request params
    const { admin } = req.user; // Access the admin status from the decoded token
    const { manager } = req.user; // Access the admin status from the decoded token
    const nick = req.user.email;

    // Check if the logged-in user is either the user themselves or an admin
    // if (email !== req.user.email && !admin && !manager) {
    //   return res
    //     .status(403)
    //     .json({ error: "You do not have permission to update this profile" });
    // }

    if (email !== req.user.email && !admin && !manager) {
      return res
        .status(403)
        .json({ error: "You do not have permission to update this profile" });
    }

    // Proceed with updating the user profile
    const user = await updateUserByEmail(email, req.body, true);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const { password: _, ...userData } = user.toObject();
    res.status(200).json(userData);
  } catch (error) {
    console.log("🚀 ~ updateUserProfile ~ error:", error);
    return res.status(400).json({ error: error.message });
  }
};

export const updateUserWallet = async (req, res) => {
  console.log("🚀 ~ updateUserWallet ~ req.body.main_wallet_address:", req.body.main_wallet_address)
  console.log("🚀 ~ updateUserWallet ~ req.body.reward_wallet_address:", req.body.reward_wallet_address)
  try {
    const { email } = req.params; // Get nickname from request params
    const nick = req.user.email;

    if (email !== nick ) {
      console.log(`🚀 ~ updateUserProfile ~ "You do not have permission to update this profile":`, "You do not have permission to update this profile")
      return res
        .status(403)
        .json({ error: "You do not have permission to update this profile" });
    }

    // Proceed with updating the user profile
    const user = await userModel.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.main_wallet_address = req.body.main_wallet_address
    user.reward_wallet_address = req.body.reward_wallet_address
    await user.save({ validateModifiedOnly: true });


    const { password: _, ...userData } = user.toObject();
    res.status(200).json(userData);
  } catch (error) {
    console.log("🚀 ~ updateUserProfile ~ error:", error.message);
    return res.status(400).json({ error: error.message });
  }
};

export const approveUserProfile = async (req, res) => {
  try {
    const { email } = req.params;
    const { userId, admin, manager } = req.user; // Get userId and admin from the token

    // Check if the logged-in user is either the user themselves or an admin
    if (email !== req.user.email && !admin && !manager) {
      return res
        .status(403)
        .json({ error: "You do not have permission to delete this profile" });
    }

    const user = await updateUserByEmail(email, req.body, true);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    const { password: _, ...userData } = user.toObject();
    res.status(200).json(userData);
  } catch (error) {
    console.log("🚀 ~ approveUserProfile ~ error:", error);
    return res.status(500).json({ error: error.message });
  }
};

export const deleteUserProfile = async (req, res) => {
  try {
    const { email } = req.params;
    const { userId, admin, manager } = req.user; // Get userId and admin from the token

    // Check if the logged-in user is either the user themselves or an admin
    if (email !== req.user.email && !admin && !manager) {
      return res
        .status(403)
        .json({ error: "You do not have permission to delete this profile" });
    }

    const user = await deleteUserByEmail(email); // Delete user by email
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({ message: "User deleted successfully" });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

export const submitFinancialSurvey = async (req, res) => {
  try {
    const userId = req.user.id;
    const { answers } = req.body; // We now receive the full answers object

    // === Extract from your exact frontend state ===
    const q1 = answers[1]; // occupation
    const q2 = answers[2]; // annual income
    const q3 = answers[3]; // source of funds (multiple)

    // Validate required fields
    if (!q1 || !q2 || !q3) {
      res.status(400).json({ error: "All survey questions are required" });
      return;
    }

    // === Occupation (Q1) ===
    let occupation;
    let occupationOther = null;

    if (q1?.isOther === true) {
      occupation = "other";
      occupationOther = q1.text?.trim() || "No details provided";
    } else {
      const occMap = {
        Employee: "employee",
        회사원: "employee",
        "Government employee": "employee",
        공무원: "employee",
        "Self-employed / Freelancer": "self-employed",
        "개인 사업자 / 프리랜서": "self-employed",
        Student: "student",
        학생: "student",
        Unemployed: "unemployed",
        무직: "unemployed",
      };
      occupation = occMap[q1] || "other";
    }

    // === Annual Income (Q2) ===
    const incomeMap = {
      "Below KRW 30,000,000": "below-30m",
      "3,000만원 이하": "below-30m",
      "KRW 30,000,000 – 50,000,000": "30m-50m",
      "3,000만원 – 5,000만원": "30m-50m",
      "KRW 50,000,000 – 100,000,000": "50m-100m",
      "5,000만원 – 1억원": "50m-100m",
      "Over KRW 100,000,000": "above-200m",
      "1억원 이상": "above-200m",
    };
    const annualIncome = incomeMap[q2] || "above-200m";

    // === Source of Funds (Q3) – FIXED VERSION ===
    const sourceOfFunds = [];
    let sourceOfFundsOther = null;

    const sourceMap = {
      // English → canonical value
      Salary: "Salary",
      "Business income": "Business income",
      "Investment income (stocks, crypto, etc.)":
        "Investment income (stocks, crypto, etc.)",
      "Inheritance / Gift": "Inheritance / Gift",
      "Real estate income": "Real estate income",
      "Other (please specify)": "Other",

      // Korean → same canonical value
      급여: "Salary",
      "사업 소득": "Business income",
      "투자 수익 (주식, 코인 등)": "Investment income (stocks, crypto, etc.)",
      "상속 / 증여": "Inheritance / Gift",
      "부동산 수익": "Real estate income",
      "기타 (직접 입력)": "Other",
    };

    // Loop through all keys in q3
    for (const [key, value] of Object.entries(q3 || {})) {
      if (value === true && sourceMap[key]) {
        const canonical = sourceMap[key];
        if (canonical === "Other") {
          sourceOfFunds.push("Other");
        } else {
          sourceOfFunds.push(canonical);
        }
      }

      if (key === "otherText" && typeof value === "string" && value.trim()) {
        sourceOfFundsOther = value.trim();
      }
    }

    // Final validation: at least one source
    if (sourceOfFunds.length === 0) {
      res
        .status(400)
        .json({ error: "At least one source of funds must be selected" });
      return;
    }

    // === Save to DB ===
    const updatedUser = await userModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          occupation,
          occupationOther,
          annualIncome,
          sourceOfFunds,
          sourceOfFundsOther,
          financialProfileCompleted: true,
          financialProfileCompletedAt: new Date(),
        },
      },
      { new: true, runValidators: true }
    );

    if (!updatedUser) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Financial profile updated successfully",
      data: {
        occupation: updatedUser.occupation,
        annualIncome: updatedUser.annualIncome,
        sourceOfFunds: updatedUser.sourceOfFunds,
        sourceOfFundsOther: updatedUser.sourceOfFundsOther,
        financialProfileCompleted: true,
      },
    });
  } catch (error) {
    console.log("submitFinancialSurvey ~ error:", error);
    res.status(500).json({ error: error.message || "Server error" });
  }
};

export const getSurveyStatus = async (req, res) => {
  try {
    const { id } = req.user; // From your protect middleware
    const userId = id; // From your protect middleware

    const user = await userModel
      .findById(userId)
      .select("financialProfileCompleted financialProfileCompletedAt");

    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    // If never completed → return false + null
    if (!user.financialProfileCompleted) {
      return res.status(200).json({
        financialProfileCompleted: false,
        financialProfileCompletedAt: null,
      });
    }

    // Completed → return true + date
    res.status(200).json({
      financialProfileCompleted: true,
      financialProfileCompletedAt: user.financialProfileCompletedAt,
    });
  } catch (error) {
    console.log("getSurveyStatus ~ error:", error.message);
    res
      .status(500)
      .json({ error: "Server error while checking survey status" });
  }
};

// cloudinary.config({
//   cloud_name: "dg9ikhw52",
//   api_key: "741795432579663",
//   api_secret: "hajeGPi0lFqi-Vg635bJJ6fTp8c",
// });
cloudinary.config({
  cloud_name: "dh7hyvhri",
  api_key: "775871657756254",
  api_secret: "Q2FVZ52fWew2hzcOZnXUgFFOj_s",
});
// Q2FVZ52fWew2hzcOZnXUgFFOj_s
const bufferToStream = (buffer) => {
  const stream = new Readable();
  stream.push(buffer);
  stream.push(null);
  return stream;
};

export const editUserImage = async (req, res) => {
  const userId = req.params.userId;

  try {
    const user = await userModel.findById(userId);
    if (!user) return res.status(404).json({ message: "User not found" });

    // 1. Delete old image from Cloudinary (if exists)
    if (user.imagePublicId) {
      await cloudinary.uploader.destroy(user.imagePublicId);
    }

    // 2. Upload new image
    const uploadResult = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: "tether-ids" },
        (error, result) => {
          if (error) return reject(error);
          resolve(result);
        }
      );
      bufferToStream(req.file.buffer).pipe(stream);
    });

    // 3. Update user with new image info
    user.tetherIdImage = uploadResult.secure_url;
    user.imagePublicId = uploadResult.public_id;
    await user.save();

    res.status(200).json({
      message: "Image updated successfully",
      imageUrl: uploadResult.secure_url,
    });
  } catch (error) {
    console.error("Edit image error:", error);
    res.status(500).json({ message: "Failed to update image" });
  }
};
